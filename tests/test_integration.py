import pytest
from pydantic import ValidationError

from api.schemas import CreateSimulationRequest, StepRequest
from shared.contracts import SimulationState
from shared.example_state import mock_state


def test_synthetic_state_json_round_trip():
    state = mock_state()
    encoded = state.model_dump(mode="json")
    assert encoded["cell_states"][32][32] == 1
    assert encoded["agents"][0]["position"] == [31, 32]
    assert SimulationState.model_validate(encoded) == state


def test_rejects_incorrect_environment_shape():
    encoded = mock_state().model_dump(mode="json")
    encoded["environment"]["elevation_m"].pop()
    with pytest.raises(ValidationError, match="elevation_m must be 64 by 64"):
        SimulationState.model_validate(encoded)


def test_rejects_out_of_bounds_ignition():
    with pytest.raises(ValidationError):
        CreateSimulationRequest(scenario_id="synthetic", ignition_points=[[64, 0]],
                                duration_steps=20, seed=7, strategy="baseline")


def test_keeps_explicit_empty_actions_distinct_from_planner_default():
    assert StepRequest(expected_step=0).actions is None
    assert StepRequest(expected_step=0, actions=[]).actions == []

def test_fallback_risk_matches_current_engine_without_advancing():
    import numpy as np

    from engine.risk import predict_risk
    from engine.scenarios import create_scenario

    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=3)
    before = engine.snapshot()
    result = predict_risk(engine)
    values = np.asarray(result.risk_map)
    assert values.shape == (64, 64)
    assert np.all((values >= 0) & (values <= 1))
    np.testing.assert_allclose(values, engine.ignition_probabilities())
    assert values[32, 32] == 0 and values[32, 33] > 0
    assert result.metadata.source == "heuristic"
    assert "untrained" in result.metadata.meaning
    assert result.metadata.horizon_steps == 1
    assert result.fallback_reason == "No trained predictor configured"
    assert engine.snapshot() == before


def test_trained_predictor_receives_isolated_snapshots_and_numpy_output():
    import numpy as np

    from engine.risk import predict_risk
    from engine.scenarios import create_scenario

    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=3)
    before = engine.snapshot()

    def model(environment_data, simulation_state):
        assert environment_data.wind_direction_deg == simulation_state.environment.wind_direction_deg
        environment_data.wind_speed_mps = 99
        simulation_state.cell_states[32][32] = 0
        output = np.zeros((64, 64))
        output[32, 33] = 0.75
        return output

    result = predict_risk(engine, model)
    assert result.metadata.source == "trained"
    assert result.risk_map[32][33] == 0.75
    assert result.fallback_reason is None
    assert engine.snapshot() == before


@pytest.mark.parametrize("invalid", [
    [[0.1]],
    [[float("nan")] * 64 for _ in range(64)],
    [[1.1] * 64 for _ in range(64)],
    [[0.1] * 64 for _ in range(64)],
])
def test_invalid_model_output_falls_back(invalid):
    from engine.risk import predict_risk
    from engine.scenarios import create_scenario

    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=3)
    result = predict_risk(engine, lambda environment_data, simulation_state: invalid)
    assert result.metadata.source == "heuristic"
    assert result.fallback_reason.startswith("ValueError:")
    assert result.risk_map[32][33] > 0


def test_failed_predictor_falls_back_and_terminal_run_skips_model():
    from engine.risk import predict_risk
    from engine.scenarios import create_scenario

    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=1)

    def broken(environment_data, simulation_state):
        raise RuntimeError("model unavailable")

    result = predict_risk(engine, broken)
    assert result.metadata.source == "heuristic"
    assert "model unavailable" in result.fallback_reason
    engine.step()
    terminal = predict_risk(engine, broken)
    assert terminal.fallback_reason == "Simulation is terminal"
    assert not any(map(any, terminal.risk_map))

@pytest.mark.parametrize("strategy", ["baseline", "optimised"])
def test_planner_integration_uses_detached_inputs_and_engine_applies_action(strategy):
    from engine.planning import advance_with_planner
    from engine.scenarios import create_scenario
    from shared.contracts import Strategy

    engine = create_scenario("synthetic_flat", [(32, 32), (40, 40)], seed=7, duration_steps=3)
    original = engine.snapshot()

    def planner(simulation_state, risk_map, agents, strategy_value):
        assert strategy_value == Strategy(strategy)
        assert simulation_state == original
        assert risk_map[32][33] > 0
        simulation_state.agents[0].resource_remaining = 0
        simulation_state.cell_states[32][32] = 2
        agents[0].position = (0, 0)
        risk_map[32][33] = 0
        assert engine.snapshot() == original
        return [{
            "agent_id": 1, "action_type": "suppress", "target": [32, 32],
            "resource_amount": 1, "reason": "Protect adjacent fire cell",
        }]

    result = advance_with_planner(engine, planner, strategy)
    assert result.state.step == 1
    assert result.state.agents[0].resource_remaining == 3
    assert result.state.cell_states[32][32] == 3
    assert result.risk.risk_map[32][33] > 0
    assert result.risk.metadata.source == "heuristic"
    assert result.recommendations[0].target == (32, 32)
    assert not result.rejected_actions
    assert engine.snapshot() == result.state


def test_planner_recommendations_are_subject_to_engine_validation():
    from engine.planning import advance_with_planner
    from engine.scenarios import create_scenario

    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=3)
    def planner(simulation_state, risk_map, agents, strategy):
        return [{"agent_id": 1, "action_type": "suppress", "target": [32, 32],
                 "resource_amount": 20, "reason": "Invalid excess"}]

    result = advance_with_planner(engine, planner, "optimised")
    assert result.rejected_actions[0].reason == "insufficient onboard resources"
    assert result.state.agents[0].resource_remaining == 4
    assert result.state.metrics.resource_consumed == 0
    assert result.state.step == 1


