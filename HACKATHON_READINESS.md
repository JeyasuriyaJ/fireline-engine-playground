# HACKATHON_READINESS.md — MISSION 01: THE FIRELINE

> Verified offline build and benchmark audit on branch `integration/team-components` (19 December 2026). All synthetic data, heuristic forecasts, and simulated safety indices are labelled explicitly. No changes pushed.

---

## 1. Official PS Requirement Coverage

| Official PS Requirement | Status | Evidence | Remaining Gaps |
|---|---|---|---|
| **64 × 64 spatial grid** | **COMPLETE** | Enforced in `shared/contracts.py`, `engine/spread.py`, `tests/test_engine.py`, `tests/test_integration.py`. | Re-check alignment once organiser rasters arrive. |
| **100 metres per cell** | **COMPLETE** | `CELL_METRES = 100` used in slope grade and `100 m` travel metrics. | Verify CRS/resampling against organiser metadata. |
| **10-minute simulation interval** | **COMPLETE** | `STEP_MINUTES = 10` enforced in clock validator and `engine/preprocessing.py`. | Confirm cadence of real weather/observation inputs. |
| **Limited firefighting resources & operational constraints** | **COMPLETE** | `engine/interventions.py` enforces orthogonal movement, `NO` entry into `BURNING`/`NON_BURNABLE`, onboard capacity, cooldowns, finite depot stock, and `2`-step temporary containment timers. | Abstract resource units pending agreed real-world operational specs. |
| **Mandatory utilisation of core organiser datasets** | **MISSING** | Strict validated adapter (`engine/datasets.py`, `engine/preprocessing.py`, `scripts/preprocess_dataset.py`) exists; `external-review/akshy/.../QUALITY.md` confirms zero organiser files released. | Organiser datasets not supplied yet; raw format parsing, imputation, unit conversion, and CRS resampling await actual schemas. |
| **Data preprocessing (missing, duplicates, inconsistent formats, alignment)** | **COMPLETE (Synthetic/CSV)** | `engine/raw_preprocessing.py` + `scripts/preprocess_dataset.py --mode raw` handle missing values (`reject`/`median`/`forward_fill`), exact/conflicting duplicates, invalid ranges, explicit unit conversions (`degF`/`K`, `km/h`/`mph`, `ft`, `percent`), spatial resampling (`nearest`/`bilinear`), contiguous `10-min` circular-wind interpolation, engineered features, and SHA-256 JSON audit report (`docs/preprocessing_report_synthetic.json`). Strict aligned-CSV adapter `engine/preprocessing.py` retained. | Raw format adapter mapping (e.g. GeoTIFF/NetCDF/custom schemas) awaits actual organiser files. |
| **Predictive AI (ignition probability, propagation, vulnerable zones)** | **PARTIAL** | Run-level disjoint synthetic benchmark (`scripts/train_synthetic_model.py`, `models/synthetic_model_report.json`): `logistic_regression` (`val PR-AUC 0.3968`, `test PR-AUC 0.4344`, `ROC 0.7429`, `F1 0.4486`, `Brier 0.13392`), `random_forest` (`test PR-AUC 0.4301`, `ROC 0.7456`, `Brier 0.13323`, portable zero-pickle JSON `18.44 ms/grid`), `gradient_boosting` (`test PR-AUC 0.4105`, `F1 0.4508`, `Brier 0.13539`), vs exact `engine_heuristic` oracle (`test PR-AUC 0.4545`, `Brier 0.13086`). Live `/api/ai-metadata` + `Data & AI` dashboard panel wired; invalid/corrupt model fallback tested. | Real-data 10-min predictive model blocked on mandatory organiser datasets. External 24 h / 1 h datasets remain incompatible and separated. |
| **Physics-based wildfire simulation** | **PARTIAL** | Synchronous stochastic CA (`engine/spread.py`) models elevation, slope, vegetation density, fuel moisture, wind speed/direction, temperature, humidity, barriers, dynamic weather schedules, and paired RNG draws. | Coefficients uncalibrated; no ember spotting or coupled atmosphere; suppression pauses fire for `2` ticks without reducing fuel. |
| **Autonomous multi-agent coordination & resource optimisation** | **COMPLETE (Synthetic)** | `agents/planner.py` (`astar-adaptive-v4`; reference `v3` kept in `agents/planner_v3.py`) provides fair baseline A* and coordinated preventive wetlines, fuel-burnout/mop-up awareness, containment-timer standby (no double-coverage), LCES safety retreat, target-stickiness hysteresis, hazard-scored A*, en-route depot stock reservation, and optional vulnerability weighting. | Further validation required on actual organiser terrain, weather, and asset distributions. |
| **Interactive visualisation & resource management** | **COMPLETE** | Procedural **3D Forest Command Centre** (`frontend/src/components/simulation/three/`, React 19 + R3F v9 + drei v10 + Three.js `0.170.0`) with instanced conifers/broadleaf/snags, sky/shadows, animated flames/smoke/embers, ground-crew-only 3D firefighters, water arcs, A* routes, depot tanks, 3D synthetic asset markers, risk overlay, Top-Down/Iso/Cam controls, automatic 2D WebGL fallback, `3D Forest`/`2D Map` Comparison mode, and live **Data & AI** tab (`/api/ai-metadata`). | Custom `ProcessedDataset` upload UI, weather-schedule editor, and `/api/forecast` UI layer not yet exposed in React. Upstream `Ooty-hacks-3D` licence file missing (`THIRD_PARTY.md`). |
| **Quantitative baseline vs optimised evaluation** | **COMPLETE (Synthetic)** | Paired RNG harness (`engine/benchmark.py`, `/api/compare`) + `docs/team_planner_benchmark_results.json` + 32-pair held-out & unseen evaluations below. All regressions and time limits retained honestly. | Re-run on organiser scenarios once delivered. |
| **Offline core functionality** | **COMPLETE** | `33` pinned Windows cp312 wheels (`72.1 MB`) saved in local ignored `wheelhouse/`. Clean isolated venv install (`pip install --no-index --find-links wheelhouse -r requirements.txt`) exited `0` and passed `24/24` API/planner/model/preprocessing tests offline. Static `frontend/dist/` has `0` external URLs (Node not needed at runtime). | Copy `wheelhouse/` alongside the repo when transferring to a disconnected demo laptop (ignored by git). |
| **Software-based solutions only** | **COMPLETE** | Pure Python + TypeScript/React software stack. | None. |
| **Technical documentation & licensing** | **PARTIAL** | Complete suite: `README.md`, `ARCHITECTURE.md`, `DATASET_INTEGRATION_GUIDE.md`, `DEMO_GUIDE.md`, `KNOWN_LIMITATIONS.md`, `THIRD_PARTY.md`, `HACKATHON_READINESS.md`, `PROJECT_CONTEXT.md`, `docs/STATUS.md`. | Four upstream contributor repos (`THIRD_PARTY.md`) lack top-level licence files — clarify permissions before public redistribution. Public Render URL still serves old playground (`render.yaml` already targets `api.demo:app`). |

