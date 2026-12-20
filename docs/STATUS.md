# FIRELINE current status

Working local end-to-end synthetic demo. All four modules now owned together.

- Existing engine retained: 64x64, 100 m/cell, 10 min/step, seeded synchronous spread, temporary suppression, finite resources.
- Data: existing validated processed JSON adapter and offline heuristic inference reused. Workspace and Downloads inspection found no suitable labelled wildfire training data. No Random Forest trained, no accuracy claim, organiser-data requirement PENDING.
- Agents: `agents/planner.py` supplies real deterministic A* nearest-fire baseline and risk/fuel-per-distance greedy allocation. Targets reserved per tick; stock, cooldown, availability and refill routing handled. Engine alone applies actions. Greedy considers top 12 ranked targets, with nearest-reachable fallback; it is not globally optimal. Unit collisions are permitted by the existing engine.
- UI: React/TypeScript/Vite production bundle in `frontend/dist`; actual FastAPI state, risk heatmap, ignition selection, weather, manual actions, autonomous controls, metrics and paired comparison. No external assets or runtime network dependencies.
- Entry point: `api.demo:app`; `api.main:create_app()` keeps its existing optional-integration behaviour. `/` serves dashboard; `/playground` retains engineering controls.
- Validation: 103-test integration checkpoint passed; 7 targeted demo tests passed after adding priority/reservation and static-asset coverage. Final full checkpoint: 105 passed in 28.25 s; React TypeScript/production build passed. Existing Starlette/httpx deprecation warning is non-fatal.
- Browser verified: create, autonomous step, heatmap, start/pause, weather update, paired comparison and reset. Reset followed by weather update also verified successfully after fixing the Weather payload to exclude environment grids.
- Benchmark: `docs/demo_benchmark_results.json` stores actual 16 paired runs, four labelled synthetic scenarios, seeds 7–10, 20 steps, three agents, identical predictor/configuration. 44.35 s locally. Baseline total 1049 ha, greedy 1051 ha: -0.191% aggregate improvement. Two wins, five losses, nine ties. No demonstrated overall optimisation gain; no real-world effectiveness claim.
- The existing public Render site still runs the earlier playground. Local changes have NOT been pushed/deployed. `render.yaml` now specifies `api.demo:app`; the manually created Render service also needs its start command updated when publishing. Include `frontend/dist` in deployment; Node is not needed at runtime.

## Run and demonstrate

Current running URL: http://127.0.0.1:8001/ . Local to this computer.

After closing the current server, double-click `START_DEMO.cmd`, then open that URL. It selects the existing environment on this computer. Do not start two copies on port 8001.

