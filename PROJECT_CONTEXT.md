# PROJECT_CONTEXT.md — THE FIRELINE (OOTY HACKS 2026)

> Handover snapshot verified from source inspection and runtime checks. No application code was modified during this assessment.

---

## 1. Project Objective
Build **MISSION 01 — THE FIRELINE**, an offline-capable autonomous wildfire simulation and decision-support platform integrating:
1. Multi-source environmental & historical wildfire data preprocessing.
2. Predictive AI (ignition probability, propagation patterns, vulnerable risk zones).
3. Physics-based wildfire simulation (`64 × 64` grid, `100 m/cell`, `10 min/step`).
4. Autonomous multi-agent firefighting coordination & resource optimisation under operational constraints, plus interactive visualisation and quantitative baseline-vs-optimised comparison.

---

## 2. Architecture and Technology Stack
- **Backend / Engine:** Python `3.12.13` (`%LOCALAPPDATA%\Temp\fireline-test-venv`), FastAPI `0.168.3`, Pydantic `2.14.4`, NumPy `2.5.5`, Uvicorn `0.58.0`, Pytest `9.2.0`, HTTPX `0.29.0`. (`scikit-learn==1.10.0`, `pandas==3.1.2`, `scipy==1.18.1`, `joblib==1.6.0` are in `requirements.txt` and installed in venv, but currently unimported anywhere in the repo.)
- **Frontend Dashboard:** React `19.2.0`, TypeScript `5.9.3`, Vite `7.2.2`. Pre-built static bundle committed/present in `frontend/dist/` (`base: '/dashboard/'`), served at `/` by FastAPI (no Node required at runtime; zero external CDN/URL references).
- **Legacy Surface:** Single-file static HTML/JS engineering surface at `api/playground.html`, served at `/playground`.
- **State & Persistence:** Single-process in-memory run registry (`runs: dict[str, Run]`) protected by `threading.Lock` + per-run `RLock`. Server restart loses active runs. No database.
- **VCS:** Not a Git repository (`.git` absent).

### Execution Flow
1. **Scenario Creation (`POST /api/simulations`):** Validates `CreateSimulationRequest` (either preset `synthetic_flat`/`synthetic_ridge` or caller-supplied `ProcessedDataset`), builds `SpreadEngine` at `step=0` via `engine.scenario_loader.build_scenario`, creates per-run planner & predictor callables via factory functions, caches initial `predict_risk` result, returns `SimulationResponse`.
2. **Prediction (`engine/risk.py`):** Evaluates `predictor(env, state)` on deep-copied snapshots if configured; validates `(64, 64)` floats in `[0, 1]` with `0` on ineligible cells. Falls back to `engine.ignition_probabilities()` tagged `source="heuristic"`.
3. **Autonomous/Manual Step (`POST /api/simulations/{id}/step`):** Checks `expected_step` and `RunStatus.RUNNING`. If `actions is None`, calls `advance_with_planner` -> invokes `planner(snapshot, risk_map, agents, strategy)` -> validates Pydantic `AgentAction` list -> passes actions to `SpreadEngine.step(actions)`.
4. **Engine Tick (`SpreadEngine.step`):**
   - `Interventions.apply(...)` validates & applies actions in ascending `agent_id` order before fire spread; decrements previous cooldowns at end of apply.
   - Draws full `(64, 64)` uniform RNG grid (`np.random.default_rng(seed)`) so paired runs share cell/step draws regardless of footprint divergence.
   - Computes adjacent 8-neighbour ignition probabilities, updates fuel (`-0.2/step` on burning cells), transitions exhausted cells to `BURNED`, ignites new cells (`intensity=0.5`), updates intensities (`0.25 + 0.75 * fuel`), increments step (`+10 min`).
   - Calls `Interventions.release_expired(...)` (restores expired `CONTAINED` cells to `BURNING` if `held_fire_intensity > 0`, else `UNBURNED`).
   - Marks `CONTAINED` only when zero `BURNING` cells AND zero held fires remain; otherwise applies scheduled weather for next tick.