---

## 2. Actual Benchmark Results (`astar-adaptive-v4` vs Fair `BASELINE` and Reference `v3`)

All runs use identical initial conditions, weather schedules, resources, depots, and paired full-grid RNG draws. **Time-limit runs are NOT counted as contained.** Simulated firefighter hazard and synthetic asset metrics are exposure indices only — **never** actual casualties or lives saved.

| Suite | Pairs | Strategy | Burned Area (ha) | Contained | Suppressant | Travel (m) | Sim Hazard (idx) | Notes |
|---|---:|---|---:|---:|---:|---:|---:|---|
| **Orig 16-pair** (`flat`, `ridge`, `wind_shift`, `wet`; seeds `7–10`) | 16 | Baseline | `1049` | `3/16` | `231` | `25,900` | `304.6` | Reference |
| | 16 | `v3` | `834` (`+20.50%`, `11W/2L/3T`) | `1/16` | `242` (`-4.76%`) | `26,100` (`-0.77%`) | `309.5` (`-1.60%`) | Archived (`planner_v3.py`) |
| | 16 | **`v4`** | **`839` (`+20.02%`, `11W/3L/2T`)** | **`4/16`** | **`188` (`+18.61%`)** | **`20,500` (`+20.85%`)** | **`243.3` (`+20.13%`)** | **Accepted (`wet` s=10 loss: `3→7 ha`)** |
| **Held-out 32-pair** (8 scenarios incl. steep slope, scarce 2-depot, double reversal, 4-crew; seeds `101–104`) | 32 | Baseline | `5039` | `2/32` | `455` | `67,600` | `1324.9` | Reference |
| | 32 | `v3` | `4383` (`+13.02%`) | `1/32` | `434` (`+4.62%`) | `73,200` (`-8.28%`) | `1098.6` (`+17.08%`) | Reference |
| | 32 | **`v4`** | **`4479` (`+11.11%`, `20W/12L/0T`)** | **`5/32`** | **`375` (`+17.58%`)** | `69,300` (`-2.51%`) | **`1070.7` (`+19.19%`)** | Travel trade-off `-2.51%` |
| **Unseen 32-pair** (same 8 scenarios; seeds `201–204`) | 32 | Baseline | `4455` | `5/32` | `442` | `66,600` | `1197.0` | Reference |
| | 32 | `v3` | `3948` (`+11.38%`) | `2/32` | `425` (`+3.85%`) | `69,500` (`-4.35%`) | `1027.6` (`+14.15%`) | Reference |
| | 32 | **`v4`** | **`4011` (`+9.97%`, `23W/9L/0T`)** | **`5/32`** | **`385` (`+12.90%`)** | `67,400` (`-1.20%`) | **`1092.6` (`+8.72%`)** | Travel trade-off `-1.20%` |
| **Settlement** (ridge + step-5 wind shift + synthetic assets; seeds `7–10`) | 4 | Baseline | `447` | `0/4` | `62` | `6,100` | `90.6` | Vuln `39 ha`, Assets `4/12` |
| | 4 | **`v4`** | **`341` (`+23.71%`, `4W/0L/0T`)** | `0/4` | **`61` (`+1.61%`)** | `7,300` (`-19.67%`) | **`88.4` (`+2.47%`)** | **Vuln `18 ha`, Assets `7/12`** |
| **Settlement Unseen** (seeds `201–204`) | 4 | Baseline | `566` | `0/4` | `67` | `5,100` | `200.2` | Vuln `36 ha`, Assets `4/12` |
| | 4 | **`v4`** | **`453` (`+19.96%`, `4W/0L/0T`)** | `0/4` | **`64` (`+4.48%`)** | `6,400` (`-25.49%`) | **`136.5` (`+31.82%`)** | **Vuln `19 ha`, Assets `6/12`** |

