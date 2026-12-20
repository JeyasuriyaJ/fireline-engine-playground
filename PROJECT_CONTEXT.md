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

## Local contributor integration (current)
Branch: integration/team-components. Existing workspace initialised with a preservation commit; no remote configured or pushed.
Sources and SHAs: see THIRD_PARTY.md. Clones retained separately in ignored external-review/.
Repo 1 implements React dashboard, API adapter, validators, mock snapshots and visual components; no datasets, trained model or autonomous planner found. Its metrics/API naming and React18/Vite6/Tailwind/Lucide dependencies differ from this app. Reused only adapted WindIndicator, avoiding additional dependencies and mock state.
Repo 2 implements aligned environmental validation/features/susceptibility explanations, training and daily historical benchmark pipelines. Models target 24 hours and require sklearn1.8 versus installed1.10; rejected for live simulation by semantic and dependency incompatibility. Upstream itself documents this exclusion. No organiser dataset or compatible trained grid model found. No agent algorithms found in either source; existing tested A* planners retained.
Added integrations/team_risk.py, frontend/src/WindIndicator.tsx, original WindIndicator.source.txt and THIRD_PARTY.md. Modified api/main.py, frontend/src/main.tsx, rebuilt dist, tests/test_demo.py. Optional GET /api/simulations/{id}/susceptibility/{row}/{column} exposes clearly labelled heuristic contributions; engine risk probability and physics unchanged. No untrusted joblib loading. Historical datasets/models were inspected but not copied or claimed integrated.
Coverage: fixed grid, units, tick interval, physics, resource coordination, baseline/greedy comparison and offline engine retained. Relative susceptibility explanation and wind visual now sourced from contributors. Organiser data, calibrated AI and repeatable optimisation gains remain pending. Missing software licences require contributor clarification before redistribution.
Validation: React TypeScript/build passed; final regression result recorded in docs/STATUS.md. No model accuracy or new optimisation claim made.
Start: .\START_DEMO.cmd or python -m uvicorn api.demo:app --host 127.0.0.1 --port 8001 --workers 1. Open http://127.0.0.1:8001/. Restart the existing server to load the new optional API endpoint. Create simulation, step/start/pause, heatmap, wind controls, reset and paired compare use the actual backend.

## Full contributor frontend integration
Repository 1 full dashboard now replaces earlier UI. Same-origin API adapter translates actual nested responses, metrics, risk maps, agent resources, expected_step and new reset IDs. Only engine presets exposed; mock runtime disabled. Comparison builds genuine engine timelines for identical initial configuration/seed using create/step endpoints. Weather edits are new-run configuration; initialise New Run to apply. Nulls retained for unavailable assignments, per-agent travel and containment percentage. Browser verified connection, heatmap, actual planner step, resource depletion, start/pause and reset. Paired comparison verification pending final check. No push. Existing startup command unchanged.

Final verification: 106 regression tests pass; TypeScript/production build pass. Browser comparison completed at step20: baseline86ha,greedy85ha,1.2% displayed improvement for this single synthetic configuration, resources7/7,travel0/100m. This does not supersede the earlier aggregate benchmark. Synchronized timelines contain real snapshots. Unavailable containment shown N/A. All changes local.