5. **Comparison (`POST /api/compare`) & Forecast (`POST /api/forecast`):**
   - `compare`: runs fresh paired engines per `(scenario, seed)` under `Strategy.BASELINE` and `Strategy.OPTIMISED` with identical initial state, seed draws, weather schedule, and `Strategy.BASELINE`-configured predictor; computes signed `%` improvements. Fails with 422/503 on invalid actions or planner failure.
   - `forecast`: runs Monte Carlo no-action ensembles across distinct seeds (`reach_probability` and plug-in `standard_error`).

---

## 3. Repository Structure
```text
Jeyasuriya/
├── shared/
│   ├── contracts.py           # Canonical grid constants, enums, Pydantic schemas, Protocols
│   └── example_state.py       # Synthetic step-0 fixture (mock_state)
├── engine/
│   ├── spread.py              # SpreadEngine (64x64 synchronous stochastic CA)
│   ├── interventions.py       # Interventions (agent move/suppress/refill/wait, depots, timers)
│   ├── risk.py                # RiskResult, predict_risk wrapper + heuristic fallback
│   ├── datasets.py            # ProcessedDataset contract, validation, synthetic fixture
│   ├── scenarios.py           # synthetic_flat & synthetic_ridge presets
│   ├── scenario_loader.py     # Resolves preset vs ProcessedDataset + SHA-256 digest
│   ├── planning.py            # advance_with_planner boundary wrapper
│   ├── forecast.py            # No-action multi-seed ensemble reach & standard error
│   ├── benchmark.py           # Paired Baseline vs Optimised runner + signed % metrics
│   └── benchmark_example.py   # No-action benchmark sanity script
├── agents/
│   └── planner.py             # Deterministic A* nearest-fire (baseline) & greedy (optimised)
├── api/
│   ├── main.py                # create_app() factory, REST routes, static dashboard mount (no planner)
│   ├── schemas.py             # API request/response schemas & workload caps (80 / 160 run-steps)
│   ├── integration.py         # create_team_app(planner_builder, predictor_builder, ...)
│   ├── demo.py                # Entrypoint app = create_team_app(build_planner, planner_config_id)
│   ├── mock_planners.py       # Opt-in synthetic-mock-v1 test fixture
│   └── playground.html        # Standalone HTML/JS engineering UI (/playground)
├── frontend/
│   ├── src/main.tsx           # React dashboard UI (single file, 49 lines)
│   ├── src/style.css          # Dark theme responsive grid CSS
│   ├── dist/                  # Built Vite production bundle (served at / and /dashboard/)
│   ├── package.json           # React 19 + TS 5.9 + Vite 7
│   ├── tsconfig.json          # Strict TS config
│   └── vite.config.ts         # base: '/dashboard/', proxy '/api' -> 127.0.0.1:8000
├── scripts/
│   └── benchmark_demo.py      # Runs 16 paired runs (4 scenarios x 4 seeds) -> docs JSON
├── tests/
│   ├── test_engine.py         # 21 tests: spread physics, weather, interventions, timers
│   ├── test_integration.py    # 76 tests: contracts, risk fallback, API, forecast, datasets, playground
│   └── test_demo.py           # 8 tests: A*, planner reservations, dashboard bundle, demo API
├── docs/                      # ARCHITECTURE, API, DATA_INTEGRATION, STATUS, TRACEABILITY, etc.
│   └── demo_benchmark_results.json  # Measured output from scripts/benchmark_demo.py (1.98 MB)
├── requirements.txt           # Pinned Python 3.12.13 dependencies
├── render.yaml                # Render config (api.demo:app, healthCheck /playground)
└── START_DEMO.cmd             # Windows launcher for api.demo:app on 127.0.0.1:8001
```

---