@pytest.mark.parametrize("output", [None, {}, [{"agent_id": 1}], "invalid"])
def test_invalid_planner_output_does_not_advance_engine(output):
    from engine.planning import PlanningError, advance_with_planner
    from engine.scenarios import create_scenario

    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=3)
    original = engine.snapshot()
    with pytest.raises(PlanningError):
        advance_with_planner(engine, lambda *args: output, "baseline")
    assert engine.snapshot() == original
    clean = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=3)
    assert engine.step() == clean.step()


def test_planner_failure_and_terminal_state_do_not_advance_engine():
    from engine.planning import PlanningError, advance_with_planner
    from engine.scenarios import create_scenario

    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=1)

    def broken(*args):
        raise ValueError("planner unavailable")

    with pytest.raises(PlanningError, match="planner unavailable"):
        advance_with_planner(engine, broken, "baseline")
    assert engine.snapshot().step == 0
    engine.step()
    with pytest.raises(RuntimeError, match="terminal"):
        advance_with_planner(engine, broken, "baseline")


def test_planner_receives_trained_model_risk_map():
    import numpy as np

    from engine.planning import advance_with_planner
    from engine.scenarios import create_scenario

    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=2)
    def predictor(environment_data, simulation_state):
        risk = np.zeros((64, 64))
        risk[31, 33] = 0.6
        return risk

    def planner(simulation_state, risk_map, agents, strategy):
        assert risk_map[31][33] == 0.6
        return []

    result = advance_with_planner(engine, planner, "baseline", predictor)
    assert result.risk.metadata.source == "trained"
    assert result.state.step == 1

def test_benchmark_pairs_scenarios_and_seeds_with_identical_conditions():
    from api.schemas import CompareRequest
    from engine.benchmark import compare
    from shared.contracts import Strategy

    request = CompareRequest.model_validate({
        "scenarios": [
            {"scenario_id": "synthetic_flat", "ignition_points": [[32, 32]], "duration_steps": 4},
            {"scenario_id": "synthetic_ridge", "ignition_points": [[12, 12], [50, 50]],
             "duration_steps": 4, "weather_changes": [
                 {"step": 1, "weather": {"temperature_c": 35, "humidity_pct": 20,
                                          "wind_speed_mps": 8, "wind_direction_deg": 90}}
             ]},
        ],
        "seeds": [7, 19],
    })
    first_states = {}
    instances = []

    def factory(scenario, seed, strategy):
        instances.append((scenario.scenario_id, seed, strategy))
        def planner(state, risk_map, agents, selected):
            assert selected == strategy
            if state.step == 0:
                first_states[(scenario.scenario_id, seed, strategy)] = state.model_dump()
            return []
        return planner

    result = compare(request, factory)
    assert len(result.pairs) == 4
    assert len(instances) == 8
    for pair in result.pairs:
        assert first_states[(pair.scenario_id, pair.seed, Strategy.BASELINE)] == first_states[
            (pair.scenario_id, pair.seed, Strategy.OPTIMISED)]
        assert pair.baseline == pair.optimised
        assert pair.data_source == "synthetic"
        assert pair.burned_area_improvement_pct == 0
        assert pair.containment_time_improvement_pct is None
        assert pair.resource_improvement_pct is None
        assert pair.travel_improvement_pct is None
    assert result == compare(request, factory)


def test_benchmark_signed_metrics_and_containment_time_limit():
    from api.schemas import CompareRequest
    from engine.benchmark import compare

    request = CompareRequest.model_validate({
        "scenarios": [{"scenario_id": "synthetic_flat", "ignition_points": [[32, 32]],
                       "duration_steps": 1}],
        "seeds": [7],
    })
    def factory(scenario, seed, strategy):
        def planner(state, risk_map, agents, selected):
            if selected.value == "optimised":
                return [{"agent_id": 1, "action_type": "suppress", "target": [32, 32],
                         "resource_amount": 1, "reason": "test policy"}]
            return []
        return planner

    pair = compare(request, factory).pairs[0]
    assert pair.baseline.status == "time_limit"
    assert pair.optimised.status == "time_limit"
    assert pair.optimised.containment_time_minutes is None
    assert pair.containment_time_improvement_pct is None
    assert pair.resource_improvement_pct is None
    assert pair.optimised.resource_consumed == 1


def test_benchmark_reports_negative_improvement_and_rejects_invalid_actions():
    from api.schemas import CompareRequest
    from engine.benchmark import compare

    request = CompareRequest.model_validate({
        "scenarios": [{"scenario_id": "synthetic_flat", "ignition_points": [[32, 32]],
                       "duration_steps": 1}],
        "seeds": [7],
    })
    def factory(scenario, seed, strategy):
        def planner(state, risk_map, agents, selected):
            target = [32, 32] if selected.value == "baseline" else [31, 32]
            return [{"agent_id": 1, "action_type": "suppress", "target": target,
                     "resource_amount": 1, "reason": "test policy"}]
        return planner
    pair = compare(request, factory).pairs[0]
    assert pair.burned_area_improvement_pct == 0
    assert pair.baseline.status == "time_limit"
    assert pair.optimised.status == "time_limit"

    def invalid_factory(scenario, seed, strategy):
        return lambda *args: [{"agent_id": 1, "action_type": "suppress", "target": [32, 32],
                              "resource_amount": 99, "reason": "invalid"}]
    with pytest.raises(ValueError, match="rejected actions"):
        compare(request, invalid_factory)

def test_benchmark_retains_measured_regression():
    from api.schemas import CompareRequest
    from engine.benchmark import compare

    request = CompareRequest.model_validate({
        "scenarios": [{"scenario_id": "synthetic_flat", "ignition_points": [[32, 32]],
                       "duration_steps": 4}], "seeds": [19],
    })
    def factory(scenario, seed, strategy):
        def planner(state, risk_map, agents, selected):
            if selected.value == "baseline" and state.step == 0:
                return [{"agent_id": 1, "action_type": "suppress", "target": [32, 32],
                         "resource_amount": 1, "reason": "test policy"}]
            return []
        return planner

    pair = compare(request, factory).pairs[0]
    assert pair.baseline.total_unique_burned_ha == 3
    assert pair.optimised.total_unique_burned_ha > 1
    assert pair.burned_area_improvement_pct < 0

