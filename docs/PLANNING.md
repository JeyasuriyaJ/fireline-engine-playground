# Member 3 planner integration

engine.planning.advance_with_planner connects the existing ActionPlanner interface to one engine tick. Pass a callable with the signature:

    plan_actions(simulation_state, risk_map, agents, strategy) -> list[AgentAction]

The integration sends detached simulation and agent snapshots plus a copy of the selected risk map. The strategy is Strategy.BASELINE or Strategy.OPTIMISED. The caller selects the strategy and supplies the same Member 3 planner callable for either value. A trained prediction callable can be supplied through the optional predictor argument; otherwise Module 5 provides the labelled heuristic map.

The planner returns AgentAction instances or dictionaries matching the shared action contract. Structurally invalid output or a planner exception raises PlanningError without advancing the engine. Each structurally valid recommendation is passed to SpreadEngine.step, which applies the intervention rules. A physically invalid recommendation is returned in rejected_actions and the tick still advances, with other valid actions applied. The result includes the pre-action risk map, recommendations, rejections and post-action snapshot. Plan failures are surfaced to the caller so a benchmark cannot silently count a failed strategy as a valid run.

When Member 3's module is available, adapt the import below to its agreed module location:

    from engine.planning import advance_with_planner
    from engine.scenarios import create_scenario
    from shared.contracts import Strategy

    # from member3_package import plan_actions
    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=10)
    # result = advance_with_planner(engine, plan_actions, Strategy.BASELINE)
    # print(result.state.metrics, result.rejected_actions)

Tests use synthetic planner callables and synthetic data. They verify both strategy values, input isolation, engine validation of actions, failure handling, and risk-model integration. Member 3's strategy implementation and optimisation performance need to be assessed when that module is supplied.

    .\.venv\Scripts\python.exe -m pytest tests/test_engine.py tests/test_integration.py -q

## Depot and containment information

The planner receives these fields on simulation_state. Coordinates are (row, column) tuples in Python and [row, column] arrays in JSON.

    simulation_state.refill_depots
    # Example: [RefillDepot(position=(31, 32), remaining_stock=3.0)]

    simulation_state.containment_timers
    # Example: [ContainmentTimer(position=(32, 32), release_step=2, remaining_steps=1)]

Each depot is included even when empty. Stock is in the same abstract resource units used by agents. A refill transfers at most two units per action, subject to remaining stock and capacity. remaining_resources in metrics continues to count onboard resources.

A containment timer identifies a currently protected cell. release_step is the snapshot step at which the engine removes protection. remaining_steps counts the spread ticks for which protection remains, starting with the next tick from the snapshot. In the example at step 1, the cell remains protected during the next tick and resumes burning at step 2 if held_fire_intensity is positive; otherwise it becomes unburned. If the run terminates earlier, its terminal snapshot retains any protection still in effect and the engine does not advance further.

These are detached snapshots. Planner mutations do not change the engine. The API returns the same fields in state, and reset restores the starting depot stock and clears timers. Snapshots created before this change can omit both fields and are read with empty lists. Callers constructing step-zero scenarios can populate refill_depots, or pass refill_depots explicitly to SpreadEngine. Explicit engine configuration takes precedence. Step-zero contained cells and timers remain unsupported.

## Opt-in mock planner

The mock integration lives in api/mock_planners.py and uses the exact ActionPlanner callable signature. It is a development fixture. Its baseline returns no actions. Its optimised-labelled test branch suppresses a reachable burning cell when an available unit has at least one resource unit and is outside cooldown. It assigns a burning target to at most one unit per tick. It does not implement routing, refill planning or resource optimisation. The mock does not represent Member 3's work.

Start the explicitly labelled mock server from the project root:

    .\.venv\Scripts\python.exe -m uvicorn api.mock_planners:create_mock_app --factory --host 127.0.0.1 --port 8000

In a second PowerShell terminal:

    $base = 'http://127.0.0.1:8000'
    $create = '{"scenario_id":"synthetic_flat","ignition_points":[[32,32]],"duration_steps":4,"seed":7,"strategy":"optimised"}'
    $run = Invoke-RestMethod -Method Post -Uri "$base/api/simulations" -ContentType 'application/json' -Body $create
    $run.planner_config
    $step = '{"expected_step":0}'
    $next = Invoke-RestMethod -Method Post -Uri "$base/api/simulations/$($run.simulation_id)/step" -ContentType 'application/json' -Body $step
    $next.state.metrics
    $compare = '{"scenarios":[{"scenario_id":"synthetic_flat","ignition_points":[[32,32]],"duration_steps":4}],"seeds":[7,19]}'
    $result = Invoke-RestMethod -Method Post -Uri "$base/api/compare" -ContentType 'application/json' -Body $compare
    $result.pairs | Select-Object planner_config, seed, baseline, optimised

Simulation responses and each comparison pair contain planner_config equal to synthetic-mock-v1. The regular api.main:app remains unconfigured and returns 503 for autonomous steps and comparisons. The new planner_config field is optional and null for an unlabelled configuration. This additive response field should be communicated to Member 4.

A local four-step test using the mock with the flat synthetic preset produced baseline and optimised-labelled burned areas of 4 and 1 hectares for seed 7, and 9 and 1 hectares for seed 19. All four runs reached the time limit. The comparison only exercises this mock and its no-action baseline. It does not establish the performance of Member 3's planner or real firefighting.

## Member 3 handoff

Member 3 should supply a builder taking (seed, strategy) and returning a fresh callable with this signature:

    plan_actions(simulation_state, risk_map, agents, strategy) -> list[AgentAction]

Use api.integration.create_team_app(planner_builder, predictor_builder=None, planner_config_id="member3-version") to construct an application. Set predictor_config_id when a trained predictor is connected. The planner receives detached snapshots, including refill_depots, containment_timers and held_fire_intensity. Return valid actions and do not mutate engine state. The engine validates recommendations and is the sole authority applying them. The planner must be deterministic for a given state and seed if paired experiments are to be reproducible.

Before accepting the real module, run the contract tests on multiple units, shared depot stock, cooldowns, temporarily held fire, unreachable targets and invalid recommendations. Verify it returns both strategies under the same environment, resources, predictor and paired seeds. Benchmark the real baseline and optimised planner separately from mock results, recording planner and predictor versions, all scenario parameters and regressions.
