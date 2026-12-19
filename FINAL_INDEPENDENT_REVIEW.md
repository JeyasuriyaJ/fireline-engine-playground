# FINAL_INDEPENDENT_REVIEW.md — Independent Technical Assurance & Judge Review

**Project:** THE FIRELINE — Autonomous Wildfire Simulation & Containment Intelligence (`OOTY HACKS 2026 | MISSION 01`)  
**Reviewed Branch / State:** Local branch `integration/3d-frontend` (HEAD commit `d876522` + uncommitted working-tree changes; nothing pushed or published)  
**Review Mode:** Strict read-only independent audit (no source files, benchmark JSONs, tests, or existing docs were modified)  
**Date:** 2026-12-19

---

## 1. Executive Summary & Verdicts

| Assessment Dimension | Verdict | Rationale |
|---|---|---|
| **Synthetic Demonstration Readiness** | **CONDITIONAL PASS (Ready for Local Synthetic Demo)** | `128/128` pytest tests pass, `synthetic_settlement` seeds `7–10` and `docs/team_planner_benchmark_results.json` reproduce cleanly, `3D`/`2D` UI displays real backend outputs without hardcoded outcomes, and `time_limit` runs are never marked `contained`. Caveats: seed `7` applies `0` preventive wetlines, `raw_preprocessing` has a reproduced `reject`-policy bug, and docs have stale mismatches. |
| **Full Official PS Submission Readiness** | **NOT READY (Blocked)** | Mandatory organiser core datasets are **missing** (`data/organiser/` absent; `Downloads/` contains only `PS1_THE_FIRELINE.pdf`). Real-world `100 m / 10 min` predictive validation does not exist. Four upstream contributor repositories lack top-level software licences. Public Render deployment is stale and changes are uncommitted. |

**Independent Assessment Score (NOT an official organiser rubric): `66 / 100`**

| Category | Max | Score | Summary Evidence |
|---|---:|---:|---|
| Official PS compliance | 25 | **14** | `64×64`, `100 m`, `10 min`, constraints, offline runtime, paired compare, and software-only all verified; **missing mandatory organiser datasets** and real-data validation; GeoTIFF/NetCDF unimplemented. |
| Simulation correctness | 20 | **14** | Wind `FROM+180°`, slope uphill > downhill, hazard vector sign, fuel/intensity updates, `2`-tick hold, containment termination, and paired RNG all verified in code and live checks; uncalibrated constants, fuel-neutral suppression, no spotting, and `dataset_digest` excludes weather schedules. |
| Predictive intelligence | 15 | **7** | Disjoint run-level splits, exact JSON report arithmetic, invalid-output fallback, and **justified heuristic default**; no real-world data, LR-vs-RF artifact mismatch, flat/ridge confounding, LR tail overconfidence, and non-comparable latency metric. |
| Resource optimisation | 15 | **12** | Fair safe `BASELINE`, clean admissible `safe_astar`, `astar-adaptive-v4` fixes v3 fuel-freeze trap, verified `+20.02%` ha / `3→4/16` cont on persisted 16-pair JSON and `+23.71%` ha / `4→7/12` assets on settlement `7–10`; unpersisted 32-pair suites, settlement travel `-19.67%`, per-seed hazard regressions, and `wet=0` on seed `7`. |
| Innovation | 10 | **8** | Procedural sunlit 3D Forest Command Centre + 2D WebGL fallback, synchronized 3D/2D paired replay, zero-pickle JSON tree export, honest non-casualty synthetic exposure overlay, and live `Data & AI` audit panel. |
| UI and demonstration quality | 10 | **8** | Verified real backend rendering, clean `3D`/`2D` switch, honest green/red scorecard, zero runtime external asset requests; `1.68 MB` JS chunk, client-side compare leaks server `runs`, stale Render URL, and UI lacks dataset upload / forecast / weather-schedule editors. |
| Documentation and reproducibility | 5 | **3** | Broad doc suite + pinned `requirements.txt` (`33` pkgs) + `wheelhouse/` (`33` wheels); stale `PROJECT_CONTEXT.md` body, `HACKATHON_READINESS.md` contradictions, `ARCHITECTURE.md` typo, missing persisted 32-pair JSON, and missing licences on 4 contributor repos. |
| **Total** | **100** | **66** | *Independent engineering rubric — not an organiser score sheet.* |

---

## 2. Official `PS1_THE_FIRELINE.pdf` Requirements & Verified Status

*(Source: `PS1_THE_FIRELINE.pdf`, 2 pages, uploaded in session.)*