@pytest.fixture
def api_client():
    from fastapi.testclient import TestClient
    from api.main import create_app

    with TestClient(create_app()) as client:
        yield client


def _create_api_run(client, **overrides):
    payload = {"scenario_id": "synthetic_flat", "ignition_points": [[32, 32]],
               "duration_steps": 4, "seed": 7, "strategy": "baseline"}
    payload.update(overrides)
    return client.post("/api/simulations", json=payload)


def test_api_create_get_step_metrics_reset_and_replay(api_client):
    created = _create_api_run(api_client)
    assert created.status_code == 201
    initial = created.json()
    simulation_id = initial["simulation_id"]
    url = f"/api/simulations/{simulation_id}"
    assert initial["data_source"] == "synthetic"
    assert initial["risk_metadata"]["source"] == "heuristic"
    assert len(initial["risk_map"]) == len(initial["risk_map"][0]) == 64
    assert api_client.get(url).json() == initial
    assert api_client.post(url + "/step", json={"expected_step": 0}).status_code == 503

    first = api_client.post(url + "/step", json={"expected_step": 0, "actions": []})
    assert first.status_code == 200 and first.json()["state"]["step"] == 1
    assert api_client.post(url + "/step", json={"expected_step": 0, "actions": []}).status_code == 409
    metrics = api_client.get(url + "/metrics")
    assert metrics.status_code == 200
    assert metrics.json()["metrics"] == first.json()["state"]["metrics"]
    reset = api_client.post(url + "/reset")
    assert reset.status_code == 200 and reset.json()["state"] == initial["state"]
    assert api_client.post(url + "/step", json={"expected_step": 0, "actions": []}).status_code == 404
    new_url = "/api/simulations/" + reset.json()["simulation_id"]
    replay = api_client.post(new_url + "/step", json={"expected_step": 0, "actions": []})
    assert replay.json()["state"] == first.json()["state"]


def test_api_rejections_terminal_and_missing_run(api_client):
    created = _create_api_run(api_client, duration_steps=1).json()
    url = "/api/simulations/" + created["simulation_id"]
    rejected = api_client.post(url + "/step", json={"expected_step": 0, "actions": [{
        "agent_id": 1, "action_type": "suppress", "target": [32, 32],
        "resource_amount": 99, "reason": "test",
    }]})
    assert rejected.status_code == 200
    assert rejected.json()["rejected_actions"][0]["reason"] == "insufficient onboard resources"
    assert rejected.json()["state"]["metrics"]["status"] == "time_limit"
    assert api_client.post(url + "/step", json={"expected_step": 1, "actions": []}).status_code == 409
    for suffix, method in [("", "get"), ("/metrics", "get"), ("/reset", "post"), ("/step", "post")]:
        result = getattr(api_client, method)("/api/simulations/missing" + suffix,
                                             **({"json": {"expected_step": 0}} if suffix == "/step" else {}))
        assert result.status_code == 404


def test_api_rejects_bad_input_and_reports_unconfigured_comparison(api_client):
    assert _create_api_run(api_client, scenario_id="unknown").status_code == 422
    assert _create_api_run(api_client, ignition_points=[[64, 0]]).status_code == 422
    assert _create_api_run(api_client, scenario_id="synthetic_ridge", ignition_points=[[12, 28]]).status_code == 422
    result = api_client.post("/api/compare", json={
        "scenarios": [{"scenario_id": "synthetic_flat", "ignition_points": [[32, 32]], "duration_steps": 1}],
        "seeds": [7],
    })
    assert result.status_code == 503


def test_api_injected_planner_and_compare():
    from fastapi.testclient import TestClient
    from api.main import create_app

    calls = []
    def factory(scenario, seed, strategy):
        def planner(state, risk, agents, selected):
            calls.append((state.step, selected.value))
            return []
        return planner

    with TestClient(create_app(planner_factory=factory)) as client:
        created = _create_api_run(client, strategy="optimised").json()
        url = "/api/simulations/" + created["simulation_id"]
        stepped = client.post(url + "/step", json={"expected_step": 0})
        assert stepped.status_code == 200
        assert calls == [(0, "optimised")]
        compared = client.post("/api/compare", json={
            "scenarios": [{"scenario_id": "synthetic_flat", "ignition_points": [[32, 32]], "duration_steps": 1}],
            "seeds": [7, 19],
        })
        assert compared.status_code == 200
        assert len(compared.json()["pairs"]) == 2
        assert compared.json()["pairs"][0]["baseline"] == compared.json()["pairs"][0]["optimised"]


def test_api_serializes_concurrent_step_requests():
    from concurrent.futures import ThreadPoolExecutor
    from fastapi.testclient import TestClient
    from api.main import create_app

    with TestClient(create_app()) as client:
        simulation_id = _create_api_run(client).json()["simulation_id"]
        url = f"/api/simulations/{simulation_id}/step"
        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(lambda _: client.post(url, json={"expected_step": 0, "actions": []}), range(2)))
        assert sorted(response.status_code for response in responses) == [200, 409]
        assert client.get(f"/api/simulations/{simulation_id}/metrics").json()["step"] == 1

def test_api_planner_failure_keeps_state_and_reset_recreates_planner():
    from fastapi.testclient import TestClient
    from api.main import create_app

    created_instances = []
    def factory(scenario, seed, strategy):
        created_instances.append(len(created_instances))
        def planner(state, risk, agents, selected):
            raise RuntimeError("test planner failure")
        return planner

    with TestClient(create_app(planner_factory=factory)) as client:
        created = _create_api_run(client).json()
        url = "/api/simulations/" + created["simulation_id"]
        assert client.post(url + "/step", json={"expected_step": 0}).status_code == 503
        assert client.get(url + "/metrics").json()["step"] == 0
        assert client.post(url + "/reset").status_code == 200
        assert len(created_instances) == 2


