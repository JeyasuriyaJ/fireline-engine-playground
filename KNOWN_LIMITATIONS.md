# KNOWN_LIMITATIONS.md

Explicit engineering, scientific, operational, and licensing limitations of **THE FIRELINE** as of 19 December 2026.

## 1. Data & Predictive AI Limitations
- **Mandatory organiser datasets are missing:** Zero official organiser files exist in the workspace or `Downloads/`. All current simulation presets and raw-preprocessing audits are **synthetic**.
- **No real-world 10-minute predictive AI model yet:** The optional ML model (`models/synthetic_forest.json`) and benchmark (`models/synthetic_model_report.json`) are trained strictly on **synthetic** engine transitions without interventions.
- **Why the physics heuristic remains default:** Because the cellular automaton itself generates the synthetic labels, the exact engine heuristic (`test PR-AUC 0.4545`, `Brier 0.13086`) strictly outperforms `logistic_regression` (`0.4344`), `random_forest` (`0.4301`), and `gradient_boosting` (`0.4105`) on held-out synthetic runs — and delivers lower water (`94 vs 119`) and travel (`10500 vs 14600 m`) with `astar-adaptive-v4`. Switching to a synthetic surrogate by default would degrade accuracy and waste resources.
- **External historical datasets are incompatible:** Next Day Wildfire Spread (`1 km / 24 h`), UCI Algerian Forest Fires (regional daily), and OT-WildfireState (`23.4 m / 60 min` cumulative footprint) cannot validate `100 m / 10 min` active ignition. They remain strictly separated from live inference.
- **Coarse resampling disclaimer:** Bilinear/nearest resampling from coarser sources (`32×32 → 64×64` or temporal gap interpolation) does not create true `100 m` or `10 min` ground truth.

## 2. Simulation Physics Limitations
- **Uncalibrated coefficients:** Spread parameters (`BASE_HAZARD=0.9`, `WIND_COEFFICIENT=0.12`, `GRADE_COEFFICIENT=2.0`, `FUEL_PER_STEP=0.2`) are physics-informed approximations, not empirically fitted to organiser fire records.
- **Temporary suppression only:** Suppressing a cell sets `CONTAINED` for `2` ticks without reducing fuel — burning cells hold intensity and resume after expiry unless nearby fuel exhausts or wetlines block spread.
- **No ember spotting or coupled fire-atmosphere feedback:** Spread is strictly 8-neighbour local adjacency.
- **Initial fuel assumption:** `ProcessedDataset` initialises `remaining_fuel = vegetation_density` pending organiser fuel metadata.

## 3. Optimisation & Safety Metric Limitations
- **Heuristic planning, not global optimality:** `astar-adaptive-v4` is deterministic per-tick greedy global assignment with `1.15×` hysteresis; rare regressions occur (e.g., `demo-wet s=10`: `3 → 7 ha`; travel distance `-2.51%` held-out, `-1.20%` unseen).
- **Simulated exposure ≠ casualties:** Vulnerability layers and firefighter hazard exposure (`cell_hazard_score`) are illustrative synthetic indices of proximity/heat/downwind exposure — **never** actual casualties, lives saved, or calibrated injury probabilities.
- **Abstract resource units:** Water/retardant capacities and refill rates (`2.0/step`) use abstract units pending real operational specs.

## 4. Application, UI & Deployment Limitations
- **Single-process in-memory run registry:** Server restart clears active simulation runs; no database.
- **Bounded API comparison/forecast caps:** `POST /api/compare` caps at `160` run-steps; `POST /api/forecast` caps at `80` run-steps.
- **UI workflow gaps:** React does not yet expose custom `ProcessedDataset` JSON file upload, interactive weather-schedule editing, or `/api/forecast` ensemble uncertainty maps (all supported by backend APIs).
- **Embedded webview fullscreen & layout:** Native fullscreen toggle depends on browser window permissions; dual 3D comparison stacks vertically on narrow viewports (`<1280 px`).
- **Stale public Render site:** Existing Render deployment still serves the older playground rather than `api.demo:app` + `frontend/dist/` (do not publish without team approval).

## 5. Licensing Limitations
- Four upstream contributor GitHub repositories referenced in [THIRD_PARTY.md](THIRD_PARTY.md) (`akshyece2025/Ooty-Hacks`, `yuvasri0912/ooty-hacks`, `yuvasri0912/Ooty-hacks-3D`, and `vedavarshanr2025ece-blip/Ooty-Hacks`) contain **no top-level software licence files**. Obtain explicit contributor written permission/licensing before public redistribution.
