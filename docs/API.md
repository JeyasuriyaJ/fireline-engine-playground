# FastAPI simulation endpoints

Start from the project root after installing requirements.txt:

    .\.venv\Scripts\python.exe -m uvicorn api.main:app --host 127.0.0.1 --port 8000

Open http://127.0.0.1:8000/docs for the full interactive schema. The API is offline and stores runs in process memory. Use one worker for this prototype. Restarting the process clears its simulations. CORS permits the local Vite origins localhost:5173 and 127.0.0.1:5173.

## Requests in PowerShell

    $base = 'http://127.0.0.1:8000'
    $create = @{
        scenario_id = 'synthetic_flat'
        ignition_points = @(,(32, 32))
        duration_steps = 4
        seed = 7
        strategy = 'baseline'
    } | ConvertTo-Json -Depth 10
    $run = Invoke-RestMethod -Method Post -Uri "$base/api/simulations" -ContentType 'application/json' -Body $create
    $id = $run.simulation_id
    Invoke-RestMethod -Method Get -Uri "$base/api/simulations/$id"
    $step = @{ expected_step = 0; actions = @() } | ConvertTo-Json -Depth 10
    Invoke-RestMethod -Method Post -Uri "$base/api/simulations/$id/step" -ContentType 'application/json' -Body $step
    Invoke-RestMethod -Method Get -Uri "$base/api/simulations/$id/metrics"
    $run = Invoke-RestMethod -Method Post -Uri "$base/api/simulations/$id/reset"
    $id = $run.simulation_id

POST /api/simulations returns HTTP 201 and a SimulationResponse. A shortened example follows. The real response includes every 64 by 64 array from the shared contract:

    {
      "simulation_id": "<generated UUID>",
      "scenario_id": "synthetic_flat",
      "data_source": "synthetic",
      "state": { "step": 0, "elapsed_minutes": 0, "...": "full simulation state" },
      "risk_map": "<64 by 64 numeric array>",
      "risk_metadata": {
        "source": "heuristic",
        "meaning": "Simulation-model conditional probability that an eligible cell ignites in the next 10-minute step, before new interventions; untrained fallback.",
        "horizon_steps": 1
      },
      "rejected_actions": []
    }

The placeholders above abbreviate the example response. The actual JSON response has full arrays and no ellipsis fields. Step returns the same response shape. A successful explicit suppression can be sent with:

    $action = @{
        expected_step = 0
        actions = @(@{
            agent_id = 1; action_type = 'suppress'; target = @(32, 32)
            resource_amount = 1; reason = 'Synthetic demo'
        })
    } | ConvertTo-Json -Depth 10
    Invoke-RestMethod -Method Post -Uri "$base/api/simulations/$id/step" -ContentType 'application/json' -Body $action

A step with an empty actions array advances without an intervention. Omitting actions or setting it to null requests the configured planner. A stale expected_step or a terminal run returns 409. Invalid request structure and invalid scenario configuration return 422. Infeasible actions are listed in rejected_actions and the tick advances. Unknown run IDs return 404. The reset endpoint restores the initial seed, scenario, agents, stock, weather and planner instance and returns a new simulation_id. Use the new ID for all subsequent requests; the old ID is invalid.

GET /metrics returns, for example, after the synthetic suppression above:

    {
      "simulation_id": "<generated UUID>",
      "step": 1,
      "metrics": {
        "total_unique_burned_ha": 1, "active_fire_ha": 0,
        "containment_time_minutes": null, "resource_consumed": 1.0,
        "agent_travel_distance_m": 0.0, "remaining_resources": 3.0,
        "status": "running"
      }
    }

## Paired comparison

    $comparison = @{
        scenarios = @(@{
            scenario_id = 'synthetic_flat'; ignition_points = @(,(32, 32)); duration_steps = 4
        })
        seeds = @(7, 19)
    } | ConvertTo-Json -Depth 10
    Invoke-RestMethod -Method Post -Uri "$base/api/compare" -ContentType 'application/json' -Body $comparison

With a planner configured, the response has one entry per scenario and seed:

    {
      "pairs": [{
        "scenario_id": "synthetic_flat", "data_source": "synthetic", "seed": 7,
        "baseline": "<full Metrics object>", "optimised": "<full Metrics object>",
        "burned_area_improvement_pct": "<number or null>",
        "containment_time_improvement_pct": "<number or null>",
        "resource_improvement_pct": "<number or null>",
        "travel_improvement_pct": "<number or null>"
      }]
    }

The default app has no Member 3 planner. Autonomous steps and comparisons return HTTP 503 with detail "No autonomous planner configured" until the planner is supplied. For integration, create an app with create_app(planner_factory=..., predictor_factory=...). Both factories receive (scenario, seed, strategy) and return fresh callables using the shared interfaces. The predictor factory is optional. An absent or failed predictor uses the labelled heuristic risk map. A planner failure returns 503 and leaves the simulation tick unchanged. Comparison rejects invalid actions with 422 instead of producing incomplete metrics.

Run the API and engine tests:

    .\.venv\Scripts\python.exe -m pytest tests/test_engine.py tests/test_integration.py -q

Risk is evaluated once for each state of an API run. Reads and autonomous planning reuse that result for the current step. A step or reset causes the next state to receive a fresh prediction. This keeps a stateful predictor's displayed risk consistent with the map used by the planner.


Comparison and forecast workload limits, reset ID behaviour, and the held-fire timer field are documented in REVIEW_REMEDIATION.md. Notify Member 4 before integration.

Processed datasets may be included in scenario requests. See DATA_INTEGRATION.md for the schema, examples and provenance fields.

The optional planner_config field identifies a configured planner in simulation responses and comparison pairs. The opt-in mock server sets it to synthetic-mock-v1. See PLANNING.md for startup and Member 3 integration instructions.
