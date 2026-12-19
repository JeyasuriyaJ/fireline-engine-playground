"""Evaluate cumulative wildfire-footprint growth at a fixed 60-minute horizon."""
import argparse
from datetime import datetime, timedelta
import json
from pathlib import Path

import numpy as np
from scipy.ndimage import distance_transform_edt
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss

STATIC = ("dem", "slope_log1p", "ndvi_01", "evi_01", "ndmi_01")
RADIUS_METRES = 1000


def load_fire(root, entry):
    path = root / f"{entry['sample']}.npz"
    with np.load(path, allow_pickle=False) as sample:
        meta = json.loads(sample["meta_json"].item())
        before, after = sample["x_mask"], sample["y_mask"]
        static = sample["static_cont"]
    start = datetime.fromisoformat(meta["t0_utc"])
    end = datetime.fromisoformat(meta["t1_utc"])
    if start.utcoffset() is None or end.utcoffset() is None or end - start != timedelta(hours=1):
        raise ValueError(f"{path.name}: expected an exact 60-minute UTC transition")
    if str(meta["uid"]) != entry["uid"]:
        raise ValueError(f"{path.name}: event ID mismatch")
    tile = meta["tile"]
    dx, shear_x, _, shear_y, dy, *_ = tile["transform"]
    if (not tile["crs_utm"].startswith(("EPSG:326", "EPSG:327")) or shear_x or shear_y
            or not np.isfinite(dx) or dx <= 0 or dx != -dy):
        raise ValueError(f"{path.name}: expected a square north-up UTM raster")
    if before.shape != after.shape or before.shape != (tile["grid_size"],) * 2:
        raise ValueError(f"{path.name}: inconsistent mask grid")
    if not np.isin(before, [0, 1]).all() or not np.isin(after, [0, 1]).all() or not before.any():
        raise ValueError(f"{path.name}: invalid or empty initial mask")
    removed = int(((before == 1) & (after == 0)).sum())
    channels = meta["static"]["continuous_channels"]
    if static.shape != (len(channels), *before.shape):
        raise ValueError(f"{path.name}: inconsistent feature grid")
    distance = distance_transform_edt(before == 0, sampling=dx)
    layers = [static[channels.index(name)] for name in STATIC]
    valid = np.logical_and.reduce([np.isfinite(layer) for layer in layers])
    new = (after == 1) & (before == 0)
    eligible = (distance > 0) & (distance <= RADIUS_METRES) & valid
    if not eligible.any():
        raise ValueError(f"{path.name}: no eligible pixels")
    features = np.column_stack([distance[eligible] / RADIUS_METRES, *(layer[eligible] for layer in layers)])
    return features, new[eligible], dict(sample=entry["sample"], uid=entry["uid"],
        pixel_metres=dx, removed_pixels=removed, new_total=int(new.sum()), new_scored=int(new[eligible].sum()),
        scored_pixels=int(eligible.sum()))


def evaluate(root, manifest):
    available = manifest["available"]
    selected = manifest["selected"]
    if {row["sample"] for row in available} != {row["sample"] for row in selected}:
        raise ValueError("Selected sample download incomplete; finish the fixed selection before scoring")
    loads = {}
    for split in ("train", "test"):
        rows = [row for row in available if row["split"] == split]
        if not rows or len({row["uid"] for row in rows}) != len(rows):
            raise ValueError(f"{split}: expected one transition per distinct event")
        loads[split] = [load_fire(root, row) for row in rows]
    if {r[2]["uid"] for r in loads["train"]} & {r[2]["uid"] for r in loads["test"]}:
        raise ValueError("Training and test fires overlap")
    x = np.concatenate([r[0] for r in loads["train"]])
    y = np.concatenate([r[1] for r in loads["train"]])
    # Distance-only baseline learns a probability scale from the same train fires.
    baseline = LogisticRegression().fit(x[:, :1], y)
    forest = RandomForestClassifier(n_estimators=40, max_depth=9, min_samples_leaf=40,
                                    max_samples=60_000 if len(y) > 60_000 else None,
                                    random_state=42, n_jobs=2).fit(x, y)
    labels, scores = [], {"distance_only": [], "forest": []}
    fires = []
    for features, target, record in loads["test"]:
        predictions = {"distance_only": baseline.predict_proba(features[:, :1])[:, 1],
                       "forest": forest.predict_proba(features)[:, 1]}
        labels.append(target)
        for name, probability in predictions.items():
            scores[name].append(probability)
            record[name] = metrics(target, probability)
        fires.append(record)
    target = np.concatenate(labels)
    event_mean = {}
    for name in scores:
        event_mean[name] = {}
        for metric in ("average_precision", "brier"):
            values = [fire[name][metric] for fire in fires if fire[name][metric] is not None]
            event_mean[name][metric] = float(np.mean(values)) if values else None
    return {
        "source": "OT-WildfireState, OroraTech GmbH, CC BY-NC 4.0",
        "task": "60-minute new cumulative footprint within 1 km of the initial footprint",
        "features": ["distance_to_initial_footprint", *STATIC],
        "training_fires": len(loads["train"]),
        "training_samples": [item[2] for item in loads["train"]],
        "test_fires": len(fires),
        "test_positive_pixels": int(target.sum()),
        "test_scored_pixels": len(target),
        "test_new_pixels_all_distances": sum(fire["new_total"] for fire in fires),
        "test_removed_pixels": sum(fire["removed_pixels"] for fire in fires),
        "random_forest_parameters": forest.get_params(),
        "sample_manifest": selected,
        "pooled": {name: metrics(target, np.concatenate(parts)) for name, parts in scores.items()},
        "event_mean": event_mean,
        "fires": fires,
    }


def metrics(labels, probabilities):
    return {"average_precision": float(average_precision_score(labels, probabilities)) if labels.any() else None,
            "brier": float(brier_score_loss(labels, probabilities))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    manifest = json.loads((args.directory / "hourly_manifest.json").read_text(encoding="utf-8"))
    result = evaluate(args.directory, manifest)
    args.output.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    summary = ("training_fires", "test_fires", "test_scored_pixels", "test_positive_pixels",
               "test_new_pixels_all_distances", "test_removed_pixels", "pooled", "event_mean")
    print(json.dumps({key: result[key] for key in summary}, indent=2))


if __name__ == "__main__":
    main()
