# Module 3 synthetic scenarios

The two offline presets use the shared synthetic fixture. Neither represents observed terrain or weather.

| Preset ID | Terrain | Default weather |
|---|---|---|
| synthetic_flat | Uniform 1,200 m elevation and nominal fuel. All cells burnable. | 28 C, 40% humidity, 4 m/s wind from 270 degrees. |
| synthetic_ridge | Elevation rises 10 m per eastward cell. Column 28 is non-burnable except at rows 30 through 33. | Same default as synthetic_flat. |

The factory rebuilds the step-zero state for each run, clears the mock ignition and uses exactly the requested coordinates. The request needs at least one unique ignition. Out-of-bounds or non-burnable ignition points and unknown preset IDs are rejected. Both presets retain the fixture's finite agent capacity. Module 4 adds a finite three-unit refill depot at [31, 32] for both presets. See INTERVENTIONS.md for rules and action examples.

Weather changes are full weather records, indexed by the step at the start of a tick. Step 0 sets the weather for the first tick, from minute 0 to 10. Step 1 sets the weather for the second tick, from minute 10 to 20. The most recent record persists between scheduled changes. A running snapshot shows the weather that will apply to its next tick. A terminal snapshot shows the last weather used. Static runs omit the schedule. The wind bearing remains the direction it comes from.

A run stops when active fire reaches zero or when its configured tick limit is reached. If both occur on the same tick, containment takes precedence. At a time limit with active fire, containment time stays null.

## PowerShell smoke run

Run from the repository root using the project environment from STATUS.md:

    @'
    import json

    from api.schemas import CreateSimulationRequest
    from engine.scenarios import DATA_SOURCE, create_scenario

    request = CreateSimulationRequest.model_validate({
        "scenario_id": "synthetic_ridge",
        "ignition_points": [[12, 12], [50, 50]],
        "duration_steps": 2,
        "seed": 7,
        "strategy": "baseline",
        "weather_changes": [{
            "step": 1,
            "weather": {
                "temperature_c": 36, "humidity_pct": 20,
                "wind_speed_mps": 8, "wind_direction_deg": 90
            }
        }]
    })
    engine = create_scenario(
        request.scenario_id, request.ignition_points,
        seed=request.seed, duration_steps=request.duration_steps,
        weather_schedule={change.step: change.weather for change in request.weather_changes},
    )
    state = engine.snapshot()
    for _ in range(2):
        state = engine.step()
    print(json.dumps({
        "data_source": DATA_SOURCE,
        "elapsed_minutes": state.elapsed_minutes,
        "wind_from_deg": state.environment.wind_direction_deg,
        "metrics": state.metrics.model_dump(mode="json"),
    }))
    '@ | .\.venv\Scripts\python.exe -

The scheduled wind becomes easterly at minute 10. The final snapshot is at minute 20 with status time_limit and null containment time. Selecting a strategy in the shared request reserves the value for planner integration. This smoke run exercises spread with a fixed weather schedule.

Test command:

    .\.venv\Scripts\python.exe -m pytest tests/test_engine.py tests/test_integration.py -q