## Compatible synthetic Random Forest
- Added engine/synthetic_model.py, scripts/train_synthetic_model.py, api/model_demo.py, tests/test_synthetic_model.py and models/synthetic_forest.json / synthetic_model_report.json.
- Labels: actual synchronous engine unburned-to-burning transitions over one 10-minute tick on 64x64,100m cells. SYNTHETIC only; no public daily labels rescaled. No suppression training. Conditional evaluation on eligible cells adjacent to burning neighbours; remote cells deterministically zero. Features reuse contributor environment/neighbourhood features plus remaining fuel and eight source intensities. No engine probability used as a model feature.
- 48 trees, depth12,min_leaf20,random_seed42. No class balancing or tuning on test. Training seeds100..123,validation200..207,test300..311; run-level disjoint splits; cells within runs correlated. Randomised weather/moisture, flat/ridge synthetic terrain. Validation metrics reported, not used for parameter selection. Test:3750 frontier cells,718 positive transitions. AP forest0.430145 versus exact engine heuristic0.454536; Brier0.133234 versus0.130857; logloss0.425287 versus0.419405. Forest is weaker; exact generating physics is expected to be a strong baseline. No real-world validation, calibration or organiser-data coverage claimed.
- Artifact is numeric JSON for portable offline inference, no pickle loading. Original engine heuristic remains default. Optional model mode: python -m uvicorn api.model_demo:app --host 127.0.0.1 --port 8002 --workers 1; open http://127.0.0.1:8002/. Risk metadata explicitly says SYNTHETIC-trained. Existing dashboard receives model through same API. Terminal map uses existing zero-map handling. Fallback remains engine heuristic on inference failure.
- Reproduce: python -B -m scripts.train_synthetic_model (generates data deterministically and overwrites local model/report). No remote push. Targeted3 tests pass; full checkpoint in docs/STATUS.md.

Synthetic model final full regression:109 tests passed in54.19s.

## Forest command centre
- Forest, technical grid and risk views render the same engine grid. The Canvas caches a forest layer per snapshot using vegetation density, fuel moisture and elevation. Flames, smoke, crew sprites, routes and water effects are display layers. Refill markers use actual depot coordinates and stock.
- Added fullscreen, a top playback bar, crew and moisture setup, click-to-inspect crew routes, recent accepted-action history, and explicit contained/time-limit results on the paired comparison. Applied weather uses the live API. Crew and moisture settings apply to new runs.
- Run the offline synthetic-trained AI preview with `python -m uvicorn api.model_demo:app --host 127.0.0.1 --port 8005 --workers 1`. The trained model provides the planner risk map in this preview. The ordinary demo uses the engine heuristic. Both paired strategies use the same predictor. The risk display switch can show either source for inspection.
- Official organiser inputs remain pending. The aligned CSV adapter, runtime constraints, A* movement, finite depot stock and engine update order remain in place. The synthetic model is evaluated only against synthetic transitions. Existing benchmark trade-offs remain documented.
- Five targeted model tests and 119 regression tests passed. Chrome showed forest terrain, firefighter sprites, accepted suppression in the event log, and a completed paired comparison with two time-limit outcomes. Changes are local.

## OT-WildfireState compatibility review
Inspected the Kaggle README, licence, all 15,000 metadata rows and two NPZ samples using NumPy with pickle disabled. The official splits have no overlapping event IDs. The metadata lists 4,957 train, 554 validation and 572 test samples with a one-hour horizon. Sample 38895665_001_002 runs from 2023-01-04 20:06:56 UTC to 21:06:56 UTC. Its UTM tile covers 12 km on each side at 23.4375 m per pixel on a 512 by 512 grid. The cumulative footprint grew by 1,399 native pixels. Weather offsets are 0 and 1 hours.
A direct FIRELINE benchmark is blocked. An aligned 6.4 km crop and area-aware resampling could address the grid mismatch, but the cumulative start footprint does not identify active flames, intensity or remaining fuel. An hourly model evaluated on cumulative growth would require a separate task and same-horizon baseline. No training or historical benchmark was run. Kaggle labels this CC BY-NC 4.0. This is supplementary data and organiser data remains pending.