def test_api_explicit_action_and_model_integration():
    import numpy as np
    from fastapi.testclient import TestClient
    from api.main import create_app

    def predictor_factory(scenario, seed, strategy):
        def predictor(environment, state):
            result = np.zeros((64, 64))
            if state.cell_states[32][33] == 0:
                result[32, 33] = 0.7
            return result
        return predictor

    with TestClient(create_app(predictor_factory=predictor_factory)) as client:
        created = _create_api_run(client).json()
        assert created["risk_metadata"]["source"] == "trained"
        assert created["risk_map"][32][33] == 0.7
        url = "/api/simulations/" + created["simulation_id"]
        response = client.post(url + "/step", json={"expected_step": 0, "actions": [{
            "agent_id": 1, "action_type": "suppress", "target": [32, 32],
            "resource_amount": 1, "reason": "Synthetic demo",
        }]})
        assert response.status_code == 200
        assert response.json()["state"]["metrics"]["status"] == "running"
        assert response.json()["state"]["metrics"]["resource_consumed"] == 1

def test_full_api_lifecycle_matches_paired_benchmark_with_weather_and_planner():
    from fastapi.testclient import TestClient
    from api.main import create_app

    def planner_factory(scenario, seed, strategy):
        def planner(state, risk_map, agents, selected):
            if selected.value == "optimised" and state.step == 0:
                return [{"agent_id": 1, "action_type": "suppress", "target": [32, 32],
                         "resource_amount": 1, "reason": "Synthetic integration exercise"}]
            return []
        return planner

    scenario = {
        "scenario_id": "synthetic_flat", "ignition_points": [[32, 32], [40, 40]],
        "duration_steps": 3, "weather_changes": [{
            "step": 1, "weather": {"temperature_c": 35, "humidity_pct": 20,
                                   "wind_speed_mps": 8, "wind_direction_deg": 90}
        }],
    }
    with TestClient(create_app(planner_factory=planner_factory)) as client:
        comparison = client.post("/api/compare", json={"scenarios": [scenario], "seeds": [7, 19]})
        assert comparison.status_code == 200
        pairs = comparison.json()["pairs"]
        assert len(pairs) == 2
        for pair in pairs:
            for strategy in ("baseline", "optimised"):
                created = client.post("/api/simulations", json={
                    **scenario, "seed": pair["seed"], "strategy": strategy,
                })
                assert created.status_code == 201
                state = created.json()
                url = "/api/simulations/" + state["simulation_id"]
                while state["state"]["metrics"]["status"] == "running":
                    response = client.post(url + "/step", json={"expected_step": state["state"]["step"]})
                    assert response.status_code == 200
                    state = response.json()
                    if state["state"]["step"] == 1:
                        assert state["state"]["environment"]["wind_direction_deg"] == 90
                    assert not state["rejected_actions"]
                assert state["state"]["metrics"] == pair[strategy]
                assert client.get(url + "/metrics").json()["metrics"] == pair[strategy]
                assert client.post(url + "/reset").json()["state"]["step"] == 0

def test_api_reuses_risk_for_reads_and_planning_and_refreshes_on_reset():
    import numpy as np
    from fastapi.testclient import TestClient
    from api.main import create_app

    calls = []
    observed = []
    def predictor_factory(scenario, seed, strategy):
        def predictor(environment, state):
            calls.append(state.step)
            risk = np.zeros((64, 64))
            risk[31, 33] = len(calls) / 10
            return risk
        return predictor

    def planner_factory(scenario, seed, strategy):
        def planner(state, risk, agents, selected):
            observed.append(risk[31][33])
            return []
        return planner

    with TestClient(create_app(planner_factory, predictor_factory)) as client:
        created = _create_api_run(client).json()
        url = "/api/simulations/" + created["simulation_id"]
        assert created["risk_map"][31][33] == 0.1
        assert client.get(url).json()["risk_map"][31][33] == 0.1
        stepped = client.post(url + "/step", json={"expected_step": 0}).json()
        assert observed == [0.1]
        assert stepped["risk_map"][31][33] == 0.2
        assert calls == [0, 1]
        assert client.post(url + "/reset").json()["risk_map"][31][33] == 0.3
        assert calls == [0, 1, 0]

def test_ensemble_forecast_matches_individual_engine_runs_and_is_reproducible():
    import numpy as np
    from api.schemas import ScenarioRequest
    from engine.forecast import forecast
    from engine.scenarios import create_scenario
    from shared.contracts import CellState, RunStatus

    scenario = ScenarioRequest.model_validate({
        "scenario_id": "synthetic_ridge", "ignition_points": [[12, 12], [50, 50]],
        "duration_steps": 4, "weather_changes": [{
            "step": 1, "weather": {"temperature_c": 35, "humidity_pct": 20,
                                    "wind_speed_mps": 8, "wind_direction_deg": 90},
        }],
    })
    seeds = [7, 19, 23]
    result = forecast(scenario, seeds)
    assert result == forecast(scenario, seeds)
    counts = np.zeros((64, 64))
    areas = []
    for seed in seeds:
        engine = create_scenario(scenario.scenario_id, scenario.ignition_points, seed=seed,
                                 duration_steps=scenario.duration_steps,
                                 weather_schedule={item.step: item.weather for item in scenario.weather_changes})
        state = engine.snapshot()
        reached = np.asarray(state.cell_states) == CellState.BURNING
        while state.metrics.status == RunStatus.RUNNING:
            state = engine.step()
            reached |= np.asarray(state.cell_states) == CellState.BURNING
        counts += reached
        areas.append(state.metrics.total_unique_burned_ha)
    np.testing.assert_allclose(result.reach_probability, counts / len(seeds))
    assert result.burned_area_ha == tuple(areas)
    assert result.reach_probability[12][12] == result.reach_probability[50][50] == 1
    assert result.reach_probability[12][28] == 0
    assert result.contained_runs + result.time_limited_runs == len(seeds)
    assert 0 <= np.asarray(result.standard_error).max() <= 0.5 / np.sqrt(len(seeds))