Portable setup from `C:\Users\DELL\OneDrive\Documents\ChatGPT\Jeyasuriya`:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn api.demo:app --host 127.0.0.1 --port 8001 --workers 1
```

The built UI is included. To rebuild after UI edits: `npm ci --prefix frontend`, then `npm run build --prefix frontend`.
Tests: `python -B -m pytest -q -p no:cacheprovider` in the installed environment.
Benchmark: `python -B -m scripts.benchmark_demo` (overwrites the measured results file).

Demo: choose ridge/flat, seed and weather; click extra ignition cells; Create simulation; Step or Start/Pause; toggle heatmap; inspect resource/cooldown/protection; apply a changed wind; Reset; run paired comparison. Comparison uses the original setup and seeds N/N+1, not live weather edits or manual interventions. Choose <=40 steps for two comparison seeds.

Remaining: organiser datasets and measured-data validation; labelled model training if appropriate; demonstrate repeatable optimisation benefit on representative held-out scenarios; publish this upgraded build if needed. Core simulation remains uncalibrated and suppression only delays fire. Server restart loses in-memory runs.

Contributor integration checkpoint: branch integration/team-components; React build passed; 106 tests passed in 51.64 s. Wind display adapted from yuvasri; optional susceptibility explanation from akshy. See PROJECT_CONTEXT.md and THIRD_PARTY.md for SHAs, exclusions and licence gap. No remote push. Restart START_DEMO.cmd for the new backend endpoint.

Full Repository 1 dashboard integrated locally; adapter converts actual engine contracts and drives real planners. Browser verified create/step/play/pause/reset/heatmap, genuine resources/history. Comparison timelines use actual backend; result verification in progress. Build passed; regression checkpoint pending collection. No push.

Final full-frontend checkpoint: 106 tests passed (40.57 s); TypeScript/Vite build passed. Native Chrome browser verified completed paired timeline: seed7,20steps,32C,30%RH,4m/s FROM270; baseline86ha versus greedy85ha, resources7/7, travel0/100m; containment unavailable shown N/A. Sync timeline controls present. Existing build-size and Starlette deprecation warnings remain. Nothing pushed.

Synthetic forest completed: real engine-generated 100m/10min labels, disjoint train/validation/test runs, portable JSON artifact. Three targeted tests pass (map/isolation/reproducibility/API/planner). Held-out12 runs: AP0.430 vs heuristic0.455; Brier0.1332 vs0.1309. Default stays heuristic. Optional api.model_demo on port8002; see PROJECT_CONTEXT.md. No historical/organiser training or real-world accuracy claimed. Nothing pushed.

Synthetic model final regression:109 tests passed in54.19s; existing non-fatal Starlette/httpx warning. No push.

Dashboard risk switch compares the engine heuristic and synthetic Random Forest on matching active snapshots. Four targeted tests, production build and live HTTP smoke passed. Browser click test blocked by browser access. Local demo port 8003.
Offline aligned CSV pipeline and CLI added. Five targeted synthetic tests passed, including simulation creation, a scheduled wind change, paired comparison and invalid input checks. Official dataset ingestion remains pending actual files and schema. All changes local.
Vedavarshan optimiser integrated as astar-team-greedy-v2 in api.demo and api.model_demo. Global greedy assignment uses up to 12 ranked candidates per agent, with existing safe A*, cooldowns and stock. Upstream 29 tests and app 116 tests passed. 16 synthetic pairs: baseline vs team greedy 1049/1005 affected ha, 231/232 suppressant, 25900/28800 m travel, 3/0 contained within horizon. Improvement in area only. See docs/team_planner_benchmark_results.json and THIRD_PARTY.md. Restart local server to load the new planner.
Forest command centre rendered in Chrome with real synthetic-trained AI preview on port 8005. Paired runs showed both time-limit outcomes. Five targeted model tests and 119 full tests passed. Organiser data pending. See PROJECT_CONTEXT.md for startup and scope.
OT-WildfireState separate hourly benchmark ran on 30 training and 24 held-out fires. Distance-only baseline beat the Random Forest on pooled and event-mean AP and Brier. See docs/ot_hourly_results.json. Organiser data pending. Nothing pushed.
Planner `astar-coordinated-v3` (preventive wetlines, fuel-burnout awareness, containment-timer pre-positioning, hazard-scored A*, en-route depot reservation, optional vulnerability weighting) + optional synthetic vulnerability/safety layer (`engine/vulnerability.py`, `synthetic_settlement` preset) + dashboard comparison callouts/overlay added. Baseline kept fair and safe. 16-pair benchmark (`docs/team_planner_benchmark_results.json`): burned area 1049->834 ha (+20.50%, 11W/2L/3T), contained 3->1/16, resources 231->242 (-4.76%), travel 25900->26100 m (-0.77%). 32-pair held-out/extra eval: burned area 5039->4383 ha (+13.02%, 21W/9L/2T), contained 2->1/32, resources 455->434 (+4.62%), travel 67600->73200 m (-8.28%), simulated hazard exposure 1324.9->1098.6 (+17.08%). `synthetic_settlement` seeds 7-10: assets protected 1/3->2/3 on 3/4 seeds (tie on seed 8) with honest firefighter-proximity trade-offs. 124 pytest tests and frontend tsc/build passed. Organiser datasets, real calibrated predictive AI, and clean offline wheelhouse remain pending. Nothing pushed.
Accepted `astar-adaptive-v4` (`agents/planner.py`; reference `v3` archived in `agents/planner_v3.py`): low-spread burnout (<0.35 expected ignitions), no double-coverage standby, LCES retreat (hazard>=0.85), 1.15x hysteresis, en-route depot reservation, preventive wetlines (min risk 0.12). Orig 16-pair: ha 1049->839 (+20.02%, 11W/3L/2T), cont 3->4/16, res 231->188 (+18.61%), dist 25900->20500 m (+20.85%), haz 304.6->243.3 (+20.13%). Held-out 32-pair: ha 5039->4479 (+11.11%), cont 2->5/32, res 455->375 (+17.58%), dist 67600->69300 (-2.51%), haz 1324.9->1070.7 (+19.19%). Unseen 32-pair: ha 4455->4011 (+9.97%), cont 5->5/32, res 442->385 (+12.90%), dist 66600->67400 (-1.20%), haz 1197.0->1092.6 (+8.72%). Settlement (7-10 / 201-204): ha +23.7%/+20.0%, assets 4->7/12 & 4->6/12, haz +2.5%/+31.8%, dist -19.7%/-25.5%. Live browser verified at http://127.0.0.1:8001/ (0 HTTP 409/500); fixed passive wheel listener console error and scorecard unit wrap, rebuilt frontend/dist. 125 pytest passed, 0 external URLs. See HACKATHON_READINESS.md. Nothing pushed.
Integrated procedural 3D forest frontend on local branch `integration/3d-frontend` from `yuvasri0912/Ooty-hacks-3D` (`main`, `e7bc4e8db353ef07b3542ee95f3a63b95f2eba27`). Reused instanced terrain/trees/fire/smoke/water/risk/wind with React 19 compatible `three@0.170.0`, `@react-three/fiber@9.1.2`, `@react-three/drei@10.0.6`. Ground-crew-only 3D firefighters (no unsupported air/truck units), animated water suppression arcs, actual A* route paths, depot tanks, 3D synthetic asset markers, Top-Down/Iso/Cam buttons, 2D Canvas fallback, and 3D side-by-side Comparison mode. `125` pytest passed, `tsc`/Vite build passed, `0` external URLs, `0` console/WebGL errors on live 3D browser QA at `http://127.0.0.1:8001/`. Fixed unmount `webglcontextlost` handling (which broke `3D->2D->3D` toggle), added `activeMode` dep to 2D draw/wheel hooks, and shrunk compact 3D pill/asset tags. Nothing pushed.
Completed raw preprocessing & predictive AI audit (engine/planner/3D frozen): added `engine/raw_preprocessing.py` (missing/duplicate/invalid/unit-conversion/spatial-bilinear/temporal-circular-interp/SHA-256 report; `scripts/preprocess_dataset.py --mode raw`, `docs/preprocessing_report_synthetic.json`, `tests/test_raw_preprocessing.py`). Upgraded `scripts/train_synthetic_model.py` (disjoint run splits, P/R/F1/ROC/PR-AUC/Brier/log-loss/CM/calibration/latency/importances): `logistic_regression` won ML val PR-AUC `0.3968` (test `0.4344`, vs RF `0.4301`, GB `0.4105`, oracle `engine_heuristic` `0.4545`; portable JSON RF `18.44 ms/grid`). Offline 8-pair `astar-adaptive-v4` check: heuristic `491->377 ha (+23.22%, res 94, dist 10500)` vs RF `491->386 ha (+21.38%, res 119, dist 14600)`. Added `GET /api/ai-metadata` + live `Data & AI` tab (`DataAIPanel.tsx`) + invalid model output fallback tests. `128` pytest passed, `tsc`/Vite build passed (`index-BywOPAwg.js`), live browser QA passed (`0` console/HTTP errors). Mandatory organiser datasets remain absent (`MISSING`). Nothing pushed.
Final technical assurance & offline packaging completed: fixed preset agent override (`api/main.py` + `api.ts`), `vite.config.ts` proxy port `8000->8001`, and `/health` status label (`useSimulation.ts`); rebuilt `frontend/dist` (`index-DHnWRvQE.js`). Built local `wheelhouse/` (`33` cp312 wheels, `72.1 MB`, git-ignored); verified clean `--no-index` install into fresh `fireline-offline-check-venv` (`OFFLINE_INSTALL_EXIT=0`, `24/24` offline tests passed). Full `pytest tests`: `128 passed, 1 warning`. Live browser verified exact `Wind-shift settlement` seed-7 scorecard (`84->51 ha`, `16->14` water, `1500->2000 m` travel regression, `7->3 ha` vuln, `1->2/3` assets, `3.47->1.24` exposure, `14.88->8.60` sim hazard, `0` errors across `50` calls). Updated `README.md`, `ARCHITECTURE.md`, `DATASET_INTEGRATION_GUIDE.md`, `DEMO_GUIDE.md`, `KNOWN_LIMITATIONS.md`, `HACKATHON_READINESS.md`, `START_DEMO.cmd`. Organiser datasets & contributor licence confirmation remain open. Nothing pushed or published.