## 4. Module Responsibilities
| Module | Owner Scope | Current Responsibility |
|---|---|---|
| `shared/` | Shared Contracts | Immutable constants (`64`, `100m`, `10m`), `CellState`, `ActionType`, `Strategy`, `RunStatus`, `SimulationState`, `RiskPredictor` & `ActionPlanner` protocols. |
| `engine/` | Simulation & Evaluation | Physics CA spread, action rules & containment timers, dataset schema adapter, ensemble forecast, paired benchmark, risk adapter/fallback. |
| `agents/` | Coordination & Optimisation | `build_planner(seed, strategy)` providing `BASELINE` and `OPTIMISED` action policies using `astar`. |
| `api/` | Backend Serving | FastAPI lifecycle, locking, stale-step/reset protection, JSON validation, serving React bundle & `/playground`. |
| `frontend/` | Interactive Visualisation | React canvas & control dashboard consuming `/api/*`. |
| `scripts/` | Offline Experiments | Reproducible paired synthetic benchmark runner (`benchmark_demo.py`). |
| *ML / Data Pipeline* | **MISSING** | No module exists for raw dataset ingestion, cleaning, resampling, feature engineering, or model training/inference. |

---

## 5. Existing Algorithms
### 5.1 Fire Propagation (`engine/spread.py`)
For each `BURNING` cell $i$ and 8-connected `UNBURNED` neighbour $j$ at cell distance $m \in \{1, \sqrt{2}\}$:
- Downwind bearing: `(wind_direction_deg + 180) % 360`; wind vector projected onto $(i \to j)$.
- Directional grade: $g = \text{clip}\big((E_j - E_i) / (100m),\; -\tan(\text{slope}_j),\; \tan(\text{slope}_j)\big)$.
- Directional factor: $D = \exp(\text{clip}(0.12 \cdot w_{\text{proj}} + 2.0 \cdot g,\; -3,\; 3))$.
- Weather factor: $W = \exp(\text{clip}(0.025 \cdot (T - 25) - 0.012 \cdot (H - 40),\; -2,\; 2))$.
- Hazard: $h_{ij} = 0.9 \cdot \text{intensity}_i \cdot \text{fuel}_j \cdot \text{veg}_j \cdot (1 - \text{moisture}_j) \cdot W \cdot D / m$.
- Ignition probability: $P(\text{ignite}_j) = 1 - \exp(-\sum_i h_{ij})$.
- Burning fuel burns at `0.2/step`; intensity updates to `0.25 + 0.75 * fuel`; burnout at `fuel <= 1e-12 -> BURNED`. New ignitions start at `intensity = 0.5`.

### 5.2 Interventions & Constraints (`engine/interventions.py`)
- `MOVE`: 1 orthogonal cell (`+100 m` travel); blocked by `BURNING` or `NON_BURNABLE`.
- `SUPPRESS`: distance $\le 1$ (self or orthogonal); target must be `UNBURNED` or `BURNING` with `fuel > 0`; requires `resource_amount >= 1.0` and `<= resource_remaining`; imposes `1`-step cooldown; sets cell to `CONTAINED` for `SUPPRESSION_STEPS = 2` ticks. **Crucial rule:** does NOT reduce fuel or extinguish fire—burning cells store `held_fire_intensity` and resume `BURNING` when timer expires.
- `REFILL`: agent on depot with spare capacity and depot `remaining_stock > 0`; transfers up to `2.0` units/step; imposes `1`-step cooldown; agent contention resolved in ascending `agent_id` order.
- `WAIT`: same cell; allowed anytime (including unavailable/cooldown).
- Multiple actions for one `agent_id` in one tick reject all actions for that agent.

### 5.3 Risk Prediction (`engine/risk.py`)
- No trained predictor exists. Active behaviour uses fallback `engine.ignition_probabilities()` (`source="heuristic"`), returning exact next-tick CA ignition probabilities for unburned burnable fuel-bearing cells and `0` elsewhere.