## OT-WildfireState historical 60-minute checkpoint
Ran a separate native-grid benchmark with 30 distinct official training fires and 24 distinct official test fires. Used the lexically first one-hour sample per early training event in part 01 and the lexically last one-hour sample per late test event in part 06, one transition per fire. All 54 selected records downloaded. The report records the exact sample list, metrics per fire and model parameters. This bounded subset is not the full OT-WildfireState benchmark.
Target is newly observed cumulative footprint on initially unaffected, finite-feature pixels within 1 km of the initial footprint. Distance-only logistic regression and the Random Forest use the same training/test pixels. The forest adds elevation, encoded slope, and normalized vegetation and moisture indices. No future weather or target-derived feature is used. Test coverage was 28,179 of 35,294 new pixels. Pooled average precision was 0.2087 distance vs 0.1825 forest and Brier was 0.06515 vs 0.06685. Mean event scores also favoured distance. One cumulative pixel disappeared across test transitions and is counted in the audit. No change to the live 10-minute predictor or planner was needed.
Run from the workspace using python -B -m scripts.benchmark_ot_hourly DATA_DIRECTORY docs/ot_hourly_results.json. DATA_DIRECTORY holds the NPZ files and hourly_manifest.json; both selected and available in the manifest contain the sample_manifest entries in the results. Download pattern: https://www.kaggle.com/api/v1/datasets/download/otwildfire/ot-wildfirestate/samples_partPART%2FSAMPLE.npz. Samples are cached outside the repository. Credit OroraTech GmbH, OT-WildfireState, CC BY-NC 4.0. Organiser data remains pending.

## `astar-adaptive-v4`, Vulnerability Layer, Live Verification & Readiness Audit
- Accepted `astar-adaptive-v4` (`agents/planner.py`; reference `v3` archived in `agents/planner_v3.py`, fair safe `BASELINE` unchanged). Trace analysis showed `v3` froze wet `fuel=0.6` fires indefinitely, camped spare crews next to held fires, left depot-starved crews inside high heat, and oscillated targets. `v4` fixes all four while retaining preventive wetlines (`min_risk=0.12`), en-route depot reservation, and optional vulnerability weighting.
- Orig 16-pair (`docs/team_planner_benchmark_results.json`): burned area `1049->839 ha` (`+20.02%`), contained `3->4/16`, suppressant `231->188` (`+18.61%`), travel `25900->20500 m` (`+20.85%`), sim hazard `304.6->243.3` (`+20.13%`). Held-out 32-pair: `ha +11.11%`, `cont 2->5/32`, `res +17.58%`, `dist -2.51%`, `haz +19.19%`. Unseen 32-pair: `ha +9.97%`, `cont 5->5/32`, `res +12.90%`, `dist -1.20%`, `haz +8.72%`.
- Added optional labelled `engine/vulnerability.py` + `synthetic_settlement` preset (never claims real casualties or lives saved). Comparison UI displays `LEFT · Conventional Reactive Firefighting` vs `RIGHT · FIRELINE Predictive & Coordinated Firefighting`, 6-card green/red scorecard, crew decision callouts, synthetic asset markers, and non-casualty disclaimers.
- Full audit written to `HACKATHON_READINESS.md`. `125` pytest tests passed, `tsc`/Vite build passed, `0` external URLs, live browser verified at `http://127.0.0.1:8001/` (fixed passive wheel listener console error and scorecard unit wrap afterward and rebuilt `frontend/dist/`). Organiser datasets, real calibrated predictive AI, clean offline `wheelhouse/`, and contributor licence clarification remain pending. Nothing pushed.