| Official Requirement / Constraint | Independent Status | Code / Test Evidence | Blocking Gap |
|---|---|---|---|
| `64 × 64` spatial grid | **COMPLETE** | `shared/contracts.py:6` (`GRID_SIZE = 64`), validated in `Environment`, `SimulationState`, `engine/spread.py`. | Re-verify upon real raster arrival. |
| `100 m` cell resolution | **COMPLETE** | `shared/contracts.py:7` (`CELL_METRES = 100`), used in `engine/spread.py:156` and `engine/interventions.py:98`. | Confirm CRS projection on organiser data. |
| `10 min` simulation interval | **COMPLETE** | `shared/contracts.py:8` (`STEP_MINUTES = 10`), enforced by `SimulationState.validate_clock` (`shared/contracts.py:141-145`). | Confirm temporal cadence of real data. |
| Mandatory core organiser datasets | **MISSING** | `data/organiser` does not exist (`Test-Path` = `False`); `Downloads/` has only `PS1_THE_FIRELINE.pdf`; `api/main.py:315-316` hardcodes `dataset_type="synthetic"`, `organiser_dataset_available=False`. | Official files not supplied. |
| Data preprocessing (missing, duplicates, inconsistent formats, alignment, feature engineering) | **PARTIAL** | `engine/raw_preprocessing.py` handles CSV missingness, exact/conflicting duplicates, explicit unit conversions, bilinear/nearest resampling, circular-wind 10-min interpolation, and SHA-256 reports. | CSV-only (no GeoTIFF/NetCDF); **reproduced `missing_policy="reject"` bug** (`H-1`); silent `burnable_mask=True` fallback (`M-6`); engineered features summarised only, not persisted in dataset arrays. |
| Predictive AI (ignition prob, propagation, vulnerable zones) | **PARTIAL** | Disjoint synthetic benchmark in `scripts/train_synthetic_model.py` + `models/synthetic_model_report.json`; validated wrapper/fallback in `engine/risk.py`. | No real-world `100 m / 10 min` training/validation labels; `LR` selected vs `RF` exported (`H-3`). |
| Physics-based simulation (elevation, slope, veg, moisture, wind, weather) | **PARTIAL** | `engine/spread.py:136-196` verified for wind `FROM+180°`, uphill slope, veg/moisture receptivity, temp/humidity, weather schedules, and paired full-grid RNG. | Uncalibrated constants; suppression pauses `2` ticks with zero fuel reduction; no ember spotting or coupled atmosphere (`M-8`). |
| Multi-agent coordination & constraints (movement, capacity, cooldown, finite depots) | **COMPLETE (Synthetic)** | `engine/interventions.py:14-140` enforces orthogonal move, blocked `BURNING`/`NON_BURNABLE`, capacity, `1`-tick cooldown, finite depot refill (`2.0/step`), ascending `agent_id` contention. | Abstract resource units pending operational specs. |
| Resource optimisation & adaptability | **COMPLETE (Synthetic)** | `agents/planner.py` (`astar-adaptive-v4`) with burnout awareness, preventive wetlines, timer standby (no double-coverage), LCES retreat, `1.15×` hysteresis, en-route depot reservation, optional vulnerability weighting. | Further validation required on organiser data; `wet=0` on settlement seed `7`. |
| Interactive visualisation | **COMPLETE** | Procedural 3D Forest (`frontend/src/components/simulation/three/`) + automatic 2D WebGL fallback, `Data & AI` panel, synchronized side-by-side comparison. | No UI for custom `ProcessedDataset` upload, `/api/forecast`, or weather-schedule editor. |
| Baseline vs optimised evaluation (identical conditions) | **COMPLETE (Synthetic)** | `engine/benchmark.py` verified for fresh engine/planner per run, shared predictor config (`Strategy.BASELINE`), identical seed RNG draws, `dataset_digest` check, and honest signed `%` deltas. | Client compare UI bypasses `POST /api/compare` (`H-2`); `32`-pair suites unpersisted (`H-4`). |
| Offline core without continuous internet | **COMPLETE (Local Host)** | `wheelhouse/` has `33` wheels matching `33` lines in `requirements.txt`. `frontend/dist/` has `0` runtime external fetches (only 5 static doc/error URLs inside minified React/R3F strings). | Physical air-gapped machine transfer not independently tested in this review; `wheelhouse/` is Windows cp312-only and git-ignored. |
| Software-only & technical documentation | **PARTIAL** | Pure Python + TypeScript/React stack and full doc suite. | Doc contradictions (`H-4`), missing licences on 4 contributor repos (`M-3`), stale Render config (`M-4`). |

---

## 3. Independent Technical Verification (19 Review Dimensions)

1. **Physics-based wildfire propagation (`engine/spread.py:136-196`):** Verified directly. Full `(64, 64)` uniform RNG draw runs every tick (`line 177`). `weather_factor` clips `0.025*(T-25) - 0.012*(H-40)` to `[-2, 2]`. `direction` clips `0.12*projected_wind + 2.0*grade` to `[-3, 3]`. Non-overlapping slices in `_overlap()` prevent wraparound across grid edges.
2. **Wind and slope influence (`engine/spread.py:141-161`):** Verified by live Python check:
   - Wind FROM `270°` (west, `6 m/s`): `P_east(32,33) = 0.2731 > P_west(32,31) = 0.0728` (`True`).
   - `synthetic_ridge` (eastward `0.1` grade, `0 m/s` wind): `P_uphill(32,33) = 0.1727 > P_downhill(32,31) = 0.1193` (`True`).
   - Note: `grade` is clipped to `[-tan(slope_deg_target), +tan(slope_deg_target)]` (`line 157`), so `slope_deg` acts as a cap on elevation-derived grade rather than independently increasing spread when `elevation_m` is flat.
