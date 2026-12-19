# Review verification and integration handoff

## Findings

| ID | Independent verification | Correction and evidence | Remaining dependency |
|---|---|---|---|
| F1 organiser data | External integration dependency. The only normal API scenarios were synthetic and organiser files were absent. | engine/datasets.py supplies validated local processed-data contracts, units and provenance, and creates a SpreadEngine. Contract tests load a labelled synthetic JSON fixture and reject invalid units, missing values and malformed grids. | Member 2 must inspect and supply real datasets. The dataset adapter is wired to simulation, paired comparison and forecast paths with a synthetic fixture. Member 2 must supply and validate actual processed data. |
| F2 strategies | External integration dependency. The default app has no planner and comparison returns 503. | api/integration.py adapts Member 3's planner factory. Mock integration tests exercise both interfaces. | Actual baseline and optimised planner and measured results. |
| F3 temporary suppression | Confirmed. The old engine terminated while a held cell still had a protection timer. | engine/interventions.py retains fire intensity and engine/spread.py restores fire on expiry. Regression tests verify resume, terminal status and time limit. | Coefficients and operational behaviour need domain validation. |
| F4 model and planner | External integration dependency. Only mock callables were available. | api/integration.py provides explicit callable factories and tests use labelled mocks. | Actual model, model metadata, preprocessing and planner. |
| F5 dashboard | External integration dependency. No frontend exists in this workspace. | API test client validates response shapes and reset behaviour. | Member 4 frontend and browser tests. |
| F6 scenario identification | Confirmed. Original response identified only preset ID and seed. | Pair results include scenario_index and full scenario_config. Tests cover duplicate preset IDs. | None for synthetic benchmarks. |
| F7 predictor equivalence | Partially confirmed. The old predictor factory received different strategy values. Shared fire draws were already paired. | Benchmark now gives the same scenario, seed and canonical baseline strategy to independent predictor factory calls, records factory identity, and fails if configured inference falls back. Contract tests verify factory arguments. | The factory must be deterministic and use the same model artifact. Factory identity alone does not prove artifact identity or equal inference. Validate Member 2's actual model and record a version or digest when available. |
| F8 stale reset request | Confirmed. Step numbers were reused with the same simulation ID. | Reset now replaces the ID atomically under the run lock; old requests fail. Tests verify replay on the new ID and rejection of the old ID. | Member 4 must adopt the returned ID. |
| F9 workload | Confirmed. No upper bounds existed. | Limits are 80 forecast run-steps and 160 comparison run-steps. Before limits, 8 seeds x 10 steps took 0.74 seconds for forecast and 5.05 seconds for paired comparison on this machine. Tests reject requests over the limit. | Remeasure on the demo machine. These limits cap work per request, not aggregate concurrent load. |
| F10 offline installation | Partially confirmed. Core simulation runs locally, but dependency ranges were unlocked and a clean offline install was unproven. | requirements.txt records exact versions installed in the passing Python 3.12.13 environment. Offline preparation instructions are below. | A clean offline install was attempted but the sandbox's cache lacked annotated-doc. Build and verify a wheelhouse on the demo machine. Browser-based API docs may need external assets. |

## Changed contracts

- ContainmentTimer adds held_fire_intensity, with zero as the compatibility default. Cell state remains CONTAINED during a hold. A positive held intensity means the previously burning cell resumes burning when the timer expires. A zero value means a preventive barrier and the cell returns to UNBURNED.
- Active fire is a BURNING cell. Temporarily suppressed fire has CONTAINED state and positive held intensity. A fire is extinguished by fuel exhaustion and becomes BURNED. CONTAINED run status requires neither active nor held fire. If the duration expires while fire is held, status is TIME_LIMIT and containment time is null.
- Reset returns a new simulation_id. Member 4 must replace its stored ID and discard earlier requests. Old IDs return 404, or an in-flight stale request returns 409.
- Comparison pairs now carry scenario_index, scenario_config and predictor_config. Predictor factory configuration must be deterministic for a given scenario and seed. A Python function name is identification, not an artifact digest.
- Synchronous API limits use the maximum requested duration: forecast sum is duration_steps times seed count, maximum 80. Comparison sum is twice the seed count times the sum of scenario durations, maximum 160.
- Environment data is accepted by engine.datasets.ProcessedDataset with explicit unit strings and provenance, then combined with DatasetScenario. DatasetRun returns engine, scenario and provenance. Remaining fuel starts as vegetation density in this adapter; this is a synthetic modelling assumption that Member 2 must review for actual data.

## Offline installation

On the connected Windows machine, with the exact Python 3.12.13 interpreter installed:

    py -3.12 -m venv .venv
    .\.venv\Scripts\python.exe -m pip download --only-binary=:all: -r requirements.txt -d wheelhouse

Copy the project, wheelhouse, Python installer and required model/data artifacts to the demo machine. Install without accessing a package index:

    py -3.12 -m venv .venv
    .\.venv\Scripts\python.exe -m pip install --no-index --find-links wheelhouse -r requirements.txt
    .\.venv\Scripts\python.exe -m pytest -q
    .\.venv\Scripts\python.exe -m uvicorn api.main:app --host 127.0.0.1 --port 8000

Test this exact sequence with network disabled on the target machine before the event. The temporary environment used here had no pip and the local uv cache lacked packages for a clean offline install. Package versions are locked to the tested environment; platform-specific artifacts still need to be collected.

## Validation

The original test suite was run before changes, then updated where the requested containment and reset semantics deliberately changed. The expanded suite and synthetic no-action benchmark were run after changes. See STATUS.md for counts and observed results. Injected mock predictors and planners are contract checks and have not been trained or validated as real team modules.

