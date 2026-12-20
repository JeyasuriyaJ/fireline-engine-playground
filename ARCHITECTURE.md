# ARCHITECTURE.md — THE FIRELINE System Architecture

## 1. End-to-End Architecture & Data Flow
```text
Raw CSV / Organiser Exports
  └─ engine/raw_preprocessing.py  (cleaning, unit standardisation, resampling, SHA-256 report)
  └─ engine/preprocessing.py      (strict aligned 64×64 CSV validation)
        │
        ▼
ProcessedDataset (shared/contracts.py, engine/datasets.py)
        │
        ▼
SpreadEngine (engine/spread.py — 64×64, 100 m/cell, 10 min/step, seeded synchronous CA)
  ├─ Interventions (engine/interventions.py — move/suppress/refill/wait, cooldowns, timers, depots)
  ├─ Risk Predictor (engine/risk.py — trained predictor OR labelled engine heuristic fallback)
  │     └─ Optional JSON Random Forest (engine/synthetic_model.py, models/synthetic_forest.json)
  ├─ Action Planner (agents/planner.py — fair BASELINE vs coordinated astar-adaptive-v4)
  ├─ Vulnerability & Safety (engine/vulnerability.py — optional synthetic/organiser asset overlay)
  └─ Paired Benchmark & Forecast (engine/benchmark.py, engine/forecast.py)
        │
        ▼
FastAPI Server (api/demo.py -> api/integration.py -> api/main.py)
  ├─ /api/simulations, /step, /reset, /weather, /metrics, /compare, /forecast
  ├─ /api/ai-metadata, /api/simulations/{id}/risk-comparison, /susceptibility/{r}/{c}
  └─ Static React 19 + Three.js bundle (frontend/dist/) at /  (+ legacy /playground)
        │
        ▼
Interactive 3D/2D Command Centre (frontend/src/)
  ├─ Procedural 3D Forest (R3F v9 + drei v10 + Three.js 0.170.0) + automatic 2D Canvas fallback
  ├─ Synchronized Side-by-Side Comparison (LEFT reactive baseline vs RIGHT AI-guided v4)
  └─ Live Data & AI Audit Panel (preprocessing stats, ML benchmark, importances, limitations)
```

## 2. Physics-Based Wildfire Simulation (`engine/spread.py`)
For each `BURNING` cell *i* and 8-connected `UNBURNED` neighbour *j* (cell distance *m* ∈ {1, √2}):
- Downwind bearing = `(wind_direction_deg + 180) % 360` projected onto *(i → j)*.
- Directional grade *g* = clip((E_j − E_i) / (100m), −tan(slope_j), tan(slope_j)).
- Directional factor *D* = exp(clip(0.12 · w_proj + 2.0 · g, −3, 3)).
- Weather factor *W* = exp(clip(0.025 · (T − 25) − 0.012 · (H − 40), −2, 2)).
- Hazard *h_ij* = 0.9 · intensity_i · fuel_j · veg_j · (1 − moisture_j) · W · D / m.
- Ignition probability *P(j)* = 1 − exp(−Σ_i h_ij).
- Burning cells consume `0.2` fuel/step (`BURNED` at `fuel <= 1e-12`); intensity updates to `0.25 + 0.75 * fuel`; new ignitions start at `0.5`.
- Full `(64, 64)` RNG grids are drawn every tick so paired comparisons share aligned random draws.

## 3. Predictive Model Selection (`scripts/train_synthetic_model.py`)
- Disjoint run-level splits: train `100–123`, validation `200–207`, test `300–311` (zero leakage; engine ignition probability is never a feature).
- Compared `logistic_regression`, `random_forest`, and `gradient_boosting` on `20` terrain/weather/neighbourhood/fuel features.
- Selected `logistic_regression` among ML models by validation PR-AUC (`0.3968`, test `0.4344`).
- Retained **engine heuristic** as default (`test PR-AUC 0.4545`, `Brier 0.13086`) because the simulator generates the synthetic labels and real organiser data is absent. Portable zero-pickle JSON Random Forest (`models/synthetic_forest.json`, `18.44 ms/grid`) powers optional `api/model_demo.py` and the risk-layer switch.

## 4. A* Pathfinding, Coordination & `astar-adaptive-v4` (`agents/planner.py`)
Both strategies enforce identical safety (`BURNING` and `NON_BURNABLE` impassable), availability, cooldown, and finite-depot rules.
- **BASELINE:** Shortest orthogonal A* to nearest unreserved `BURNING` cell; on-site depot refill.
- **OPTIMISED (`astar-adaptive-v4`; reference `v3` in `agents/planner_v3.py`):**
  1. **Preventive wetlines** on eligible `UNBURNED` cells (`risk >= 0.12`), skipped if all threatening flames are suppressed this tick.
  2. **Fuel-burnout & mop-up awareness:** skips dying (`fuel <= 0.2`), boxed-in, and low-spread (`expected_ign < 0.35`, no vulnerable asset at risk) fires so they burn out cleanly instead of staying frozen.
  3. **Containment-timer awareness:** pre-positions near held fires resuming within 2 ticks only if no ready/cooling unit is already adjacent.
  4. **Hazard-aware routing (`safe_astar`):** penalises local radiant-heat, downwind-plank, and encirclement exposure (`0.35×` step weight).
  5. **LCES safety retreat:** idle/depot-starved crews in high heat (`hazard >= 0.85`) step one orthogonal cell toward lower hazard.
  6. **Target-stickiness hysteresis (`1.15×`)** cuts route oscillation.
  7. **En-route depot stock reservation** orders refilling agents by distance and reserves stock before arrival.
  8. **Optional vulnerability weighting (`3.0×`)** biases priority toward vulnerable assets when a `VulnerabilityLayer` is supplied.

## 5. Vulnerability & Hazard Scoring (`engine/vulnerability.py`)
Optional `VulnerabilityLayer` (`synthetic` / `historical` / `organiser`) rasterises asset zones onto a `64 × 64` weight grid and computes:
- `vulnerable_area_impacted_ha` / `vulnerable_area_total_ha`
- `assets_protected` / `assets_total`
- `vulnerability_weighted_exposure`
- `firefighter_hazard_exposure` (sum of `cell_hazard_score` across agents and ticks — proximity/heat index only, **not** actual casualties or injury probability)
- `preventive_wetlines_applied` vs `reactive_suppressions_applied`


## 6. 12th-Hour Challenge Architecture (`THE WIND SHIFT`)
- `engine/interventions.py`: `_failed_agents` set permanently disables units without resetting consumption or redistributing unavailable stock.
- `engine/spread.py`: `inject_ignition()` adds eligible `UNBURNED` ignitions in place; `clone()` deep-copies grids, timers, failed set, and NumPy `bit_generator.state`.
- `engine/fire_fronts.py`: 8-connected BFS connected components with overlap-based ID tracking and per-front risk/fuel/asset/travel/hazard scoring.
- `engine/disruption.py`: Atomic validated disruption injection (`DuplicateDisruptionError` idempotency), monotonic `time.perf_counter()` latency breakdown, and fair Snapshot & Fork comparison (`Original` vs `Adaptive`).
- `api/main.py`: `POST /api/simulations/{id}/disrupt` and `POST /api/wind-shift/compare`.