3. **Vegetation and moisture influence (`engine/spread.py:88-90, 164`):** `receptivity = vegetation_density * (1 - fuel_moisture)`, multiplied by `self._fuel` (`remaining_fuel`). Zero moisture/veg or zero fuel strictly yields zero probability.
4. **Suppression and reignition (`engine/interventions.py:99-115, 131-140`, `engine/spread.py:173-191`):** Actions apply **before** ignition draws (`step:173`). Suppression consumes `>= 1.0` unit, imposes `1`-step cooldown (verified: `cooling` captured before `_apply_one`, decremented at lines `71-72`), sets `CONTAINED` for `2` ticks (`release_step = step + 2`), stores `_held_fire[target] = intensity`, and zeroes `intensity[target]` without reducing `fuel`. After `step += 1`, `release_expired()` restores `BURNING` and held intensity (or `UNBURNED` for wetlines). Clean, deterministic, explicitly documented — though physically simplified.
5. **Containment termination rules (`engine/spread.py:93-98, 192-193`):** Marks `CONTAINED` (`_contained_at = step * 10`) **only** when zero `BURNING` cells AND `not has_suppressed_fire()` (no held burning cells remain). Audited all `32` runs in `docs/team_planner_benchmark_results.json`: **`bad_time_limit_with_containment = 0`**. Verified in `frontend/src/services/api.ts:47` (`m.status === 'contained' ? 'contained' : 'uncontained'`).
6. **A* pathfinding correctness (`agents/planner.py:58-85, 123-151`):** `astar` uses Manhattan heuristic on 4-neighbour orthogonal grid (admissible & consistent). `safe_astar` adds `0.35 * hazard_cache(q)` with `hazard >= 0`, so step cost `>= 1.0` and Manhattan heuristic remains admissible! Both exclude `BURNING` and `NON_BURNABLE`.
7. **`astar-adaptive-v4` optimisation (`agents/planner.py:177-525`):** Verified `cell_hazard_score()` wind sign (`line 115`): vector from burning cell to agent is `(-dr, -dc)`; live check at `wind_from=270°` confirms `downwind_east=0.7625 > upwind_west=0.5000` (`True`). Burnout exclusion (`fuel <= 0.2`) and low-spread mop-up (`expected_ign < 0.35` & `vuln_at_risk < 0.05`) match engine semantics; dying fires still receive `1.25×` adjacent wetline priority because `spread.py:178-182` draws ignitions before burning out the source. Dead fallback `getattr(state, "vulnerability_map", None)` (`line 382`) references a field absent from `SimulationState` (`shared/contracts.py:129-139`).
8. **Preventive wetline behaviour (`agents/planner.py:222-238, 283-284`):** Only eligible `UNBURNED` cells with `p_ign >= 0.12` (or `u_vuln > 0 and p_ign > 0.02`) qualify; skipped if all threatening burning sources are suppressed in the same tick (`held_immediately`). Verified `wet=0` on `settlement s=7`, `1` on `s=8`, `1` on `s=9`, `3` on `s=10`.
9. **Multi-agent coordination (`agents/planner.py:256-289, 292-320`):** Global greedy assignment by `-val * stickiness / eff_cost` across `(agent, target)` pairs (top-16 + previous target per agent), preventing duplicate target claiming. `_reignition_targets` skips held fires when any capable/cooling unit is already within Manhattan distance `1`.
10. **Resource and depot constraints (`agents/planner.py:323-355`, `engine/interventions.py:116-129`):** `_reserve_depots` orders low-resource agents by shortest distance and reserves up to `resource_capacity - resource_remaining` before arrival; `engine/interventions.py` enforces finite `remaining_stock` and `REFILL_PER_STEP = 2.0`.
11. **Hazard scoring (`agents/planner.py:93-120`, `engine/vulnerability.py:103-108`):** Strictly heuristic heat/downwind/encirclement proxy summed across agents for steps `1..T` (symmetric across paired runs; `step=0` omitted in both `api/main.py:239` and `engine/benchmark.py:68`).
12. **Vulnerability metrics (`engine/vulnerability.py:21-152`):** Clean optional schema (`synthetic | historical | organiser`), circular rasterisation (`falloff = max(0.35, ...)`), unique asset ID validation, explicit disclaimer in `SafetyMetrics.note` — zero casualty or lives-saved claims.
13. **Predictive model validity:** See Section 5 below.
14. **Data preprocessing correctness (`engine/raw_preprocessing.py`):** **Reproduced bug `H-1`** (`missing_policy="reject"` bypassed for out-of-range cell values). Also see `M-6` (`burnable_mask=True` fallback, `duplicate_policy="mean"` boolean rule, CSV-only, report-only features).
15. **Fairness of baseline comparisons (`agents/planner.py:384-430`, `engine/benchmark.py:32-135`):** Fair and un-sabotaged. `BASELINE` obeys identical safety (`BURNING`/`NON_BURNABLE` blocked), cooldown, capacity, and finite-depot rules, uses exact orthogonal A*, reserves burning targets against duplication, and routes to stocked depots when low. It differs only by lacking preventive wetlines, burnout skipping, safety routing, en-route depot reservation, and global value scoring.
16. **Benchmark reproducibility (`scripts/benchmark_demo.py`, `docs/team_planner_benchmark_results.json`):** Independently reproduced `synthetic_settlement` seeds `7–10` and audited `team_planner_benchmark_results.json` (`16` pairs, `planner_configs={'astar-adaptive-v4'}`, `dataset_digest` present on all pairs). `32`-pair held-out/unseen claims in `HACKATHON_READINESS.md` lack persisted JSON files (`H-4`).
17. **API correctness (`api/main.py`, `api/schemas.py`, `api/integration.py`):** Stale-step `409`, terminal-step `409`, reset invalidation, strict Pydantic `extra="forbid"`, `160` compare / `80` forecast run-step caps, cached `risk_for_run` reuse, and `/api/simulations/{id}/risk-comparison` error handling are clean. Defects: unbounded `runs` memory (`H-2`), `synthetic_settlement` defined in route handler (`M-1`), hardcoded `/api/ai-metadata` (`M-5`), and `dataset_digest` missing weather schedule (`M-2`).
18. **Frontend and backend consistency (`frontend/src/services/api.ts`, `frontend/vite.config.ts`):** Proxy aligned to `127.0.0.1:8001`. `convert()` reads live backend fields, avoids hardcoded metrics, and preserves `time_limit` ≠ `contained`. Defects: `compareStrategies()` loops client-side create/step instead of `POST /api/compare` (`H-2`); `checkBackendHealth()` creates a scenario snapshot (`H-2`); `eta_minutes` ignores cooldowns (`L-2`); `DataAIPanel.tsx` mixes LR importances with RF JSON artifact card (`L-6`). Prior host-verified browser screenshots (`final_step_56/92/98/114.png`) show real backend state on `index-DHnWRvQE.js`; no fresh browser run was executed in this read-only review pass.
19. **Offline operation (`START_DEMO.cmd`, `wheelhouse/`, `frontend/dist/`):** Verified `wheelhouse/` contains `33` `.whl` files matching `requirements.txt` (`33` pinned lines). `frontend/dist/assets/index-DHnWRvQE.js` regex scan returned only 5 static doc/error URLs (`react.dev/errors/`, `docs.pmnd.rs`, `github.com/react-spring`). No external asset URLs exist in `frontend/src/components/simulation/three/*.tsx`.