*(Live UI default check at `0.15` moisture override, seed `7`, spaced crews: Baseline `241 ha` vs AI-Guided `252 ha` [`-4.6%`], water `15→14` [`+6.7%`], travel `1900→2300 m` [`-21.1%`], vulnerable area `14→17 ha` [`-21.4%`], assets `0/3→0/3`, simulated hazard `76.7→49.2` [`+35.9%`] — displayed honestly with red/green cards in the Comparison tab.)*

---

## 3. Root Causes Resolved in `v4`
Trace inspection (`demo-wet s=7,10`, `demo-flat s=8`, `synthetic_settlement s=8,9`, `double_wind_reversal s=202`) proved:
1. **Infinite fuel-freeze trap:** Repeatedly suppressing wet `fuel=0.6` cells froze fuel decay so `v3` held 2-ha fires alive past step 20 (`1/16` contained). Fix: skip low-spread fires (`expected_ign < 0.35`, no vulnerable asset at risk) so they burn out naturally (`4/16`, `5/32`, `5/32`).
2. **Double-coverage standby hazard:** `v3` marched a spare unit next to an already-covered held fire (`h=0.5–0.7` for 7 ticks). Fix: skip standby when a ready/cooling crew is already adjacent.
3. **High-heat stranded waiting:** Depot-starved units stood inside `h=4.0–4.4` flames. Fix: LCES orthogonal retreat when `hazard >= 0.85`.
4. **Target oscillation:** `retgt=20–26` per run. Fix: `1.15×` hysteresis bonus on valid previous target.

---

