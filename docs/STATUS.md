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