**Hardcode / Security Static Audit:** No hardcoded winning outcomes for pitch scenarios were found anywhere in `engine/`, `agents/`, `api/`, or `frontend/src/services/api.ts`. Only notable deserialisation surface is unused `joblib.load(path)` in `integrations/team_risk.py:71` (`L-1`). CORS origins in `api/main.py:75` allow localhost/127.0.0.1 port `5173` only.

---

## 4. Independent Reproduction Results

### 4.1 Full Test Suite (`pytest tests -q -p no:cacheprovider`)
- **Result:** **`128 passed, 1 warning in 62.51s`** (non-fatal `StarletteDeprecationWarning` on `httpx` in `starlette.testclient`). Exit code `0`.

### 4.2 Live `synthetic_settlement` Seeds `7–10` Reproduction (`engine.benchmark.compare`)
Exact preset params verified against live `GET http://127.0.0.1:8001/api/playground/presets/synthetic_settlement`:
- Agents: `[(1, [31, 32], 4.0), (2, [34, 35], 4.0), (3, [32, 34], 4.0)]`
- Depot: `(30, 32)`, stock `8.0`
- Initial weather: `31°C`, `32%` RH, `4 m/s`, `270°`
- Step-5 weather shift: `35°C`, `20%` RH, `7.5 m/s`, `90°`
- Vulnerability overlay: `3` synthetic assets (`Hillside Village`, `Evac Road`, `Ranger Clinic`)

| Seed | Strategy | Burned (ha) | Status (`cont_min`) | Water | Travel (m) | Vuln (ha) | Assets | Exp | Sim Haz | Wetlines |
|---:|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| **7** | Baseline | `84` | `time_limit` (`None`) | `16` | `1500` | `7` | `1/3` | `3.471` | `14.877` | — |
| **7** | **`v4`** | **`51`** | `time_limit` (`None`) | **`14`** | `2000` | **`3`** | **`2/3`** | **`1.235`** | **`8.603`** | **`0`** |
| **8** | Baseline | `99` | `time_limit` (`None`) | `14` | `1800` | `6` | `1/3` | `2.270` | `15.727` | — |
| **8** | **`v4`** | **`93`** | `time_limit` (`None`) | `14` | `2000` | `6` | `1/3` | `2.270` | `17.535` | `1` |
| **9** | Baseline | `150` | `time_limit` (`None`) | `17` | `1200` | `10` | `1/3` | `5.331` | `47.326` | — |
| **9** | **`v4`** | **`123`** | `time_limit` (`None`) | **`16`** | `1800` | **`5`** | **`2/3`** | **`1.820`** | `50.534` | `1` |
| **10** | Baseline | `114` | `time_limit` (`None`) | `15` | `1600` | `16` | `1/3` | `9.222` | `12.710` | — |
| **10** | **`v4`** | **`74`** | `time_limit` (`None`) | `17` | **`1500`** | **`4`** | **`2/3`** | **`1.527`** | **`11.726`** | `3` |
| **Sum** | Baseline | `447` | `0/4` | `62` | `6100` | `39` | `4/12` | `20.294` | `90.640` | — |
| **Sum** | **`v4`** | **`341` (`+23.71%`)** | `0/4` | **`61` (`+1.61%`)** | `7300` (`-19.67%`) | **`18`** | **`7/12`** | **`6.852`** | **`88.398` (`+2.47%`)** | `5` |

Seed `7` matches every published figure in `HACKATHON_READINESS.md:66` exactly. Note honest per-seed regressions: travel regressed on seeds `7–9`, simulated hazard regressed on seeds `8` (`15.727→17.535`) and `9` (`47.326→50.534`), and suppressant regressed on seed `10` (`15→17`). Crucially, **seed `7` applied `0` preventive wetlines**.