## Upstream 3D Delta Integration (`Ooty-hacks-3D` `53e211c`)
- Fetched `https://github.com/yuvasri0912/Ooty-hacks-3D` (`main`) into temp review clone; detected new commit `53e211cef007ded6aa8a853d90e09f35f85050d3` (`e7bc4e8..53e211c`). `yuvasri0912/ooty-hacks` remains at `190943ab8ee6d08a3126833d6ee0c6cdfb2e0950`.
- Selectively integrated reusable visual upgrades only (zero mock logic, zero unsupported air/truck/drone models, backend/planner/vulnerability/API untouched):
  - `coords.ts`, `MovementPaths.tsx`: separated completed observed trails (`#70DCEB`) from active backend A* routes with thicker/faster highlight on selected agents.
  - `TerrainMesh.tsx`: added crisp `8×8` major divisions over subtle `1×1` minor grid lines.
  - `ForestScene.tsx`, `FireEffects.tsx`: added visual-only **Day/Night** lighting & night smoke/fire illumination.
  - `SceneControls.tsx`: added smooth `useFrame` camera focus panning (cancelled immediately on user drag).
  - `MapCompass.tsx`, `MiniMap.tsx`, `SimulationMap.tsx`: added schematic North compass (`64×64 · 6.4 km`), interactive click-to-focus `64×64` Mini-Map, and compact `Night/Day` toggle (Mini-Map & compass hidden in `compact3D` comparison panes).