@pytest.mark.parametrize("seeds", [[], [7, 7], [-1], [True]])
def test_ensemble_rejects_bad_seeds(seeds):
    from api.schemas import ScenarioRequest
    from engine.forecast import forecast

    scenario = ScenarioRequest(scenario_id="synthetic_flat", ignition_points=[(32, 32)], duration_steps=2)
    with pytest.raises(ValueError, match="seeds"):
        forecast(scenario, seeds)

def test_forecast_api_exposes_bounded_synthetic_ensemble():
    from fastapi.testclient import TestClient
    from api.main import create_app

    payload = {
        "scenario": {"scenario_id": "synthetic_flat", "ignition_points": [[32, 32]],
                     "duration_steps": 4},
        "seeds": [7, 19],
    }
    with TestClient(create_app()) as client:
        response = client.post("/api/forecast", json=payload)
        assert response.status_code == 200
        result = response.json()
        assert result["data_source"] == "synthetic"
        assert result["burned_area_ha"] == [4, 9]
        assert result["time_limited_runs"] == 2
        assert result["reach_probability"][32][32] == 1
        assert len(result["standard_error"]) == 64
        payload["seeds"] = [7, 7]
        assert client.post("/api/forecast", json=payload).status_code == 422

def test_planner_snapshot_exposes_current_depot_and_containment_timing():
    from engine.planning import advance_with_planner
    from engine.scenarios import create_scenario

    engine = create_scenario("synthetic_flat", [(32, 32), (40, 40)], seed=7, duration_steps=6)
    initial = engine.snapshot()
    assert initial.refill_depots[0].position == (31, 32)
    assert initial.refill_depots[0].remaining_stock == 3
    assert initial.containment_timers == []

    def suppress(state, risk, agents, strategy):
        state.refill_depots[0].remaining_stock = 0
        return [{"agent_id": 1, "action_type": "suppress", "target": [32, 32],
                 "resource_amount": 1, "reason": "Contain nearby fire"}]

    result = advance_with_planner(engine, suppress, "baseline")
    assert result.state.refill_depots[0].remaining_stock == 3
    timer = result.state.containment_timers[0]
    assert (timer.position, timer.release_step, timer.remaining_steps) == ((32, 32), 2, 1)
    serialized = result.state.model_dump(mode="json")
    assert serialized["containment_timers"] == [
        {"position": [32, 32], "release_step": 2, "remaining_steps": 1, "held_fire_intensity": 0.5}
    ]

    def observe(state, risk, agents, strategy):
        assert state.containment_timers[0].remaining_steps == 1
        state.containment_timers[0].remaining_steps = 99
        return []

    after_expiry = advance_with_planner(engine, observe, "optimised").state
    assert after_expiry.containment_timers == []
    assert after_expiry.cell_states[32][32] == 1
def test_depot_stock_and_timers_are_exposed_through_api_and_reset():
    from fastapi.testclient import TestClient
    from api.main import create_app

    with TestClient(create_app()) as client:
        created = _create_api_run(client, ignition_points=[[32, 32], [40, 40]], duration_steps=6).json()
        url = "/api/simulations/" + created["simulation_id"]
        assert created["state"]["refill_depots"] == [{"position": [31, 32], "remaining_stock": 3}]
        payload = {"expected_step": 0, "actions": [{
            "agent_id": 1, "action_type": "suppress", "target": [32, 32],
            "resource_amount": 1, "reason": "test",
        }]}
        state = client.post(url + "/step", json=payload).json()["state"]
        assert state["containment_timers"] == [
            {"position": [32, 32], "release_step": 2, "remaining_steps": 1, "held_fire_intensity": 0.5}
        ]
        client.post(url + "/step", json={"expected_step": 1, "actions": []})
        refill = {"expected_step": 2, "actions": [{
            "agent_id": 1, "action_type": "refill", "target": [31, 32],
            "resource_amount": 0, "reason": "refill",
        }]}
        state = client.post(url + "/step", json=refill).json()["state"]
        assert state["refill_depots"][0]["remaining_stock"] == 2
        assert state["containment_timers"] == []
        reset = client.post(url + "/reset").json()["state"]
        assert reset["refill_depots"][0]["remaining_stock"] == 3
        assert reset["containment_timers"] == []


def test_legacy_snapshot_defaults_and_depot_round_trip():
    from shared.contracts import SimulationState
    from shared.example_state import mock_state
    from engine.spread import SpreadEngine

    data = mock_state().model_dump(mode="json")
    data.pop("refill_depots")
    data.pop("containment_timers")
    legacy = SimulationState.model_validate(data)
    assert legacy.refill_depots == [] and legacy.containment_timers == []
    data["refill_depots"] = [{"position": [31, 32], "remaining_stock": 2}]
    state = SimulationState.model_validate(data)
    assert SpreadEngine(state, 7).snapshot().refill_depots == state.refill_depots



def test_processed_dataset_contract_offline_and_validation(tmp_path):
    import json
    from pydantic import ValidationError
    from engine.datasets import ProcessedDataset, DatasetScenario, create_dataset_engine, load_processed_dataset
    from shared.example_state import mock_state

    units = {"elevation_m": "m", "slope_deg": "degree", "vegetation_density": "fraction",
             "fuel_moisture": "fraction", "temperature_c": "degC", "humidity_pct": "percent",
             "wind_speed_mps": "m/s", "wind_direction_deg": "degree_from_north_meteorological"}
    payload = {"provenance": {"category": "synthetic", "dataset_id": "contract-fixture",
                               "version": "1", "description": "Generated synthetic fixture"},
               "units": units, "environment": mock_state().environment.model_dump(mode="json")}
    path = tmp_path / "synthetic.json"
    path.write_text(json.dumps(payload), encoding="utf-8")
    dataset = load_processed_dataset(path)
    run = create_dataset_engine(dataset, DatasetScenario(ignition_points=[(32, 32)],
                                                         duration_steps=3, seed=7))
    assert run.provenance.category == "synthetic"
    assert run.engine.snapshot().metrics.active_fire_ha == 1
    assert run.engine.step().step == 1
    invalid = json.loads(json.dumps(payload))
    invalid["units"]["elevation_m"] = "feet"
    with pytest.raises(ValidationError):
        ProcessedDataset.model_validate(invalid)
    invalid = json.loads(json.dumps(payload))
    invalid["environment"]["elevation_m"][0][0] = None
    with pytest.raises(ValidationError):
        ProcessedDataset.model_validate(invalid)
    invalid = json.loads(json.dumps(payload))
    invalid["environment"]["elevation_m"].pop()
    with pytest.raises(ValidationError):
        ProcessedDataset.model_validate(invalid)