### 4.3 Persisted 16-Pair Benchmark Audit (`docs/team_planner_benchmark_results.json`)
- `pairs = 16`, `planner_configs = {'astar-adaptive-v4'}`, `dataset_digest` present on all `16` pairs, `bad_time_limit_with_containment = 0`.
- Baseline: `1049 ha`, `3/16` contained, `231.0` suppressant, `25900.0 m` travel, `304.619` sim hazard.
- `v4`: `839 ha` (`+20.02%`, **`11W / 3L / 2T`**), `4/16` contained, `188.0` suppressant (`+18.61%`), `20500.0 m` travel (`+20.85%`), `243.289` sim hazard (`+20.13%`).
- Verified losses: `demo-flat s=8` (`49→50 ha`), `demo-ridge s=8` (`49→50 ha`), `demo-wet s=10` (`3→7 ha`).

### 4.4 Live API & Bug Probes
- `GET http://127.0.0.1:8001/api/ai-metadata` → `{'prediction_mode': 'heuristic', 'predictor_config': 'engine heuristic (untrained fallback)', 'planner_config': 'astar-adaptive-v4', 'dataset_type': 'synthetic', 'organiser_dataset_available': False}`.
- `preprocess_raw` probe with `slope_deg=150` and `missing_policy="reject"` → **`RAW_PREP_REJECT_BUG_REPRODUCED=True invalid=1 missing={} corrected=1`**.

---

## 5. Predictive Intelligence Evaluation

### Strictly Distinguishing Prediction Categories
| Category | Active Status | Evidence / Data | Validity |
|---|---|---|---|
| **Organiser dataset integration** | **NOT AVAILABLE** | Zero official files exist. | **Blocked** — cannot claim complete. |
| **Real-world predictive validation** | **NOT AVAILABLE** | External historical sets (`1 km / 24 h`, UCI daily, `OT-WildfireState 23.4 m / 60 min`) are incompatible and quarantined. | **None** for `100 m / 10 min` active ignition. |
| **Synthetic ML validation** | **Complete (Synthetic Only)** | Disjoint run seeds (`100–123` train `7083/1366`, `200–207` val `2604/486`, `300–311` test `3750/718`), `20` features, zero leakage (engine probability never a feature). | Surrogate benchmark only; NOT real wildfire accuracy. |
| **Physics-based engine heuristic** | **Default Runtime** | `engine.ignition_probabilities()` via `engine/risk.py` (`source="heuristic"`). | Exact next-tick conditional law of the current synthetic simulator. |

### Verified Report Arithmetic (`models/synthetic_model_report.json`)
All confusion-matrix totals, positives, and calibration-bin counts across `validation` and `test` sum cleanly to `split_sizes` (`ML_REPORT_ARITHMETIC_OK=True`):

| Model | Val PR-AUC | Test PR-AUC | Test ROC-AUC | Test F1 | Test Brier | Test LogLoss | Reported `lat_ms` *(note!)* |
|---|---:|---:|---:|---:|---:|---:|---:|
| `logistic_regression` *(selected)* | `0.3968` | `0.4344` | `0.7429` | `0.4486` | `0.13392` | `0.42852` | `0.0109` *(batch-amortized)* |
| `random_forest` *(exported JSON)* | `0.3680` | `0.4301` | `0.7456` | `0.4496` | `0.13323` | `0.42529` | `0.2513` *(batch-amortized; JSON `18.444 ms`)* |
| `gradient_boosting` | `0.3809` | `0.4105` | `0.7383` | `0.4508` | `0.13539` | `0.43061` | `0.0326` *(batch-amortized)* |
| `engine_heuristic` *(oracle ref)* | **`0.4115`** | **`0.4545`** | **`0.7534`** | **`0.4530`** | **`0.13086`** | **`0.41941`** | exact CA step |

**Is retaining the physics-based heuristic as default justified?** **YES — strongly justified.** Because the cellular automaton itself generates the synthetic labels, the exact engine heuristic dominates every ML model on every ranking and calibration metric (and uses less suppressant/travel when plugged into `astar-adaptive-v4` per `HACKATHON_READINESS.md:64`, not independently re-run here). Shipping a synthetic surrogate by default would degrade accuracy and waste resources while providing zero real-world benefit.

**Key ML Audit Weaknesses:**
- `logistic_regression` top features are `slope_deg (0.1066)` and `elevation_m (0.1019)` (ahead of `wind_exposure 0.0944`, `fire_int_n 0.0823`, `fire_int_w 0.0821`), reflecting terrain confounding between alternating `synthetic_flat` (`seed%2==0`) and `synthetic_ridge` (`seed%2==1`) runs (`scripts/train_synthetic_model.py:54-63`). By contrast, `random_forest` and `gradient_boosting` rank `wind_exposure` / `burning_fraction_3x3` top.
- `logistic_regression` test calibration is materially overconfident in the upper bins: `0.6–0.8` (`mean_pred=0.6812` vs `empirical=0.5739`, `n=115`) and `0.8–1.0` (`mean_pred=0.8669` vs `empirical=0.6441`, `n=59`).

---

## 6. Classified Findings

### CRITICAL

