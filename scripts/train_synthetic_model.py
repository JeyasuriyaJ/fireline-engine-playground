"""Reproducible multi-model synthetic training & leakage-free validation.

Compares three lightweight classifiers (Logistic Regression, Random Forest,
Gradient Boosting) on engine-generated 100 m / 10 min unburned->burning
transitions with run-level disjoint train/validation/test seeds.

IMPORTANT:
- SYNTHETIC ONLY — never claims real-world wildfire accuracy or calibration.
- Engine ignition probability is NEVER used as a model feature.
- Model selection and decision threshold use VALIDATION data only.
- Exact generating engine physics (`engine_heuristic`) is reported strictly as
  an oracle/reference bound.
"""
import json
import time
from pathlib import Path

import numpy as np
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score, brier_score_loss, confusion_matrix,
    f1_score, log_loss, precision_score, recall_score, roc_auc_score,
)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from engine.scenarios import create_scenario
from engine.spread import SpreadEngine
from engine.synthetic_model import FEATURE_VERSION, SyntheticForest, inputs

FEATURE_NAMES = [
    "elevation_m", "slope_deg", "vegetation_density", "fuel_moisture",
    "temperature_c", "humidity_pct", "wind_speed_mps",
    "wind_from_sin", "wind_from_cos", "burning_fraction_3x3", "wind_exposure",
    "remaining_fuel",
    "fire_int_nw", "fire_int_n", "fire_int_ne", "fire_int_w",
    "fire_int_e", "fire_int_sw", "fire_int_s", "fire_int_se",
]

SPLITS = {
    "train": list(range(100, 124)),
    "validation": list(range(200, 208)),
    "test": list(range(300, 312)),
}

PREDICTION_TARGET = "unburned_to_burning_next_10min_100m_cell (SYNTHETIC engine transition)"


def collect(seeds):
    xs, ys, ps, groups = [], [], [], []
    for seed in seeds:
        rng = np.random.default_rng(seed)
        state = create_scenario(
            "synthetic_ridge" if seed % 2 else "synthetic_flat",
            [(32, 32), (35, 35)], seed=seed, duration_steps=10,
        ).snapshot()
        e = state.environment
        e.temperature_c = float(rng.uniform(20, 40))
        e.humidity_pct = float(rng.uniform(15, 65))
        e.wind_speed_mps = float(rng.uniform(0, 10))
        e.wind_direction_deg = float(rng.uniform(0, 360))
        e.fuel_moisture = np.full((64, 64), rng.uniform(0.05, 0.6)).tolist()
        engine = SpreadEngine(state, seed, duration_steps=10)
        for _ in range(10):
            if engine.status != "running":
                break
            before = engine.snapshot()
            x, eligible = inputs(before.environment, before)
            probability = engine.ignition_probabilities()
            after = engine.step([])
            xs.append(x[eligible])
            ys.append((np.asarray(after.cell_states)[eligible] == 1).astype(int))
            ps.append(probability[eligible])
            groups.extend([seed] * int(eligible.sum()))
    return np.concatenate(xs), np.concatenate(ys), np.concatenate(ps), np.asarray(groups)


def choose_threshold(y_val, p_val):
    best_t, best_f1 = 0.5, -1.0
    for t in np.linspace(0.05, 0.75, 29):
        score = f1_score(y_val, p_val >= t, zero_division=0)
        if score > best_f1:
            best_f1 = float(score)
            best_t = float(t)
    return round(best_t, 4)


def calibration_bins(y, p, n_bins=5):
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    bins = []
    for i in range(n_bins):
        lo, hi = float(edges[i]), float(edges[i + 1])
        mask = (p >= lo) & (p < hi if i < n_bins - 1 else p <= hi)
        if mask.any():
            bins.append({
                "range": f"{lo:.1f}-{hi:.1f}",
                "count": int(mask.sum()),
                "mean_pred": round(float(p[mask].mean()), 4),
                "empirical_rate": round(float(y[mask].mean()), 4),
            })
    return bins