def test_comparison_identifies_scenario_and_uses_same_predictor_factory_configuration():
    import numpy as np
    from api.schemas import CompareRequest
    from engine.benchmark import compare
    seen = []
    def planner_factory(scenario, seed, strategy):
        return lambda *args: []
    def predictor_factory(scenario, seed, strategy):
        seen.append((seed, strategy))
        return lambda environment, state: np.zeros((64, 64))

    request = CompareRequest.model_validate({"scenarios": [
        {"scenario_id": "synthetic_flat", "ignition_points": [[32, 32]], "duration_steps": 1},
        {"scenario_id": "synthetic_flat", "ignition_points": [[40, 40]], "duration_steps": 1},
    ], "seeds": [7]})
    result = compare(request, planner_factory, predictor_factory, predictor_config_id="synthetic-mock:v1")
    assert [pair.scenario_index for pair in result.pairs] == [0, 1]
    assert result.pairs[1].scenario_config.ignition_points == [(40, 40)]
    assert all(strategy.value == "baseline" for _, strategy in seen)
    assert result.pairs[0].predictor_config == "synthetic-mock:v1"


def test_api_rejects_unbounded_work_and_old_id_after_reset():
    from fastapi.testclient import TestClient
    from api.main import create_app

    with TestClient(create_app()) as client:
        created = _create_api_run(client).json()
        old_url = "/api/simulations/" + created["simulation_id"]
        reset = client.post(old_url + "/reset").json()
        assert reset["simulation_id"] != created["simulation_id"]
        assert client.post(old_url + "/step", json={"expected_step": 0, "actions": []}).status_code == 404
        new_url = "/api/simulations/" + reset["simulation_id"]
        assert client.post(new_url + "/step", json={"expected_step": 0, "actions": []}).status_code == 200
        scenario = {"scenario_id": "synthetic_flat", "ignition_points": [[32, 32]], "duration_steps": 81}
        assert client.post("/api/forecast", json={"scenario": scenario, "seeds": [7]}).status_code == 422
        assert client.post("/api/compare", json={"scenarios": [scenario], "seeds": [7]}).status_code == 422


def test_team_adapters_connect_labelled_mock_components():
    import numpy as np
    from fastapi.testclient import TestClient
    from api.integration import create_team_app

    calls = []
    def mock_planner_builder(seed, strategy):
        calls.append(("planner", seed, strategy.value))
        return lambda state, risk, agents, chosen: []
    def mock_predictor_builder(seed):
        calls.append(("predictor", seed))
        return lambda environment, state: np.zeros((64, 64))
    with TestClient(create_team_app(mock_planner_builder, mock_predictor_builder)) as client:
        created = _create_api_run(client).json()
        assert created["risk_metadata"]["source"] == "trained"
        url = "/api/simulations/" + created["simulation_id"]
        assert client.post(url + "/step", json={"expected_step": 0}).status_code == 200
        assert calls == [("planner", 7, "baseline"), ("predictor", 7)]


def _processed_synthetic_scenario():
    from engine.datasets import synthetic_processed_fixture
    from shared.example_state import mock_state

    dataset = synthetic_processed_fixture().model_dump(mode="json")
    dataset["environment"]["burnable_mask"][10][10] = False
    dataset["environment"]["elevation_m"][32][33] = 1210.0
    return {
        "scenario_id": "processed-synthetic-demo",
        "processed_dataset": dataset,
        "ignition_points": [[32, 32], [40, 40]],
        "duration_steps": 3,
        "agents": [agent.model_dump(mode="json") for agent in mock_state().agents],
        "refill_depots": [{"position": [31, 32], "remaining_stock": 3}],
        "weather_changes": [{
            "step": 1, "weather": {"temperature_c": 35, "humidity_pct": 20,
                                    "wind_speed_mps": 8, "wind_direction_deg": 90},
        }],
    }


def test_processed_dataset_end_to_end_api_comparison_forecast_and_reset():
    from fastapi.testclient import TestClient
    from api.main import create_app

    initial_inputs = []
    def planner_factory(scenario, seed, strategy):
        def planner(state, risk, agents, selected):
            if state.step == 0:
                initial_inputs.append((seed, strategy, state.model_dump(mode="json")))
            return []
        return planner

    scenario = _processed_synthetic_scenario()
    with TestClient(create_app(planner_factory=planner_factory)) as client:
        created_response = client.post("/api/simulations", json={
            **scenario, "seed": 7, "strategy": "baseline",
        })
        assert created_response.status_code == 201
        initial = created_response.json()
        assert initial["data_source"] == "synthetic"
        assert initial["dataset_provenance"]["dataset_id"] == "synthetic-processed-fixture"
        assert len(initial["dataset_digest"]) == 64
        assert initial["state"]["cell_states"][10][10] == 4
        assert initial["state"]["remaining_fuel"][10][10] == 0
        assert initial["state"]["environment"]["elevation_m"][32][33] == 1210
        assert initial["state"]["refill_depots"][0]["remaining_stock"] == 3
        url = "/api/simulations/" + initial["simulation_id"]
        first = client.post(url + "/step", json={"expected_step": 0})
        assert first.status_code == 200
        assert first.json()["state"]["environment"]["wind_direction_deg"] == 90
        reset = client.post(url + "/reset")
        assert reset.status_code == 200
        assert reset.json()["dataset_digest"] == initial["dataset_digest"]
        assert reset.json()["state"] == initial["state"]
        replay_url = "/api/simulations/" + reset.json()["simulation_id"]
        assert client.post(replay_url + "/step", json={"expected_step": 0}).json()["state"] == first.json()["state"]

        initial_inputs.clear()
        compared = client.post("/api/compare", json={"scenarios": [scenario], "seeds": [7, 19]})
        assert compared.status_code == 200
        pairs = compared.json()["pairs"]
        assert len(pairs) == 2
        for pair in pairs:
            assert pair["data_source"] == "synthetic"
            assert pair["dataset_provenance"] == initial["dataset_provenance"]
            assert pair["dataset_digest"] == initial["dataset_digest"]
            assert pair["scenario_config"]["processed_dataset"] == scenario["processed_dataset"]
            assert pair["baseline"] == pair["optimised"]
        assert len(initial_inputs) == 4
        assert initial_inputs[0][2] == initial_inputs[1][2]
        assert initial_inputs[2][2] == initial_inputs[3][2]

        forecast = client.post("/api/forecast", json={"scenario": scenario, "seeds": [7, 19]})
        assert forecast.status_code == 200
        assert forecast.json()["dataset_digest"] == initial["dataset_digest"]
        assert forecast.json()["dataset_provenance"] == initial["dataset_provenance"]