### 5.4 Agent Planning (`agents/planner.py`, `PLANNER_ID = "astar-greedy-v1"`)
- Processes agents in ascending `agent_id` order with per-tick `reserved` burning-cell set.
- If `available == False` or `cooldown > 0` -> `wait`.
- If `resource_remaining < 1` -> A* (avoiding `BURNING` & `NON_BURNABLE`) to nearest stocked depot; emits `refill` (decrementing local `stocks` copy if `len(path) == 1`) or `move`.
- `Strategy.BASELINE`: A* to any cell adjacent to (or on) an unreserved `BURNING` cell; emits `suppress` if `len(path) == 1`, else `move`.
- `Strategy.OPTIMISED`: Scores each unreserved burning cell $t$ by $\text{utility}(t) = 0.1 + \sum_{(a,b) \in 3\times 3(t)} \text{risk}[a][b] \cdot \text{fuel}[a][b]$, pre-filters top 12 by $\text{utility}(t)/(1 + \max(0, d_{\text{manhattan}} - 1))$, runs A* on those 12, and picks $\max(\text{utility}(t)/\text{len(route)})$ (fallback to nearest A* if unreachable).

---

## 6. Data Sources and Provenance
- **Organiser / Historical Datasets:** **NONE present** in the repository. No raw CSV/GeoTIFF/NetCDF/JSON datasets or ML model binaries exist.
- **Current Data Used:**
  - `shared/example_state.py`: flat `1200 m` elevation, `0°` slope, `0.6` vegetation density, `0.25` moisture (overridden to `0.15` by React UI), all burnable, `28°C`, `40%` humidity, `4 m/s` wind from `270°`.
  - `engine/scenarios.py`: `synthetic_flat` and `synthetic_ridge` (eastward `0.1` slope grade + non-burnable barrier at col 28 except rows 30–33), 1 agent at `(31, 32)` with 4 capacity, 1 depot at `(31, 32)` with 3 stock.
  - `engine/datasets.py`: `ProcessedDataset` requires explicit `DatasetProvenance` (`category` in `{"synthetic", "historical", "organiser"}`) and strict `DatasetUnits`, computing a canonical JSON SHA-256 `dataset_digest` per run. Assumes initial `remaining_fuel = vegetation_density`.

---

## 7. Important Files and Interfaces
- **Core Schemas (`shared/contracts.py`):** `SimulationState`, `Environment`, `Weather`, `Agent`, `RefillDepot`, `ContainmentTimer`, `AgentAction`, `Metrics`, `RiskMetadata`, `RiskPredictor` protocol, `ActionPlanner` protocol.
- **API Schemas (`api/schemas.py`):** `ScenarioRequest`, `CreateSimulationRequest`, `StepRequest`, `WeatherUpdateRequest`, `SimulationResponse`, `CompareRequest` (cap: `2 * seeds * sum(durations) <= 160`), `CompareResponse`, `ForecastRequest` (cap: `seeds * duration <= 80`), `ForecastResponse`.
- **Endpoints (`api/main.py`):**
  - `GET /` (React dist if present else playground), `GET /playground`, `GET /api/playground/presets/{preset}`
  - `POST /api/simulations` (201), `GET /api/simulations/{id}`, `POST /api/simulations/{id}/step`, `POST /api/simulations/{id}/reset` (returns **new** `simulation_id`, invalidates old -> 404/409), `POST /api/simulations/{id}/weather`, `GET /api/simulations/{id}/metrics`
  - `POST /api/compare`, `POST /api/forecast`
- **Entrypoints:**
  - `api.demo:app` — Production/demo app wired with `agents.planner.build_planner` (`astar-greedy-v1`) and heuristic risk fallback.
  - `api.main:app` — Bare engine app (`planner_factory=None`, so autonomous step and `/api/compare` return HTTP 503).
  - `api.mock_planners:create_mock_app` — Opt-in test fixture (`synthetic-mock-v1`).

---

## 8. Current Implementation Status & Requirement Coverage

### Implementation Breakdown
- **Fully Implemented & Tested:** `shared/contracts.py`, `engine/spread.py` (prototype CA mechanics), `engine/interventions.py`, `engine/datasets.py` (adapter/validation), `engine/benchmark.py`, `engine/forecast.py`, `engine/planning.py`, `engine/risk.py` (validation + fallback), `api/main.py`, `api/demo.py`, `api/playground.html`.
- **Partially Implemented:** `agents/planner.py` (deterministic A* + greedy allocation, no joint coordination or preventive line building, loses to baseline on benchmark), `frontend/src/main.tsx` (interactive grid, replay, weather, manual intervention, basic compare table; missing custom dataset upload, multi-agent/depot setup, scheduled weather UI, `/api/forecast` UI, full compare metrics).
- **Mock / Synthetic Fixtures Only:** `shared/example_state.py`, `engine/scenarios.py`, `api/mock_planners.py`, `engine/benchmark_example.py`.
- **Missing:** Organiser/historical dataset files, data preprocessing & alignment pipeline, feature engineering, predictive AI training/validation pipeline, trained model artifact + predictor integration, clean offline Python `wheelhouse/`.

