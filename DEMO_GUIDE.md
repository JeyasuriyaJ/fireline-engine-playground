# DEMO_GUIDE.md — Hackathon Demonstration Script

Selected demonstration scenarios based on **actual measured simulation evidence** (no hardcoded outcomes). Aggregate benchmark regressions remain documented in [HACKATHON_READINESS.md](HACKATHON_READINESS.md).

## Startup (Offline-Capable)
1. Double-click **`START_DEMO.cmd`** (uses `.venv\Scripts\python.exe` if present, otherwise `%LOCALAPPDATA%\Temp\fireline-test-venv\Scripts\python.exe`).
2. Open **`http://127.0.0.1:8001/`** in Chrome/Edge. Wait for green **`Backend Connected`**.
3. Confirm **`3D · 64×64`** WebGL scene renders (use **`2D`** toggle if running on a GPU-constrained machine).

## Four Selected Demonstration Scenarios

| # | Purpose | Dashboard Preset / Config | Exact Seed & Settings | Actual Measured Result (Paired `B` → `astar-adaptive-v4`) |
|---|---|---|---|---|
| **1** | **Standard Coordination** | `Synthetic flat forest` | Seed `7`, `3` units / `4` cap, `20` steps, `32°C`, `30%` RH, `4 m/s` from `270°` (W), ignitions `[32,32], [35,35]` *(benchmark fixture: `28°C, 40% RH, 0.25 moisture`)* | Benchmark `demo-flat s=7`: `54 → 43 ha` (`+20.4%`). *(Honest note: `s=8` regressed `49 → 50 ha`.)* |
| **2** | **Wind-Shift Dynamic Replanning** | Benchmark `demo-wind_shift` *(step-5 shift to `35°C, 20% RH, 8 m/s, 90° E`)* | Seed `7`, `3` units / `4` cap, `20` steps, ignitions `[32,32], [35,35]` | Benchmark `demo-wind_shift s=7`: `129 → 79 ha` (**`+38.8%`**). All 4 seeds `7–10`: `555 → 380 ha` (**`+31.5%`**). |
| **3** | **Synthetic Settlement Protection** | **`Wind-shift settlement (Synthetic)`** | Seed `7`, `3` units / `4` cap, `20` steps, `31°C`, `32%` RH, `4 m/s` from `270°` → step 5 shift to `35°C, 20% RH, 7.5 m/s, 90° E`, ignitions `[32,32], [35,35]`, **exact preset agents `[(31,32),(34,35),(32,34)]`**, depot `[30,32]` stock `8` | Live verified (`v4`): `84 → 51 ha` (**`+39.3%`**), water `16 → 14` (**`+12.5%`**), travel `1,500 → 2,000 m` (**`−33.3%` regression**), vulnerable area `7 → 3 ha` (**`+57.1%`**), assets protected **`1/3 → 2/3` (`+100%`)**, exposure `3.47 → 1.24` (**`+64.4%`**), sim hazard `14.88 → 8.60 idx` (**`+42.2%`**). Across seeds `7–10`: `447 → 341 ha` (`+23.7%`), assets `4/12 → 7/12`. |
| **4** | **Baseline vs Optimised Comparison** | **Comparison Tab** on `Wind-shift settlement (Synthetic)` | Same identical initial state, resources, wind schedule, synthetic asset overlay, and paired seed `7` | Shows `LEFT: Conventional Reactive Firefighting` vs `RIGHT: FIRELINE Predictive and Coordinated Firefighting` in synchronized 3D (or 2D), 6-card green/red scorecard, live crew callouts (`Wetlines` vs `Direct`), and non-casualty disclaimer. |

> **Honesty reminders for judges:**
> - All current scenarios use **synthetic** environmental data and an **untrained heuristic** risk forecast (mandatory organiser datasets are not yet supplied).
> - Never claim actual casualties prevented or lives saved — present vulnerable area, synthetic assets protected, weighted exposure, and simulated firefighter hazard exposure.
> - Mention the real aggregate trade-offs (e.g., `wet s=10` regressed `3 → 7 ha`; travel distance regressed `-2.51%` on held-out 32-pair and `-1.20%` on unseen 32-pair).

## 3-Minute Live Pitch Flow
1. **3D Overview (45 s):** Load **`Wind-shift settlement (Synthetic)`** → **Apply Config & New Run** → toggle **Risk Heatmap** → step through `0 → 9` pointing out pine terrain, firefighter models between trees, step-5 wind arrow reversal, water suppression arcs, A* routes, wetline blocks, and `Hillside Village (syn)` / `Evac Road (syn)` / `Ranger Clinic (syn)`. Click a firefighter (`F1`/`F2`/`F3`) to display its actual backend decision reason. Try **`Top` / `Iso` / `Cam`** and **`2D` / `3D`** toggle.
2. **Comparison (75 s):** Open **Comparison** → **Run Comparison** → scrub synchronized playback → contrast **LEFT (Conventional Reactive)** vs **RIGHT (FIRELINE Predictive & Coordinated)** → highlight the 6-card scorecard (green improvements & red regressions both visible!) and crew decision callouts (`Wetlines` vs `Direct`).
3. **Data & AI (45 s):** Open **Data & AI** tab → show the honest organiser-dataset banner, raw preprocessing audit stats (`1027 → 4096` cells, cleaning, unit conversion, resampling notes, SHA-256 digest), run-level disjoint ML benchmark (`logistic_regression` vs `random_forest` vs `gradient_boosting` vs exact `engine_heuristic` oracle), feature importances, and known limitations.
4. **Offline Check (15 s):** Mention zero external CDN/API dependencies and verified `--no-index` local `wheelhouse/` install.


## 12th-Hour Wind Shift Demonstration
1. Click **Emergency Replanning** in the left sidebar.
2. Keep defaults (Step `5`, Wind `90°` at `8.5 m/s`, Failed Unit `F2`, Secondary Ignition `[22, 44]`) or customise parameters.
3. Click **Compare Original vs Adaptive** to run the fair Snapshot & Fork evaluation and review before/after wind, `Unit F2 Offline`, red `X` markers in 3D/2D, measured replanning latency (`~111 ms`), honest post-disruption KPIs, emergency event log, and dynamic crew reassignments.
4. See [WIND_SHIFT_CHALLENGE.md](WIND_SHIFT_CHALLENGE.md) for the full 6-seed benchmark (including honest regressions on seeds `9` and `10`).