@pytest.mark.parametrize("kind", ["shape", "unit", "missing", "ignition", "duplicate_depot"])
def test_processed_dataset_api_rejects_invalid_inputs(kind):
    from fastapi.testclient import TestClient
    from api.main import create_app

    scenario = _processed_synthetic_scenario()
    if kind == "shape":
        scenario["processed_dataset"]["environment"]["elevation_m"].pop()
    elif kind == "unit":
        scenario["processed_dataset"]["units"]["elevation_m"] = "feet"
    elif kind == "missing":
        scenario["processed_dataset"]["environment"]["fuel_moisture"][0][0] = None
    elif kind == "ignition":
        scenario["ignition_points"] = [[10, 10]]
    else:
        scenario["refill_depots"].append({"position": [31, 32], "remaining_stock": 2})

    def no_actions(scenario, seed, strategy):
        return lambda *args: []

    with TestClient(create_app(planner_factory=no_actions)) as client:
        created = client.post("/api/simulations", json={**scenario, "seed": 7, "strategy": "baseline"})
        compared = client.post("/api/compare", json={"scenarios": [scenario], "seeds": [7]})
        forecast = client.post("/api/forecast", json={"scenario": scenario, "seeds": [7]})
        assert created.status_code == 422
        assert compared.status_code == 422
        assert forecast.status_code == 422


def test_processed_dataset_digest_changes_with_data():
    from api.schemas import ScenarioRequest
    from engine.scenario_loader import build_scenario

    original = _processed_synthetic_scenario()
    first = build_scenario(ScenarioRequest.model_validate(original), 7)
    original["processed_dataset"]["environment"]["elevation_m"][0][0] += 1
    second = build_scenario(ScenarioRequest.model_validate(original), 7)
    assert first.dataset_digest != second.dataset_digest
    assert first.dataset_provenance == second.dataset_provenance


def test_mock_planners_use_real_integration_and_engine_applies_actions():
    from api.mock_planners import build_mock_planner
    from engine.planning import advance_with_planner
    from engine.scenarios import create_scenario
    from shared.contracts import Strategy

    baseline = create_scenario("synthetic_flat", [(32, 32), (40, 40)], seed=7, duration_steps=4)
    optimised = create_scenario("synthetic_flat", [(32, 32), (40, 40)], seed=7, duration_steps=4)
    for strategy, engine in [(Strategy.BASELINE, baseline), (Strategy.OPTIMISED, optimised)]:
        state_before = engine.snapshot()
        planner = build_mock_planner(7, strategy)
        result = advance_with_planner(engine, planner, strategy)
        assert state_before.agents[0].resource_remaining == 4
        assert not result.rejected_actions
        if strategy == Strategy.BASELINE:
            assert result.recommendations == ()
            assert result.state.agents[0].resource_remaining == 4
        else:
            assert result.recommendations[0].target == (32, 32)
            assert result.state.cell_states[32][32] == 3
            assert result.state.agents[0].resource_remaining == 3
            assert result.state.containment_timers[0].held_fire_intensity > 0
            next_step = advance_with_planner(engine, planner, strategy)
            assert next_step.recommendations == ()
            assert not next_step.rejected_actions


def test_mock_api_is_explicitly_labelled_and_comparison_is_reproducible():
    from fastapi.testclient import TestClient
    from api.mock_planners import create_mock_app

    with TestClient(create_mock_app()) as client:
        created = _create_api_run(client, strategy="optimised").json()
        assert created["planner_config"] == "synthetic-mock-v1"
        url = "/api/simulations/" + created["simulation_id"]
        result = client.post(url + "/step", json={"expected_step": 0})
        assert result.status_code == 200
        assert result.json()["planner_config"] == "synthetic-mock-v1"
        assert result.json()["state"]["metrics"]["resource_consumed"] == 1
        payload = {
            "scenarios": [{"scenario_id": "synthetic_flat", "ignition_points": [[32, 32]],
                           "duration_steps": 4}],
            "seeds": [7, 19],
        }
        first = client.post("/api/compare", json=payload)
        second = client.post("/api/compare", json=payload)
        assert first.status_code == 200
        assert first.json() == second.json()
        assert len(first.json()["pairs"]) == 2
        assert all(pair["planner_config"] == "synthetic-mock-v1" for pair in first.json()["pairs"])