### Official Requirement Coverage Matrix
| Requirement | Classification | Evidence & Gaps |
|---|---|---|
| 64 × 64 simulation grid | **COMPLETE** | Enforced in `shared/contracts.py`, `engine/spread.py`, `tests/`. |
| 100 metres per cell | **COMPLETE** | `CELL_METRES = 100` used in slope grade and move distance (`100 m`). |
| 10-minute simulation intervals | **COMPLETE** | `STEP_MINUTES = 10` enforced in clock validator and step metrics. |
| Mandatory organiser-provided datasets | **MISSING** | Adapter `engine/datasets.py` exists, but zero organiser datasets and zero preprocessing scripts exist. |
| Physics-based wildfire simulation | **PARTIAL** | Synchronous stochastic CA incorporates elevation, slope, veg density, moisture, wind, temp, humidity; coefficients uncalibrated; no spotting; suppression only pauses fire. |
| Predictive AI | **MISSING** | Only `RiskPredictor` contract and heuristic CA probability fallback (`source="heuristic"`); no trained ML model or training pipeline. |
| Autonomous multi-agent coordination | **PARTIAL** | Engine enforces capacity/cooldown/depots; planner does greedy single-step target reservation and depot routing, no joint multi-unit planning, no en-route depot reservation, no firebreak planning. |
| Resource optimisation | **PARTIAL** | `OPTIMISED` (`astar-greedy-v1`) runs end-to-end, but lost to `BASELINE` in measured synthetic benchmark (`-0.191%` burned area). |
| Interactive visualisation | **PARTIAL** | React dashboard renders grid, heatmap, units, depots, timers, live weather, manual actions, basic compare; lacks dataset import, forecast view, full compare metrics, multi-agent config. |
| Baseline vs optimised comparison | **PARTIAL** | Paired RNG/condition harness (`engine/benchmark.py`, `/api/compare`) works; no demonstrated optimisation gain yet. |
| Offline core functionality | **PARTIAL** | Live app & frontend bundle have zero external URLs and run offline locally; clean offline `wheelhouse/` install and local `.venv` in repo are not built/verified. |

---

## 9. Verified Test Results (Observed in Current Session)
1. **Pytest Suite** (`%LOCALAPPDATA%\Temp\fireline-test-venv\Scripts\python.exe -B -m pytest -q -p no:cacheprovider`, Python `3.12.13`):
   - **Result:** `105 passed, 1 warning in 41.07s` (warning: non-fatal `StarletteDeprecationWarning` for `httpx` in `starlette.testclient`).
   - Covers `tests/test_engine.py`, `tests/test_integration.py`, `tests/test_demo.py`.
   - **Caveat:** All tests use synthetic presets/fixtures and either heuristic fallback or synthetic mock predictors/planners.
2. **TypeScript Type Check** (`.\frontend\node_modules\.bin\tsc.cmd -p .\frontend\tsconfig.json --noEmit`):
   - **Result:** Exit code `0` (clean). Prebuilt `frontend/dist/` (`index.html`, JS `204,591 B`, CSS `2,864 B`) verified served by `test_demo.py` and live probe.
3. **Live `uvicorn` Smoke Probe (`api.demo:app` on `127.0.0.1:8019`):**
   - Verified HTTP 200 on `/`, `/playground`, `/api/playground/presets/synthetic_flat`, `/api/simulations/{id}/step` (`consumed=1.0`, `rejected=[]`), `/api/simulations/{id}/weather` (`wind_dir=90.0`), `/api/simulations/{id}/reset` (new UUID, `step=0`), `/api/compare`, `/api/forecast`, and HTTP 201 on `/api/simulations` (`planner_config='astar-greedy-v1'`, `risk_metadata.source='heuristic'`).