- **`C-1` — Mandatory organiser datasets and real-world `100 m / 10 min` validation missing**
  - **File / Function:** `api/main.py:301-319` (`ai_metadata`), workspace `data/organiser/` (absent).
  - **Evidence:** `Test-Path data/organiser` is `False`; `C:\Users\DELL\Downloads` contains only `PS1_THE_FIRELINE.pdf`; `api/main.py:315-316` hardcodes `dataset_type="synthetic"` and `organiser_dataset_available=False`.
  - **Problem:** Mandatory PS requirement ("mandatory utilisation of core simulation datasets") and real-world predictive validation cannot be met without official files.
  - **Impact:** Blocks full official PS submission readiness.
  - **Recommended Correction:** Upon dataset release, follow `DATASET_INTEGRATION_GUIDE.md`, adapt schema readers into `engine/raw_preprocessing.py`, retrain/validate on real `100 m / 10 min` labels with temporal/event splits, and dynamically drive `/api/ai-metadata` from actual runtime state.
  - **Verification Test:** End-to-end preprocessing report + held-out real-data evaluation test + `GET /api/ai-metadata` asserting `organiser_dataset_available=True`.

### HIGH

- **`H-1` — `preprocess_raw` silently imputes out-of-range cell values under `missing_policy="reject"`**
  - **File / Function:** `engine/raw_preprocessing.py:206-212, 251, 270-272` (`preprocess_raw`).
  - **Evidence:** Reproduced directly: `slope_deg=150` with `missing_policy="reject"` returned `invalid_records=1, missing_values={}, corrected_values=1` without raising `ValueError`.
  - **Problem:** Out-of-range cell values set `val = None` and increment `invalid_records` without recording in `missing_counts`. Line `251` checks `if missing_counts and opts.missing_policy == "reject"`, skipping the guard and falling through to median imputation at line `271`.
  - **Impact:** Strict ingestion runs expecting hard failure on corrupted organiser rasters will silently substitute median terrain/fuel values.
  - **Recommended Correction:** Track `invalid_cell_values` or check `if (missing_counts or invalid_records) and opts.missing_policy == "reject"` (or explicitly reject out-of-range values before imputation when strict mode is enabled).
  - **Verification Test:** Unit test in `tests/test_raw_preprocessing.py` passing `slope_deg=150` / `fuel_moisture=1.5` with `missing_policy="reject"` and asserting `pytest.raises(ValueError)`.

- **`H-2` — Unbounded in-memory `runs` leak and client-side comparison bypassing `/api/compare`**
  - **File / Function:** `api/main.py:79, 187` (`create_app.runs`), `frontend/src/services/api.ts:120, 135-140` (`checkBackendHealth`, `compareStrategies`).
  - **Evidence:** `runs` dict only inserts/replaces on reset (`del` only inside `reset_simulation`); no eviction, TTL, or `DELETE`. `compareStrategies()` executes 2× `POST /api/simulations` + 40× `POST /api/simulations/{id}/step` instead of `POST /api/compare`, and `checkBackendHealth()` calls `/playground/presets/synthetic_flat`.
  - **Problem:** Every comparison leaks two full `Run` objects indefinitely in RAM and skips server-side `dataset_digest` parity verification (`engine/benchmark.py:104-107`). Health checks allocate full scenario snapshots.
  - **Impact:** Long demo sessions accumulate memory and latency; client-side pairing loses server-enforced parity guarantees.
  - **Recommended Correction:** Add `GET /health` and bounded LRU/TTL eviction + `DELETE /api/simulations/{id}` on `runs`; route non-animated comparisons (or timeline replay endpoint) through server-enforced parity checks.
  - **Verification Test:** API test creating `N > max_runs` simulations confirming bounded dict size, `GET /health` returning `200`, and test verifying `compareStrategies` asserts matching `dataset_digest`.

- **`H-3` — Selected ML model (`logistic_regression`) differs from exported JSON artifact (`random_forest`), plus terrain confounding and non-comparable latency**
  - **File / Function:** `scripts/train_synthetic_model.py:54-63, 155-157, 176-202` (`collect`, `main`), `api/model_demo.py:6`, `models/synthetic_model_report.json:95-103, 198-210`.
  - **Evidence:** Report selects `logistic_regression` (`val PR-AUC 0.3968`, `test 0.4344`) while exporting `random_forest` (`val 0.3680`, `test 0.4301`) to `models/synthetic_forest.json`. `LR` test tail calibration (`0.8–1.0`): `0.8669` vs `0.6441` (`n=59`). `LR` top features: `slope_deg 0.1066`, `elevation_m 0.1019` (alternating `flat`/`ridge` with uniform `fuel_moisture`). `model_comparison` latency divides batch runtime by `len(x_te)/32` instead of timing per-grid calls like `portable_latency_ms` (`18.444 ms`).
  - **Problem:** Misalignment between selected winner and deployed artifact; confounded synthetic covariates; apples-to-oranges inference timing.
  - **Impact:** Judges inspecting the `Data & AI` tab see LR metrics and LR bar charts next to a Random Forest offline artifact, inviting technical scrutiny.
  - **Recommended Correction:** Export the selected `logistic_regression` parameters cleanly as JSON (`scaler mean/scale + coef/intercept`, ~20 floats) **or** explicitly document/label RF as the exported artifact and display RF importances alongside it. Measure single-grid inference identically across all models, and randomise terrain/moisture spatially in future synthetic regeneration.
  - **Verification Test:** `tests/test_synthetic_model.py` asserting exported artifact `model_type == report["selected_ml_model"]` (or explicit override label) and matching parity with sklearn `predict_proba` to `1e-6`.