def full_metrics(y, p, threshold):
    pred = (p >= threshold).astype(int)
    cm = confusion_matrix(y, pred, labels=[0, 1]).tolist()
    return {
        "threshold": round(float(threshold), 4),
        "precision": round(float(precision_score(y, pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y, pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y, pred, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y, p)), 4),
        "average_precision": round(float(average_precision_score(y, p)), 4),
        "pr_auc": round(float(average_precision_score(y, p)), 4),
        "brier": round(float(brier_score_loss(y, p)), 5),
        "log_loss": round(float(log_loss(y, p, labels=[0, 1])), 5),
        "confusion_matrix": cm,
        "calibration_bins": calibration_bins(y, p),
    }


def main():
    start = time.perf_counter()
    data = {k: collect(v) for k, v in SPLITS.items()}
    x_tr, y_tr, _, _ = data["train"]
    x_va, y_va, p_va_oracle, _ = data["validation"]
    x_te, y_te, p_te_oracle, _ = data["test"]

    models = {
        "logistic_regression": Pipeline([
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(C=1.0, max_iter=500, random_state=42)),
        ]),
        "random_forest": RandomForestClassifier(
            n_estimators=48, max_depth=12, min_samples_leaf=20, random_state=42, n_jobs=1,
        ),
        "gradient_boosting": GradientBoostingClassifier(
            n_estimators=60, max_depth=3, learning_rate=0.08, min_samples_leaf=20, random_state=42,
        ),
    }

    comparison = {}
    fitted = {}
    thresholds = {}
    importances = {}
    latencies_ms = {}

    for name, mdl in models.items():
        mdl.fit(x_tr, y_tr)
        fitted[name] = mdl
        pv = mdl.predict_proba(x_va)[:, 1]
        t0 = time.perf_counter()
        pt = mdl.predict_proba(x_te)[:, 1]
        # Approximate single-grid frontier inference time over ~32 frontier cells.
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        latencies_ms[name] = round(elapsed_ms / max(1.0, len(x_te) / 32.0), 4)
        th = choose_threshold(y_va, pv)
        thresholds[name] = th
        comparison[name] = {
            "validation": full_metrics(y_va, pv, th),
            "test": full_metrics(y_te, pt, th),
            "inference_ms_per_grid": latencies_ms[name],
        }
        if name == "logistic_regression":
            coef = np.abs(mdl.named_steps["clf"].coef_[0])
        else:
            coef = np.asarray(mdl.feature_importances_, dtype=float)
        norm = coef / max(1e-12, coef.sum())
        importances[name] = [
            {"feature": FEATURE_NAMES[i], "importance": round(float(norm[i]), 4)}
            for i in np.argsort(-norm)[:10]
        ]

    # Select best ML model on VALIDATION PR-AUC (tie-break: lower validation Brier).
    selected = max(
        comparison,
        key=lambda k: (comparison[k]["validation"]["pr_auc"], -comparison[k]["validation"]["brier"]),
    )

    # Always export the portable zero-pickle JSON Random Forest artifact for offline inference.
    rf = fitted["random_forest"]
    trees = []
    for est in rf.estimators_:
        t = est.tree_
        v = t.value[:, 0, :]
        p = v[:, 1] / v.sum(axis=1)
        trees.append(dict(
            left=t.children_left.tolist(),
            right=t.children_right.tolist(),
            feature=t.feature.tolist(),
            threshold=t.threshold.tolist(),
            probability=p.tolist(),
        ))
    artifact = dict(
        feature_version=FEATURE_VERSION,
        model_name="SYNTHETIC-forest-v1-100m-10min",
        prediction_target=PREDICTION_TARGET,
        provenance="SYNTHETIC: engine-generated 100m / 10min transitions; no interventions",
        trees=trees,
    )
    Path("models/synthetic_forest.json").write_text(json.dumps(artifact), encoding="utf-8")

    # Measure portable JSON forest offline single-grid latency.
    portable = SyntheticForest()
    sample_state = create_scenario("synthetic_flat", [(32, 32)], seed=999, duration_steps=2).snapshot()
    t0 = time.perf_counter()
    for _ in range(10):
        portable(sample_state.environment, sample_state)
    portable_latency_ms = round((time.perf_counter() - t0) * 100.0, 3)

    # Reference generating physics (oracle upper bound, NOT an ML model).
    oracle_th = choose_threshold(y_va, p_va_oracle)
    oracle_eval = {
        "validation": full_metrics(y_va, p_va_oracle, oracle_th),
        "test": full_metrics(y_te, p_te_oracle, oracle_th),
    }

    report = {
        "provenance": artifact["provenance"],
        "data_category": "synthetic",
        "prediction_target": PREDICTION_TARGET,
        "feature_version": FEATURE_VERSION,
        "feature_names": FEATURE_NAMES,
        "splits": SPLITS,
        "split_sizes": {k: {"cells": int(len(v[1])), "positives": int(v[1].sum())} for k, v in data.items()},
        "seed": 42,
        "selected_ml_model": selected,
        "default_runtime_mode": "heuristic",
        "selection_rationale": (
            f"Best validation PR-AUC among lightweight ML models: {selected} "
            f"(val PR-AUC={comparison[selected]['validation']['pr_auc']:.4f}, "
            f"test PR-AUC={comparison[selected]['test']['pr_auc']:.4f}). "
            f"Default runtime remains the exact engine heuristic reference "
            f"(test PR-AUC={oracle_eval['test']['pr_auc']:.4f}) because the simulator "
            f"itself generates the synthetic labels and organiser real-data labels are unavailable."
        ),
        "portable_offline_artifact": {
            "path": "models/synthetic_forest.json",
            "model_name": "SYNTHETIC-forest-v1-100m-10min",
            "format": "numeric JSON trees (no pickle/joblib)",
            "inference_ms_per_grid": portable_latency_ms,
        },
        "model_comparison": comparison,
        "engine_heuristic_reference": oracle_eval,
        "feature_importance": importances,
        "limitations": [
            "Trained strictly on synthetic engine transitions — NOT validated on real wildfires.",
            "Mandatory organiser datasets are unavailable; no real 100 m / 10 min labels exist yet.",
            "Suppressions/interventions are excluded from training transitions.",
            "External historical datasets (Next Day Wildfire Spread 1 km/24 h, UCI daily, OT-WildfireState 60 min) are incompatible with 100 m / 10 min ignition.",
        ],
        # Backward-compatible summary consumed by existing tests.
        "evaluation": {
            split_name: {
                "cells": int(len(yy)),
                "positives": int(yy.sum()),
                "forest": comparison["random_forest"][split_name] if split_name != "train" else full_metrics(yy, rf.predict_proba(xx)[:, 1], thresholds["random_forest"]),
                "engine_heuristic": oracle_eval[split_name] if split_name != "train" else full_metrics(yy, pp, oracle_th),
            }
            for split_name, (xx, yy, pp, _) in data.items()
        },
        "elapsed_seconds": round(time.perf_counter() - start, 3),
    }
    Path("models/synthetic_model_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print("SELECTED_ML:", selected, "PORTABLE_MS:", portable_latency_ms)
    for k, v in comparison.items():
        print(f"  {k:22s} val_AP={v['validation']['pr_auc']:.4f} test_AP={v['test']['pr_auc']:.4f} "
              f"test_F1={v['test']['f1']:.4f} test_ROC={v['test']['roc_auc']:.4f} test_Brier={v['test']['brier']:.5f}")
    print(f"  {'engine_heuristic_ref':22s} val_AP={oracle_eval['validation']['pr_auc']:.4f} test_AP={oracle_eval['test']['pr_auc']:.4f} "
          f"test_F1={oracle_eval['test']['f1']:.4f} test_ROC={oracle_eval['test']['roc_auc']:.4f} test_Brier={oracle_eval['test']['brier']:.5f}")


if __name__ == "__main__":
    main()