4. **External Asset Scan:** `Select-String` found zero `http://` or `https://` references across `api/playground.html`, `frontend/index.html`, `frontend/src/*`, and `frontend/dist/index.html`.
5. **Measured Benchmark Artifact (`docs/demo_benchmark_results.json`):**
   - Summarised directly from JSON (16 pairs: `demo-flat`, `demo-ridge`, `demo-wet`, `demo-wind_shift`; seeds `7–10`; 20 steps; 3 agents; 1 depot stock 8; `elapsed_seconds=44.35`).
   - Totals: Baseline `1049 ha` vs Optimised `1051 ha` (**2 wins, 5 losses, 9 ties**, `-0.191%` aggregate). Not re-executed during this read-only audit; `engine.benchmark_example` ran and produced valid JSON output.

---

## 10. Known Defects and Limitations
1. **No Organiser Data or ML Model:** Core hackathon datasets, data cleaning/alignment pipeline, and trained predictive AI model are completely absent.
2. **Optimised Planner Underperforms Baseline (`-0.191%`):**
   - `agents/planner.py` only inspects burning cells (`CellState.BURNING`), ignores `containment_timers` (agents idle when fires are temporarily held, then react after reignition), wastes suppression on dying low-fuel cells (`<= 0.2` fuel), never places preventive `UNBURNED` firebreaks ahead of wind/slope head-fire, and does not reserve depot stock while en route.
   - Because engine suppression **only pauses fire for 2 ticks** without reducing fuel (`engine/interventions.py`), holding a burning cell alone can prolong the fire rather than letting fuel burn out behind a preventive barrier—unless coordinated to protect high-fuel downwind neighbours until the burning source exhausts!
3. **Frontend Gaps (`frontend/src/main.tsx`):**
   - Cannot upload/select `ProcessedDataset` JSON files or custom multi-agent/depot configs or scheduled weather changes.
   - Does not expose `/api/forecast` ensemble reach/uncertainty map.
   - Comparison table omits containment time, resource consumed, and travel distance deltas.
   - `frontend/vite.config.ts` proxies `/api` to port `8000` while `START_DEMO.cmd` runs backend on `8001` (breaks Vite `npm run dev` unless aligned).
4. **Environment & Deployment Drift:**
   - Repo lacks a local `.venv/` (relies on `%LOCALAPPDATA%\Temp\fireline-test-venv`) and lacks an offline `wheelhouse/`. Global Python (`3.10.10`) has incompatible/older package versions.
   - `docs/STATUS.md` notes live Render URL still serves the older playground rather than `api.demo:app` + `frontend/dist`.
5. **Simulator Operational Limits:** Single-process in-memory store (lost on restart); hardcoded API caps (`80` forecast run-steps, `160` compare run-steps); uncalibrated spread parameters; no spotting.

---

## 11. Remaining Mandatory Requirements
1. Acquire and inspect official organiser datasets (+ any supplementary historical wildfire datasets); verify schemas, CRS, resolution, units, and labels.
2. Build reproducible offline preprocessing pipeline (missing values, duplicates, heterogeneous formats, spatial/temporal alignment to `64 × 64 @ 100 m`, `10 min` steps) outputting validated `ProcessedDataset` JSON/fixtures.
3. Build, train, and validate Predictive AI model (`RiskPredictor`: ignition probability / risk zones) offline with saved model artifact + predictor metadata/digest, wired into `api.demo:app` via `create_team_app`.
4. Redesign/upgrade `Strategy.OPTIMISED` planner (and multi-agent coordination) so it accounts for wind/slope propagation, preventive containment on `UNBURNED` cells, fuel burnout dynamics, `containment_timers`, multi-agent allocation, and depot contention—and **demonstrably outperforms baseline** across paired benchmarks.
5. Upgrade React dashboard to load processed datasets, show trained-vs-heuristic AI status & ensemble forecast, configure multi-agent/depot & weather schedules, and display all 4 comparison KPIs (burned area, containment time, resource consumption, travel distance).
6. Build and verify offline `wheelhouse/` + clean `.venv` install on target demo machine with network disabled.