## 3D Frontend Integration (`integration/3d-frontend`)
- Source: `https://github.com/yuvasri0912/Ooty-hacks-3D`, branch `main`, commit `e7bc4e8db353ef07b3542ee95f3a63b95f2eba27` (cloned outside repo in temp dir; `ooty-hacks` remains at `190943ab8ee6d08a3126833d6ee0c6cdfb2e0950`).
- Added React 19 compatible `three@0.170.0`, `@react-three/fiber@9.1.2`, `@react-three/drei@10.0.6`, `@types/three@0.170.0` (MIT). Zero external runtime textures/GLBs/URLs.
- Components in `frontend/src/components/simulation/three/` wired into `SimulationMap.tsx` and `StrategyComparison.tsx` with `3D`/`2D` toggle, automatic `WebGLErrorBoundary` 2D fallback, Top-Down/Iso/Cam controls, instanced trees/rocks/flames/smoke/wetlines, ground-crew-only firefighter 3D models (unsupported air/truck/drone models removed), animated water suppression arcs, terrain-hugging A* `agent.route` paths, refill depot tanks, and 3D synthetic asset zones (`Hillside Village`, `Evac Road`, `Ranger Clinic`).
- All backend simulation, `astar-adaptive-v4` planner, vulnerability layer, and API contracts remain unchanged as single source of truth. `125` pytest tests and `tsc`/Vite build passed; live browser QA verified 3D rendering, 0 console/WebGL/HTTP errors, and no scorecard unit wrapping. Fixed unmount `webglcontextlost` listener handling so `3D -> 2D -> 3D` toggles cleanly and shrunk compact 3D pill/asset tags. Upstream licence missing (`THIRD_PARTY.md`). Nothing pushed.

## Raw Preprocessing Pipeline, Predictive AI Benchmark & Data/AI Dashboard
- Dataset inventory confirmed zero organiser datasets in workspace or `Downloads/` (`PS1_THE_FIRELINE.pdf` only). Existing `external-review/akshy/` 24 h / 1 km and UCI daily artifacts and `docs/ot_hourly_results.json` 60-min benchmark remain explicitly separated from 100 m / 10 min simulation.
- Added `engine/raw_preprocessing.py` (strict `engine/preprocessing.py` preserved) + `--mode raw` CLI in `scripts/preprocess_dataset.py` + `docs/preprocessing_report_synthetic.json` + `tests/test_raw_preprocessing.py`: handles missing values, exact/conflicting duplicates, invalid ranges, explicit unit conversions (`degF`/`K`, `km/h`/`mph`, `ft`, `percent`), documented spatial resampling (`bilinear`/`nearest`), contiguous 10-min circular-wind interpolation, engineered features, and SHA-256 JSON audit reporting.
- Upgraded `scripts/train_synthetic_model.py` to compare `logistic_regression`, `random_forest`, and `gradient_boosting` on run-level disjoint synthetic splits with Precision, Recall, F1, ROC-AUC, PR-AUC, Brier, log loss, confusion matrix, 5-bin calibration, feature importance, and latency. `logistic_regression` led ML (`val PR-AUC 0.3968`, `test 0.4344`), vs RF (`0.4301`, portable zero-pickle JSON `18.44 ms/grid`), GB (`0.4105`), and oracle `engine_heuristic` (`0.4545`). Default stays heuristic.
- Added `GET /api/ai-metadata` in `api/main.py` and live `Data & AI` section (`frontend/src/components/ai/DataAIPanel.tsx`). Verified invalid-output fallback (`NaN`, wrong shape, exception), `128` pytest tests passed, `tsc`/Vite build passed (`index-BywOPAwg.js`), and live browser QA passed (`0` console/HTTP errors). Organiser datasets and real 10-min model remain blocked pending data release. Nothing pushed.