- Build & tests: `tsc --noEmit` exit `0`, `vite build` exit `0` (`dist/assets/index-CWwoWyiG.js`, `1,681.10 kB`), `pytest tests/test_demo.py`: `16 passed, 1 warning in 9.58s`. Nothing pushed.

## Controlled synthetic containment demo

Open http://127.0.0.1:8006/ in the local preview. Select **Controlled Wildfire (Synthetic)**, **FIRELINE Adaptive**, **Scenario duration**, seed **7**. Use **Step** to show movement and early suppression, then **Play** to show refill and resumed action. **Run Until Contained** fast-forwards within the same 36-tick safety limit. In **Strategy Comparison**, click **Run Comparison** for the paired terminal results.

Five crews start with two units each. Two depots have seven units each. Three points ignite at the start. Seed 7 ended at tick 23 with 10 affected ha, zero active fire and zero containment timers. The engine recorded 29 moves, 16 reactive suppressions, one preventive wetline and six refills. Three crews suppressed again after refilling. Seven of 24 units remained. Baseline ended at tick 30 with 56 affected ha. The no-intervention run affected 17 ha and stopped earlier (100 simulated minutes).

Across paired seeds 7–12 the baseline affected 232 ha and adaptive 134 ha (42.2% less). Adaptive won four pairs and lost two. Both contained four runs within the limit. Browser verified 3D playback and the terminal paired scorecard, including the longer baseline replay. Escalating Wildfire and Wind Shift Emergency are synthetic stress presets. Organiser data remains pending. Nothing pushed.

Reproduce from the repository root with `python -m scripts.benchmark_controlled`. Results are in `docs/controlled_containment_benchmark.json`.

Final check: 137 pytest tests passed with one existing Starlette/httpx deprecation warning. TypeScript and production build passed (bundle-size warning). The 3D Escalating Wildfire run ended at its 60-step safety limit without containment. The Wind Shift Emergency map refreshed at step 5 to show 8.5 m/s from the east and F2 offline, with no restart.

## Interactive Sandbox

Open http://127.0.0.1:8008/ and select **Command Centre → Interactive Sandbox**. If the preview process is closed, run `python -m uvicorn api.demo:app --host 127.0.0.1 --port 8008` from the project root.

Reproducible synthetic demo (seed 7): five firefighters with two units each and two depots with seven units each. Use Automatic Deployment for the tested positions, or manually place crews at [31,32], [35,34], [31,35], [34,31], [36,36] and depots at [31,32], [34,36]. A crew may start at a depot. Select a grid cell and confirm each placement. Start the mission, then pause before the first ignition to stage the sequence exactly:

- Step 0: ignite [32,32].
- Step 1: ignite [35,35].
- Step 3: ignite [34,33], then resume autopilot.

The browser run contained at step 28 (280 simulated minutes), with 8 affected ha, zero active fire and zero protection timers. The engine charged 19 of the 24 units and recorded 3,000 m of travel. A subsequent 3D click at [36,38] preserved history and reserves, reopened the mission at step 28, and the displayed run contained again at 570 minutes with 37 cumulative affected ha and zero water remaining.

Verification: 141 pytest tests, 14 Node frontend checks and the production TypeScript/Vite build passed. Capture stages include manual placement, first ignition, 3D dispatch and final metrics. Missions are held by the running local API process. Organiser data remains pending. Nothing pushed or deployed.

Shorter jury sequence verified entirely in the 3D view with Automatic Deployment and the same seed and stock. Pause to ignite [32,32] at step 0 and [35,37] at step 1, then resume. Two active fronts were visible at step 2. The run contained at step 19 with 3 affected ha, zero active fire and zero protection timers. It used 12 suppressant units and 1,900 m of travel, with 9 units onboard and 3 in the depots at completion.