---

## 12. Prioritised Implementation Backlog
| Priority | Task | Scope / Key Files | Acceptance Signal |
|---|---|---|---|
| **P0** | **Inspect & ingest organiser datasets + build preprocessing pipeline** | New `data/` + `scripts/preprocess.py` (or `ml/preprocess.py`) -> `engine/datasets.py` | Validated `ProcessedDataset` JSONs generated reproducibly offline with provenance, unit checks, and missing/duplicate reports. |
| **P1** | **Train & integrate Predictive AI model (`RiskPredictor`)** | New `ml/train.py`, `ml/predictor.py`, saved artifact, wire into `api/demo.py` | Real trained model (`source="trained"`), documented validation metrics (PR-AUC/Brier/ROC-AUC), passes `engine/risk.py` contract & latency checks. |
| **P2** | **Fix `OPTIMISED` multi-agent planner to beat baseline** | `agents/planner.py`, `tests/test_demo.py`, `scripts/benchmark_demo.py` | Preventive firebreak + timer-aware + coordinated multi-unit policy; measurable positive improvement in paired benchmark (`burned_area_improvement_pct > 0`, lower containment time/resources) without regressions or rejected actions. |
| **P3** | **Enhance React dashboard for full competition workflow** | `frontend/src/main.tsx`, `frontend/src/style.css`, rebuild `frontend/dist`, align `vite.config.ts` | Dataset selector/upload, `/api/forecast` layer, full 4-KPI comparison table, multi-agent/depot visibility, `tsc` + `vite build` + browser verified. |
| **P4** | **Calibrate/validate simulation & document assumptions** | `engine/spread.py` (if justified by organiser data), `docs/` | Empirical fit/sensitivity notes documented without breaking existing contract invariants. |
| **P5** | **Offline packaging & reproducible `.venv` / wheelhouse** | `.venv/`, `wheelhouse/`, `START_DEMO.cmd` | `pip install --no-index --find-links wheelhouse -r requirements.txt` + `pytest` pass offline. |

---

## 13. Exact Startup and Testing Commands
*(From repository root `C:\Users\DELL\OneDrive\Documents\ChatGPT\Jeyasuriya`)*

- **Run demo server (existing local environment via launcher):**
  `.\START_DEMO.cmd` (starts `api.demo:app` on `http://127.0.0.1:8001/`)
- **Run demo server explicitly with installed Python 3.12.13 venv:**
  `& "$env:LOCALAPPDATA\Temp\fireline-test-venv\Scripts\python.exe" -m uvicorn api.demo:app --host 127.0.0.1 --port 8001 --workers 1`
- **Run full test suite (current passing env):**
  `& "$env:LOCALAPPDATA\Temp\fireline-test-venv\Scripts\python.exe" -B -m pytest -q -p no:cacheprovider`
- **Run TypeScript check & rebuild React bundle (after UI edits):**
  `.\frontend\node_modules\.bin\tsc.cmd -p .\frontend\tsconfig.json --noEmit`
  `npm run build --prefix frontend`
- **Run 16-pair synthetic benchmark (overwrites `docs/demo_benchmark_results.json`):**
  `& "$env:LOCALAPPDATA\Temp\fireline-test-venv\Scripts\python.exe" -B -m scripts.benchmark_demo`
- **Fresh portable `.venv` setup (when wheelhouse/network available):**
  `py -3.12 -m venv .venv; .\.venv\Scripts\python.exe -m pip install -r requirements.txt`

---

## 14. Recommended Next Task
**Wait for organiser datasets if not yet placed on disk, OR if organiser files already exist locally outside the repo, immediately copy/link them and implement P0 (Data Inspection & Preprocessing Pipeline)** to produce validated `ProcessedDataset` inputs; if organiser datasets are still unavailable right now, **immediately tackle P2 (Upgrade `agents/planner.py` Strategy.OPTIMISED)** so the working offline end-to-end synthetic demo achieves positive, repeatable benchmark gains over baseline before ML/data integration arrives.