## Final Technical Assurance, Clean Offline Wheelhouse & Documentation Suite
- Audit fixes only (no feature/planner/3D redesign): preserved exact preset agents (`api/main.py` + `frontend/src/services/api.ts`), aligned `frontend/vite.config.ts` proxy to port `8001`, updated `/health` check text in `useSimulation.ts`, improved `START_DEMO.cmd`, and ignored `wheelhouse/` & `data/organiser/raw/` in `.gitignore`.
- Offline packaging verified: `wheelhouse/` contains `33` pinned Windows Python 3.12 wheels (`72.1 MB`). Clean isolated venv (`fireline-offline-check-venv`) installed via `pip install --no-index --find-links wheelhouse -r requirements.txt` (`exit 0`) and passed `24/24` API/planner/model/preprocessing tests offline. Full suite: `128 passed, 1 warning`. Frontend build: `index-DHnWRvQE.js`.
- Live browser QA at `http://127.0.0.1:8001/` verified exact `Wind-shift settlement (Synthetic)` seed-7 agents (`[31,32],[34,35],[32,34]`) and scorecard (`84->51 ha`, `16->14` water, `1500->2000 m` travel regression, `7->3 ha` vuln, `1->2/3` assets, `3.47->1.24` exposure, `14.88->8.60` sim hazard; `0` console/WebGL/HTTP errors across `50` calls).
- Documentation suite complete: `README.md`, `ARCHITECTURE.md`, `DATASET_INTEGRATION_GUIDE.md`, `DEMO_GUIDE.md`, `KNOWN_LIMITATIONS.md`, `HACKATHON_READINESS.md`, `THIRD_PARTY.md`. Remaining blockers: mandatory organiser datasets, real 10-min predictive model validation, stale public Render service (not pushed), and missing top-level licences on 4 contributor GitHub repos. Nothing pushed or published.


## Upstream 3D Delta Integration (`Ooty-hacks-3D` `53e211c`, branch `integration/3d-frontend`)
- Pulled `https://github.com/yuvasri0912/Ooty-hacks-3D` `main` commit `53e211cef007ded6aa8a853d90e09f35f85050d3` into separate temp review dir (`ooty-hacks` unchanged at `190943ab8ee6d08a3126833d6ee0c6cdfb2e0950`).
- Integrated only backend-compatible 3D/viewport upgrades: separated observed trails (`#70DCEB`) vs active A* routes with selection highlight (`MovementPaths.tsx`), `8×8` major / `1×1` minor grid (`TerrainMesh.tsx`), visual-only Day/Night lighting (`ForestScene.tsx`, `FireEffects.tsx`), smooth click-to-focus camera panning (`SceneControls.tsx`), schematic `MapCompass.tsx`, interactive `MiniMap.tsx`, and `Night/Day` toggle (`SimulationMap.tsx`). Preserved ground-crew-only models, `astar-adaptive-v4`, vulnerability layer, 2D WebGL fallback, and comparison mode.
- Verification: `tsc --noEmit` exit `0`, `vite build` exit `0` (`index-CWwoWyiG.js`), `tests/test_demo.py` `16 passed, 1 warning in 9.58s`. Upstream licence remains missing (`THIRD_PARTY.md`). Nothing pushed.


## 12th-Hour Challenge: THE WIND SHIFT (`WIND_SHIFT_CHALLENGE.md`)
- Implemented event-driven in-place disruption engine (`engine/disruption.py`), permanent agent failure (`engine/interventions.py`), secondary ignition + exact RNG-preserving `clone()` (`engine/spread.py`), BFS connected-component fire-front tracking (`engine/fire_fronts.py`), multi-front planner extension & fair `build_original_frozen_planner` (`agents/planner.py`).
- Added `POST /api/simulations/{id}/disrupt` (idempotent `event_id` -> 409 on duplicate), `POST /api/wind-shift/compare`, `wind_shift_challenge` preset, red failed-unit markers in 3D (`AgentModels.tsx`) and 2D (`SimulationMap.tsx`), and full **Emergency Replanning — The Wind Shift** panel (`EmergencyPanel.tsx`).
- Verified: `tsc --noEmit && vite build` exit `0` (`index-DtC4YcSJ.js`), `tests/test_wind_shift.py` `8/8 passed` (128/128 existing tests untouched and passing). 6-seed benchmark (`docs/wind_shift_benchmark_results.json`): avg replan latency `111.3 ms`, post-disruption burned `2321 -> 2360 ha (-1.68%, 4W/2L)`, simulated crew hazard `416.7 -> 371.2 (-10.9%, 5W/1L)`. Nothing pushed.