- **`H-4` — Documentation contradictions and unpersisted 32-pair benchmark evidence**
  - **File / Function:** `HACKATHON_READINESS.md:3, 37-48, 74-75`, `PROJECT_CONTEXT.md:1-294`, `ARCHITECTURE.md:58`, `docs/`.
  - **Evidence:** `docs/` contains only `demo_benchmark_results.json`, `team_planner_benchmark_results.json`, `ot_hourly_results.json`, and `preprocessing_report_synthetic.json` — **no JSON files exist for the 32-pair held-out, 32-pair unseen, or 4-pair unseen settlement tables**. `HACKATHON_READINESS.md:3` names branch `integration/team-components` (actual: `integration/3d-frontend`); line `74` says wheelhouse unverified (contradicting lines `22, 63`); line `75` says `3` upstream repos lack licences (`THIRD_PARTY.md` lists `4`). `PROJECT_CONTEXT.md:1-294` retains superseded body text (`Not a Git repository`, `astar-greedy-v1`, `105 passed`, `port 8000`, `ML MISSING`, `-0.191%`). `ARCHITECTURE.md:58` typo: `"downwind-plank"`.
  - **Problem:** A judge reading top-to-bottom encounters conflicting facts and figures that cannot be reproduced from persisted artifacts.
  - **Impact:** Erodes engineering credibility and auditability.
  - **Recommended Correction:** Persist JSON outputs for the 32-pair suites (or mark them ephemeral until saved); rewrite `PROJECT_CONTEXT.md` top section to match current state; fix `HACKATHON_READINESS.md` branch/wheelhouse/licence count and `ARCHITECTURE.md:58` (`downwind-flank`).
  - **Verification Test:** Automated link/consistency check confirming every cited benchmark table maps to a persisted JSON file and matches its totals.

### MEDIUM

- **`M-1` — `synthetic_settlement` preset config hardcoded in HTTP handler** (`api/main.py:164-179` vs `engine/scenarios.py:32-64`): Calling `create_scenario("synthetic_settlement", ...)` directly omits the 3 agents, stock-`8` depot, step-`5` wind reversal, and vulnerability overlay. Move preset definition into `engine/scenarios.py` so CLI, API, and benchmarks share one source of truth. Verify via unit test asserting identical snapshot from `create_scenario` and `/api/playground/presets/synthetic_settlement`.
- **`M-2` — `dataset_digest` excludes `weather_changes` and `vulnerability_layer`** (`engine/scenario_loader.py:31-43`, `engine/raw_preprocessing.py:465-467`): Hash covers `ProcessedDataset` (`w0` only). Changing a wind shift or asset layer leaves `dataset_digest` unchanged. Include canonical `weather_changes` (and optional `vulnerability_layer`) in a separate `scenario_digest` field on `PairedResult`. Verify with test mutating step-5 wind and asserting digest changes.
- **`M-3` — Missing top-level software licences on 4 upstream contributor repos** (`THIRD_PARTY.md`): `akshyece2025/Ooty-Hacks`, `yuvasri0912/ooty-hacks`, `yuvasri0912/Ooty-hacks-3D`, and `vedavarshanr2025ece-blip/Ooty-Hacks`. Obtain explicit written permission / LICENSE files from each contributor before public redistribution or winning submission handover. Verify `THIRD_PARTY.md` updated with licence identifiers.
- **`M-4` — Stale Render deployment config and uncommitted workspace** (`render.yaml:6-8`, `git status`): `render.yaml` has no frontend build command (`cd frontend && npm ci && npm run build`), probes legacy `/playground` instead of `/` or `/health`, and local changes remain uncommitted on `integration/3d-frontend` (`d876522` is still HEAD). Update `render.yaml` before deploying (do not publish without team approval). Verify clean build + healthcheck in staging.
- **`M-5` — Hardcoded `/api/ai-metadata` response** (`api/main.py:301-319`): Always returns `dataset_type="synthetic"`, `organiser_dataset_available=False`, and reads static `synthetic_model_report.json` + `preprocessing_report_synthetic.json` regardless of runtime dataset or active `api.model_demo` predictor. Derive dynamically from active predictor/dataset registry once organiser ingestion lands. Verify test loading an `organiser` metadata stub returns `organiser_dataset_available=True`.
- **`M-6` — Edge-case silent defaults in `engine/raw_preprocessing.py`**: Missing/absent `burnable_mask` defaults to `True` (`lines 214-217, 255-266, 274-276`), risking fuel over water/rock; `duplicate_policy="mean"` picks `bvals[-1]` (`line 243`) for booleans; conflicting duplicate increments `corrected_values += 1` regardless of how many fields changed (`lines 234, 363`); CSV-only (no GeoTIFF/NetCDF). Require explicit `burnable_mask` policy or mark unknown cells non-burnable with warning; add GeoTIFF/NetCDF adapter once organiser format is known. Verify via targeted unit tests in `tests/test_raw_preprocessing.py`.
- **`M-7` — Flagship demo seed `7` uses `0` preventive wetlines & has honest regressions**: Independently reproduced `SETTLEMENT s=7` (`84→51 ha`, `vuln 7→3`, `assets 1→2/3`) records `preventive_wetlines_applied = 0`, while seeds `8, 9, 10` record `1, 1, 3`. Hazard exposure regresses on seeds `8` (`15.727→17.535`) and `9` (`47.326→50.534`), and suppressant regresses on seed `10` (`15→17`). Update `DEMO_GUIDE.md` so presenters do not claim seed `7` specifically shows preventive wetlines (show seed `10` alongside seed `7`, and mention seed `7` travel `-33.3%` openly). Verify by running `scripts/benchmark_demo.py` or `compare()` probe.
- **`M-8` — Physics & suppression simplifications** (`engine/spread.py:13-17, 157`, `engine/interventions.py:15, 108-115`): Uncalibrated coefficients, `2`-tick hold without fuel reduction, no spotting/coupled atmosphere, `slope_deg` only clips elevation grade, `remaining_fuel = vegetation_density`. Clearly disclose during judging; do not retune without real organiser data. Verify existing physics invariants stay covered in `tests/test_engine.py`.