## 4. Verification Evidence
- **Unit/API/Integration tests:** `pytest tests -q -p no:cacheprovider` → **`128 passed, 1 warning`** (`StarletteDeprecationWarning`, non-fatal).
- **Clean offline venv verification:** `wheelhouse/` (`33` wheels, `72.1 MB`) → `pip install --no-index --find-links wheelhouse -r requirements.txt` exited `0` in fresh `%LOCALAPPDATA%\Temp\fireline-offline-check-venv`, and offline `pytest tests\test_demo.py tests\test_synthetic_model.py tests\test_raw_preprocessing.py` → **`24 passed, 1 warning`**.
- **Offline RF vs Heuristic planner check (8 pairs, seeds `7–8`, `astar-adaptive-v4`):** Heuristic `491 → 377 ha (+23.22%, cont 2/8, res 94, dist 10500 m)` vs portable JSON `SyntheticForest` `491 → 386 ha (+21.38%, cont 2/8, res 119, dist 14600 m)`.
- **Frontend check & build:** `tsc --noEmit && vite build` → **exit `0`**, static bundle in `frontend/dist/` (`index-DHnWRvQE.js`).
- **Live browser verification (`http://127.0.0.1:8001/`):** Verified exact preset agents (`[31,32],[34,35],[32,34]`), 3D forest, `3D → 2D → 3D` round-trip, `Data & AI` (`GET /api/ai-metadata` HTTP `200`), and exact `Wind-shift settlement` seed-7 scorecard (`84 → 51 ha`, `16 → 14` water, `1500 → 2000 m` travel regression, `7 → 3 ha` vuln, `1 → 2/3` assets, `3.47 → 1.24` exposure, `14.88 → 8.60` sim hazard; `0` console/WebGL errors, `0` failed requests across `50` calls).

---

## 5. Known Limitations & Remaining Blockers
- **No organiser datasets or real-world 10-min trained AI model yet.**
- **Temporary suppression only** (`2` ticks, fuel unchanged); uncalibrated spread parameters; no spotting.
- **In-memory single-process run store** (restarts clear active runs).
- **Clean offline `wheelhouse/` install** unverified on a disconnected machine.
- **Contributor software licences** missing in 3 upstream repos (`THIRD_PARTY.md`) — obtain explicit team permission before public redistribution.
- **Public Render deployment** still serves the older playground rather than `api.demo:app` + `frontend/dist/`.

---

## 6. Startup & Recommended Demonstration
1. **Launch locally:** Double-click `START_DEMO.cmd` (or run `& "$env:LOCALAPPDATA\Temp\fireline-test-venv\Scripts\python.exe" -m uvicorn api.demo:app --host 127.0.0.1 --port 8001 --workers 1`) and open `http://127.0.0.1:8001/`.
2. **Recommended judge demo flow:**
   - Select **`Wind-shift settlement (Synthetic)`**, set **Fuel Moisture to `0.25`** (or keep `0.15` to show honest trade-offs/regressions!), keep **Seed `7`**, **3 units / 4 capacity**, **20 steps**.
   - Click **Apply Config & New Run** → toggle **Risk Heatmap** → step to `5–9` showing the step-5 wind reversal, water suppression arcs, dashed A* routes, and synthetic asset rings (`Hillside Village`, `Evac Road`, `Ranger Clinic`).
   - Open **Comparison** → **Run Comparison** → scrub synchronized playback comparing **LEFT · Conventional Reactive Firefighting** vs **RIGHT · FIRELINE Predictive and Coordinated Firefighting**, highlighting the 6-card scorecard, live crew decision callouts (`Wetlines` vs `Direct`), and non-casualty disclaimer.


---

## 7. 12th-Hour Challenge: THE WIND SHIFT
Implemented and documented in [WIND_SHIFT_CHALLENGE.md](WIND_SHIFT_CHALLENGE.md): event-driven in-place disruption (`engine/disruption.py`), permanent unit failure (`engine/interventions.py`), secondary ignition + RNG-preserving `clone()` (`engine/spread.py`), BFS fire fronts (`engine/fire_fronts.py`), fair Snapshot & Fork comparison (`POST /api/wind-shift/compare`), live disruption API (`POST /api/simulations/{id}/disrupt`), 3D/2D failed-unit indicators, and 6-seed benchmark (`docs/wind_shift_benchmark_results.json`). All `128` existing + `8` new Wind Shift tests pass (`136/136` total).