def test_mock_planner_handles_multiple_units_availability_and_competing_targets():
    from api.mock_planners import build_mock_planner
    from shared.contracts import Strategy
    from shared.example_state import mock_state

    state = mock_state()
    second = state.agents[0].model_copy(update={"agent_id": 2})
    third = state.agents[0].model_copy(update={"agent_id": 3, "available": False})
    state.agents.extend([second, third])
    planner = build_mock_planner(7, Strategy.OPTIMISED)
    result = planner(state, [[0.0] * 64 for _ in range(64)], state.agents, Strategy.OPTIMISED)
    assert len(result) == 1
    assert result[0].agent_id == 1 and result[0].target == (32, 32)
    state.agents[0].resource_remaining = 0
    state.agents[1].cooldown_steps_remaining = 1
    assert planner(state, [[0.0] * 64 for _ in range(64)], state.agents, Strategy.OPTIMISED) == []


def test_default_api_remains_unconfigured_and_mock_strategy_mismatch_fails():
    from fastapi.testclient import TestClient
    from api.main import create_app
    from api.mock_planners import build_mock_planner
    from shared.contracts import Strategy
    from shared.example_state import mock_state

    with TestClient(create_app()) as client:
        run = _create_api_run(client).json()
        assert run["planner_config"] is None
        response = client.post("/api/simulations/" + run["simulation_id"] + "/step",
                               json={"expected_step": 0})
        assert response.status_code == 503
    state = mock_state()
    with pytest.raises(ValueError, match="strategy"):
        build_mock_planner(7, Strategy.BASELINE)(state, [], state.agents, Strategy.OPTIMISED)


def test_mock_planner_comparison_accepts_processed_synthetic_fixture():
    from fastapi.testclient import TestClient
    from api.mock_planners import create_mock_app

    scenario = _processed_synthetic_scenario()
    with TestClient(create_mock_app()) as client:
        response = client.post("/api/compare", json={"scenarios": [scenario], "seeds": [7, 19]})
        assert response.status_code == 200
        for pair in response.json()["pairs"]:
            assert pair["data_source"] == "synthetic"
            assert pair["dataset_provenance"]["dataset_id"] == "synthetic-processed-fixture"
            assert pair["planner_config"] == "synthetic-mock-v1"
            assert pair["baseline"]["resource_consumed"] == 0
            assert pair["optimised"]["resource_consumed"] >= 1


def test_playground_page_and_synthetic_preset_routes():
    from fastapi.testclient import TestClient
    from api.main import create_app

    with TestClient(create_app()) as client:
        page = client.get("/playground")
        assert page.status_code == 200
        assert "Fireline engine playground" in page.text
        assert "/api/simulations/" in page.text
        flat = client.get("/api/playground/presets/synthetic_flat")
        ridge = client.get("/api/playground/presets/synthetic_ridge")
        assert flat.status_code == ridge.status_code == 200
        assert flat.json()["processed_dataset"]["provenance"]["category"] == "synthetic"
        assert ridge.json()["processed_dataset"]["environment"]["burnable_mask"][10][28] is False
        assert ridge.json()["processed_dataset"]["environment"]["burnable_mask"][31][28] is True
        assert ridge.json()["agents"][0]["position"] == [31, 32]
        assert client.get("/api/playground/presets/missing").status_code == 404


def test_playground_real_engine_manual_weather_action_and_reset():
    from fastapi.testclient import TestClient
    from api.main import create_app

    with TestClient(create_app()) as client:
        fixture = client.get("/api/playground/presets/synthetic_ridge").json()
        body = {
            "scenario_id": "synthetic_ridge", "processed_dataset": fixture["processed_dataset"],
            "agents": fixture["agents"], "refill_depots": fixture["refill_depots"],
            "ignition_points": [[32, 32], [40, 40]], "duration_steps": 4,
            "seed": 7, "strategy": "baseline",
        }
        created = client.post("/api/simulations", json=body)
        assert created.status_code == 201
        initial = created.json()
        url = "/api/simulations/" + initial["simulation_id"]
        initial_east = initial["risk_map"][32][33]
        changed = client.post(url + "/weather", json={
            "expected_step": 0,
            "weather": {"temperature_c": 28, "humidity_pct": 40,
                        "wind_speed_mps": 20, "wind_direction_deg": 90},
        })
        assert changed.status_code == 200
        assert changed.json()["state"]["environment"]["wind_direction_deg"] == 90
        assert changed.json()["risk_map"][32][33] < initial_east
        action = {"expected_step": 0, "actions": [{
            "agent_id": 1, "action_type": "suppress", "target": [32, 32],
            "resource_amount": 1, "reason": "manual playground test",
        }]}
        stepped = client.post(url + "/step", json=action)
        assert stepped.status_code == 200
        assert stepped.json()["state"]["cell_states"][32][32] == 3
        assert stepped.json()["state"]["metrics"]["resource_consumed"] == 1
        assert stepped.json()["state"]["containment_timers"][0]["held_fire_intensity"] > 0
        assert client.post(url + "/weather", json={
            "expected_step": 0,
            "weather": {"temperature_c": 28, "humidity_pct": 40,
                        "wind_speed_mps": 4, "wind_direction_deg": 270},
        }).status_code == 409
        reset = client.post(url + "/reset")
        assert reset.status_code == 200
        assert reset.json()["state"] == initial["state"]
        assert reset.json()["dataset_digest"] == initial["dataset_digest"]
        assert client.post(url + "/weather", json={
            "expected_step": 0,
            "weather": {"temperature_c": 28, "humidity_pct": 40,
                        "wind_speed_mps": 4, "wind_direction_deg": 270},
        }).status_code == 404


def test_playground_weather_rejects_invalid_and_terminal_requests():
    from fastapi.testclient import TestClient
    from api.main import create_app

    with TestClient(create_app()) as client:
        created = _create_api_run(client, duration_steps=1).json()
        url = "/api/simulations/" + created["simulation_id"]
        invalid = {"expected_step": 0, "weather": {"temperature_c": 28, "humidity_pct": 101,
                                                    "wind_speed_mps": 4, "wind_direction_deg": 270}}
        assert client.post(url + "/weather", json=invalid).status_code == 422
        assert client.post(url + "/step", json={"expected_step": 0, "actions": []}).status_code == 200
        invalid["expected_step"] = 1
        invalid["weather"]["humidity_pct"] = 40
        assert client.post(url + "/weather", json=invalid).status_code == 409