### LOW

- **`L-1` — Unused `joblib.load(path)` in `integrations/team_risk.py:3, 71`**: Not called by `/susceptibility` or live routes, but constitutes a pickle deserialisation surface if ever invoked on untrusted files. Remove or gate behind explicit trusted-local flag. Verify with `tests/test_demo.py`.
- **`L-2` — Naive `eta_minutes` calculation** (`frontend/src/services/api.ts:61`): `remainingSteps * 10` ignores `cooldown_steps_remaining`, refill pauses, and suppression ticks. Account for cooldown or label as `"Est. travel ETA"`. Verify via unit check on cooling agent.
- **`L-3` — Large frontend JS chunk (`1.68 MB`)** (`frontend/dist/assets/index-DHnWRvQE.js`): Unsplit Three.js/R3F bundle (Vite chunk warning). Note: the 5 `https://` matches in the bundle are strictly static error/doc message strings inside React/R3F/react-use-measure, not runtime network requests. Optional lazy-load split for `ForestScene` if load time matters. Verify `npm run build --prefix frontend` exits `0`.
- **`L-4` — Platform-specific `wheelhouse/` & heavy `requirements.txt`**: `33` Windows cp312 binary wheels are git-ignored and must be copied manually onto offline hardware; `pandas`/`joblib` are pinned in `requirements.txt` though unused by live serving. Document target OS/ABI requirements cleanly in `README.md`.
- **`L-5` — Minor test warning & untracked `.pdf-review/`**: `StarletteDeprecationWarning` on `httpx` in `pytest` (`128 passed, 1 warning`); temporary `.pdf-review/` directory sits untracked in repo root. Clean up `.pdf-review/` before final commit/submission.
- **`L-6` — `DataAIPanel.tsx:91-92` chart/artifact mismatch**: Displays `feature_importance[selected_ml_model]` (`logistic_regression`) alongside the `portable_offline_artifact` card describing `random_forest` (`models/synthetic_forest.json`). Add explicit selector tabs or align model label directly above the importance chart.

---

## 7. Top 5 Improvements Before Judging (No Unnecessary New Features)

1. **Fix `engine/raw_preprocessing.py` `missing_policy="reject"` bug (`H-1`) and silent `burnable_mask=True` default (`M-6`)**, backed by unit tests in `tests/test_raw_preprocessing.py`.
2. **Resolve ML artifact / dashboard consistency (`H-3`, `L-6`):** Either export `logistic_regression` weights as JSON or explicitly display `random_forest` importances beside the `models/synthetic_forest.json` card, and fix the batch-amortized latency comparison.
3. **Clean up docs & persist benchmark evidence (`H-4`, `M-7`):** Persist JSON artifacts for the 32-pair suites (or mark them unpersisted), align `HACKATHON_READINESS.md` branch/wheelhouse/licence counts, refresh `PROJECT_CONTEXT.md` top body, fix `ARCHITECTURE.md:58` typo, and clarify in `DEMO_GUIDE.md` that `settlement s=7` uses `0` wetlines (pair with `s=10` if showing wetlines).
4. **Harden backend/frontend wiring (`H-2`, `M-1`, `M-2`):** Move `synthetic_settlement` preset config into `engine/scenarios.py`, add `/health` + bounded `runs` eviction/`DELETE`, and include `weather_changes` in a scenario digest checked by comparison.
5. **Close submission blockers (`C-1`, `M-3`, `M-4`, `L-5`):** Keep `DATASET_INTEGRATION_GUIDE.md` staged for immediate organiser dataset arrival, confirm written licences for the 4 contributor repos, remove untracked `.pdf-review/`, and commit/prepare `render.yaml` before any approved publish.

---

## 8. Items Not Independently Verified in This Read-Only Pass

- **32-pair held-out, 32-pair unseen, and 4-pair unseen settlement metrics** quoted in `HACKATHON_READINESS.md:37-46` — no persisted JSON files exist in `docs/` to verify them against.
- **Offline RF vs Heuristic 8-pair planner comparison** quoted in `HACKATHON_READINESS.md:64` (`491→377 ha` vs `491→386 ha`) — not re-executed during this review pass.
- **True disconnected / air-gapped hardware transfer & clean install** — `wheelhouse/` count (`33` wheels) was verified locally, and clean temp-venv install was reported earlier, but physically disconnected machine execution was not tested here.
- **Live Render public deployment URL** — not probed over the network in this offline/read-only review.
- **Fresh interactive browser click-through** — not re-launched in this pass; earlier host-verified browser evidence (`final_step_56.png`, `final_step_92.png`, `final_step_98.png`, `final_step_114.png`) was already recorded on `index-DHnWRvQE.js`.
- **Organiser dataset schema and real-world wildfire accuracy** — impossible to verify until official files are released.
- **External `docs/ot_hourly_results.json` re-execution** — external Kaggle NPZ files are not stored in the repository.
