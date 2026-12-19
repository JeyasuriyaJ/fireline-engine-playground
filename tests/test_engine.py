import numpy as np
import pytest

from engine.scenarios import create_scenario
from engine.spread import SpreadEngine
from shared.contracts import AgentAction, CellState, RunStatus, Weather
from shared.example_state import mock_state


def test_synchronous_spread_and_unchanged_input():
    initial = mock_state()
    for seed in range(100):
        spread = SpreadEngine(initial, seed)
        first = spread.step()
        burning = np.argwhere(np.asarray(first.cell_states) == CellState.BURNING)
        assert np.all(np.abs(burning - [32, 32]) <= 1)
        if len(burning) > 1:
            break
    else:
        pytest.fail("No new ignition across 100 fixed seeds")
    assert first.step == 1 and first.elapsed_minutes == 10
    assert first.metrics.total_unique_burned_ha == len(burning)
    assert first.metrics.active_fire_ha == len(burning)
    assert first.remaining_fuel[32][32] == pytest.approx(0.4)
    for row, column in burning:
        if (row, column) != (32, 32):
            assert first.remaining_fuel[row][column] == 0.6
            assert first.fire_intensity[row][column] == 0.5
    assert initial == mock_state()


def test_west_wind_favours_east_and_reverses_with_direction():
    initial = mock_state()
    west_wind = SpreadEngine(initial, 0).ignition_probabilities()
    initial.environment.wind_direction_deg = 90
    east_wind = SpreadEngine(initial, 0).ignition_probabilities()
    assert west_wind.shape == (64, 64)
    assert west_wind[32, 33] > west_wind[32, 31] > 0
    assert east_wind[32, 31] == pytest.approx(west_wind[32, 33])
    assert east_wind[32, 33] == pytest.approx(west_wind[32, 31])


def test_dry_warm_and_uphill_conditions_raise_ignition_probability():
    initial = mock_state()
    initial.environment.wind_speed_mps = 0
    initial.environment.fuel_moisture[32][31] = 0.8
    initial.environment.fuel_moisture[32][33] = 0.1
    moisture = SpreadEngine(initial, 0).ignition_probabilities()
    assert moisture[32, 33] > moisture[32, 31]
    initial.environment.temperature_c += 10
    initial.environment.humidity_pct -= 10
    warm = SpreadEngine(initial, 0).ignition_probabilities()
    assert warm[32, 33] > moisture[32, 33]
    initial.environment.elevation_m[32][33] += 15
    initial.environment.slope_deg[32][33] = 20
    uphill = SpreadEngine(initial, 0).ignition_probabilities()
    assert uphill[32, 33] > warm[32, 33]


def test_non_burnable_cell_and_edge_do_not_spread():
    initial = mock_state()
    initial.cell_states[32][32] = CellState.UNBURNED
    initial.fire_intensity[32][32] = 0
    initial.cell_states[0][0] = CellState.BURNING
    initial.fire_intensity[0][0] = 0.5
    initial.environment.burnable_mask[0][1] = False
    initial.cell_states[0][1] = CellState.NON_BURNABLE
    initial.remaining_fuel[0][1] = 0
    engine = SpreadEngine(initial, 0)
    probability = engine.ignition_probabilities()
    assert set(map(tuple, np.argwhere(probability > 0))) == {(1, 0), (1, 1)}
    assert engine.step().cell_states[0][1] == CellState.NON_BURNABLE


def test_burnout_contains_run_without_erasing_unique_area():
    initial = mock_state()
    initial.remaining_fuel[32][32] = 0.1
    initial.environment.fuel_moisture = [[1.0] * 64 for _ in range(64)]
    engine = SpreadEngine(initial, 7)
    state = engine.step()
    assert state.cell_states[32][32] == CellState.BURNED
    assert state.remaining_fuel[32][32] == state.fire_intensity[32][32] == 0
    assert state.metrics.total_unique_burned_ha == 1
    assert state.metrics.active_fire_ha == 0
    assert state.metrics.containment_time_minutes == 10
    assert state.metrics.status == RunStatus.CONTAINED
    with pytest.raises(RuntimeError, match="contained"):
        engine.step()


def test_seed_reproducibility_and_snapshot_isolation():
    initial = mock_state()
    left, right = (SpreadEngine(initial, 12) for _ in range(2))
    for _ in range(3):
        public = left.step()
        assert public == right.step()
        public.environment.fuel_moisture[0][0] = 1
        public.remaining_fuel[0][0] = 0
        assert left.snapshot() == right.snapshot()


def test_rejects_burning_cell_with_no_fuel():
    initial = mock_state()
    initial.remaining_fuel[32][32] = 0
    with pytest.raises(ValueError, match="positive intensity and fuel"):
        SpreadEngine(initial, 0)


def test_two_sources_combine_hazards_without_double_counting():
    initial = mock_state()
    initial.environment.wind_speed_mps = 0
    lower = initial.model_copy(deep=True)
    lower.cell_states[32][32] = CellState.UNBURNED
    lower.fire_intensity[32][32] = 0
    lower.cell_states[34][32] = CellState.BURNING
    lower.fire_intensity[34][32] = 0.5
    both = lower.model_copy(deep=True)
    both.cell_states[32][32] = CellState.BURNING
    both.fire_intensity[32][32] = 0.5
    target = (33, 32)
    p_upper = SpreadEngine(initial, 0).ignition_probabilities()[target]
    p_lower = SpreadEngine(lower, 0).ignition_probabilities()[target]
    p_both = SpreadEngine(both, 0).ignition_probabilities()[target]
    assert p_both == pytest.approx(1 - (1 - p_upper) * (1 - p_lower))



def test_synthetic_ridge_starts_only_the_requested_ignitions():
    engine = create_scenario("synthetic_ridge", [(12, 12), (50, 50)], seed=7, duration_steps=20)
    state = engine.snapshot()
    burning = np.argwhere(np.asarray(state.cell_states) == CellState.BURNING)
    assert burning.tolist() == [[12, 12], [50, 50]]
    assert state.metrics.total_unique_burned_ha == state.metrics.active_fire_ha == 2
    assert state.environment.elevation_m[12][50] > state.environment.elevation_m[12][12]
    assert state.cell_states[12][28] == CellState.NON_BURNABLE
    assert state.remaining_fuel[12][28] == 0
    assert state.cell_states[31][28] == CellState.UNBURNED
    assert state.metrics.remaining_resources == 4
    assert mock_state().cell_states[12][28] == CellState.UNBURNED


@pytest.mark.parametrize(
    ("preset", "points", "reason"),
    [
        ("unknown", [(32, 32)], "unknown scenario"),
        ("synthetic_flat", [], "at least one"),
        ("synthetic_flat", [(12, 12), (12, 12)], "duplicates"),
        ("synthetic_flat", [(64, 0)], "less than 64"),
        ("synthetic_ridge", [(12, 28)], "no burnable fuel"),
    ],
)
def test_scenario_rejects_invalid_ignitions_and_preset(preset, points, reason):
    with pytest.raises(ValueError, match=reason):
        create_scenario(preset, points, seed=7, duration_steps=20)


def test_weather_schedule_controls_tick_and_preserves_paired_draws():
    start = Weather(temperature_c=5, humidity_pct=100, wind_speed_mps=4, wind_direction_deg=270)
    change = Weather(temperature_c=45, humidity_pct=10, wind_speed_mps=10, wind_direction_deg=90)
    scenario = dict(scenario_id="synthetic_flat", ignition_points=[(32, 32)], seed=7, duration_steps=3)
    dynamic = create_scenario(**scenario, weather_schedule={0: start, 1: change})
    static = create_scenario(**scenario, weather_schedule={0: start})
    repeat = create_scenario(**scenario, weather_schedule={0: start, 1: change})

    initial = dynamic.snapshot()
    assert initial.environment.wind_direction_deg == 270
    assert initial.environment.humidity_pct == 100
    np.testing.assert_array_equal(dynamic.ignition_probabilities(), static.ignition_probabilities())

    first = dynamic.step()
    assert first == repeat.step()
    assert first.cell_states == static.step().cell_states
    assert first.environment.wind_direction_deg == 90
    assert first.environment.wind_speed_mps == 10
    assert first.environment.temperature_c == 45
    assert first.environment.humidity_pct == 10
    assert dynamic.ignition_probabilities()[32, 31] > dynamic.ignition_probabilities()[32, 33]
    assert static.ignition_probabilities()[32, 31] < static.ignition_probabilities()[32, 33]
    expected_ignitions = np.random.default_rng(7).random((2, 64, 64))[1] < dynamic.ignition_probabilities()
    second = dynamic.step()
    assert second == repeat.step()
    for row, column in np.argwhere(np.asarray(first.cell_states) == CellState.UNBURNED):
        assert (second.cell_states[row][column] == CellState.BURNING) == expected_ignitions[row, column]
    assert second.environment.wind_direction_deg == 90


def test_time_limit_retains_active_fire_and_rejects_extra_steps():
    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=1)
    state = engine.step()
    assert state.elapsed_minutes == 10
    assert state.metrics.status == RunStatus.TIME_LIMIT
    assert state.metrics.active_fire_ha >= 1
    assert state.metrics.containment_time_minutes is None
    assert not engine.ignition_probabilities().any()
    with pytest.raises(RuntimeError, match="time limit"):
        engine.step()
    assert engine.snapshot() == state


def test_containment_takes_precedence_at_duration_limit():
    initial = mock_state()
    initial.remaining_fuel[32][32] = 0.1
    initial.environment.fuel_moisture = [[1.0] * 64 for _ in range(64)]
    state = SpreadEngine(initial, 7, duration_steps=1).step()
    assert state.metrics.status == RunStatus.CONTAINED
    assert state.metrics.containment_time_minutes == 10


def test_rejects_weather_outside_duration_and_nonpositive_duration():
    weather = Weather(temperature_c=25, humidity_pct=40, wind_speed_mps=0, wind_direction_deg=0)
    with pytest.raises(ValueError, match="within the run"):
        create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=1, weather_schedule={1: weather})
    with pytest.raises(ValueError, match="positive integer"):
        create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=0)


def _action(kind, target, amount=0, agent_id=1):
    return AgentAction(agent_id=agent_id, action_type=kind, target=target,
                       resource_amount=amount, reason="Synthetic intervention test")


def _intervention_run(preset="synthetic_flat"):
    return create_scenario(
        preset, [(12, col) for col in range(10, 21)], seed=7, duration_steps=10,
    )


def test_agent_moves_one_cell_and_off_depot_refill_is_rejected():
    engine = _intervention_run()
    state = engine.step([_action("move", (31, 33))])
    assert state.agents[0].position == (31, 33)
    assert state.metrics.agent_travel_distance_m == 100
    assert not engine.rejected_actions
    state = engine.step([_action("refill", (31, 33))])
    assert engine.rejected_actions[0].reason == "refill requires the agent to be at a depot"
    assert state.agents[0].resource_remaining == 4
    assert state.metrics.agent_travel_distance_m == 100


@pytest.mark.parametrize(
    ("action", "reason"),
    [
        (_action("move", (30, 33)), "one orthogonal cell"),
        (_action("move", (32, 32)), "blocked"),
        (_action("suppress", (32, 33), 1), "out of reach"),
        (_action("suppress", (32, 32), 0.5), "at least one"),
        (_action("suppress", (32, 32), 5), "insufficient"),
        (_action("move", (31, 33), agent_id=99), "unknown agent"),
        (_action("wait", (31, 33)), "wait target"),
        (_action("refill", (31, 32)), "full"),
    ],
)
def test_rejected_actions_do_not_change_agent_or_consume_resources(action, reason):
    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=2)
    previous = engine.snapshot()
    result = engine.step([action])
    assert reason in engine.rejected_actions[0].reason
    assert result.agents == previous.agents
    assert result.metrics.remaining_resources == previous.metrics.remaining_resources
    assert result.metrics.resource_consumed == result.metrics.agent_travel_distance_m == 0


def test_unavailable_agent_and_duplicate_actions_are_rejected():
    initial = mock_state()
    initial.agents[0].available = False
    unavailable = SpreadEngine(initial, 7)
    state = unavailable.step([_action("move", (31, 33))])
    assert unavailable.rejected_actions[0].reason == "agent is unavailable"
    assert not state.agents[0].available

    duplicate = SpreadEngine(mock_state(), 7)
    state = duplicate.step([_action("move", (31, 33)), _action("suppress", (32, 32), 1)])
    assert len(duplicate.rejected_actions) == 2
    assert all("multiple actions" in item.reason for item in duplicate.rejected_actions)
    assert state.agents[0].position == (31, 32)
    assert state.metrics.resource_consumed == 0


def test_suppression_protects_for_two_ticks_then_restores_ignition_eligibility():
    engine = create_scenario("synthetic_flat", [(32, 32), (32, 33)], seed=7, duration_steps=4)
    action = _action("suppress", (32, 32), 1)
    state = engine.step([action])
    assert not engine.rejected_actions
    assert state.cell_states[32][32] == CellState.CONTAINED
    assert state.fire_intensity[32][32] == 0
    assert state.remaining_fuel[32][32] == 0.6
    assert engine.ignition_probabilities()[32, 32] == 0
    assert state.metrics.total_unique_burned_ha >= 2
    assert state.agents[0].cooldown_steps_remaining == 1

    state = engine.step([_action("move", (31, 33))])
    assert engine.rejected_actions[0].reason == "agent is on cooldown"
    assert state.cell_states[32][32] == CellState.BURNING
    assert state.agents[0].cooldown_steps_remaining == 0
    assert engine.ignition_probabilities()[32, 32] == 0

    state = engine.step([_action("move", (31, 33))])
    assert state.agents[0].position == (31, 33)
    assert state.metrics.resource_consumed == 1
    assert not engine.rejected_actions


def test_refill_rate_stock_capacity_and_resource_conservation():
    engine = _intervention_run()
    depot = (31, 32)
    state = engine.step([_action("suppress", depot, 4)])
    assert state.agents[0].resource_remaining == 0
    refill = _action("refill", depot)
    state = engine.step([refill])
    assert engine.rejected_actions[0].reason == "agent is on cooldown"
    assert engine.depot_stocks() == {depot: 3}
    state = engine.step([refill])
    assert state.agents[0].resource_remaining == 2
    assert engine.depot_stocks() == {depot: 1}
    engine.step()
    state = engine.step([refill])
    assert state.agents[0].resource_remaining == 3
    assert engine.depot_stocks() == {depot: 0}
    engine.step()
    state = engine.step([refill])
    assert engine.rejected_actions[0].reason == "depot stock is empty"
    assert 0 <= state.agents[0].resource_remaining <= state.agents[0].resource_capacity
    assert state.metrics.remaining_resources + state.metrics.resource_consumed + sum(engine.depot_stocks().values()) == 7


def test_refill_never_exceeds_onboard_capacity():
    engine = _intervention_run()
    depot = (31, 32)
    engine.step([_action("suppress", depot, 1)])
    engine.step()
    state = engine.step([_action("refill", depot)])
    assert state.agents[0].resource_remaining == state.agents[0].resource_capacity == 4
    assert engine.depot_stocks() == {depot: 2}


def test_valid_action_applies_even_when_another_agent_action_is_rejected():
    engine = _intervention_run()
    state = engine.step([_action("move", (31, 33), agent_id=99), _action("move", (31, 33))])
    assert state.agents[0].position == (31, 33)
    assert [item.agent_id for item in engine.rejected_actions] == [99]


def test_suppression_of_last_active_cell_at_time_limit():
    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=1)
    state = engine.step([_action("suppress", (32, 32), 1)])
    assert state.metrics.status == RunStatus.TIME_LIMIT
    assert state.metrics.containment_time_minutes is None
    assert state.metrics.active_fire_ha == 0
    assert state.metrics.total_unique_burned_ha == 1


def test_move_and_suppression_reject_non_burnable_ridge_cell():
    initial = mock_state()
    initial.agents[0].position = (25, 27)
    initial.environment.burnable_mask[25][28] = False
    initial.cell_states[25][28] = CellState.NON_BURNABLE
    initial.remaining_fuel[25][28] = 0
    engine = SpreadEngine(initial, 7)
    engine.step([_action("move", (25, 28))])
    assert engine.rejected_actions[0].reason == "move target is blocked"
    engine.step([_action("suppress", (25, 28), 1)])
    assert "no eligible fuel" in engine.rejected_actions[0].reason


def test_agents_compete_for_finite_depot_stock_in_agent_id_order():
    initial = mock_state()
    first = initial.agents[0]
    first.resource_remaining = 0
    second = first.model_copy(update={"agent_id": 2})
    initial.agents = [second, first]
    depot = first.position
    engine = SpreadEngine(initial, 7, refill_depots={depot: 3})
    state = engine.step([_action("refill", depot, agent_id=2), _action("refill", depot)])
    assert not engine.rejected_actions
    assert {agent.agent_id: agent.resource_remaining for agent in state.agents} == {1: 2, 2: 1}
    assert engine.depot_stocks() == {depot: 0}
    assert state.metrics.remaining_resources == 3
    assert state.metrics.resource_consumed == 0



def test_suppressed_last_fire_resumes_before_final_containment():
    state = mock_state()
    state.environment.fuel_moisture = [[1.0] * 64 for _ in range(64)]
    state.remaining_fuel[32][32] = 0.1
    engine = SpreadEngine(state, 7, duration_steps=5)
    first = engine.step([_action("suppress", (32, 32), 1)])
    assert first.metrics.status == RunStatus.RUNNING
    assert first.metrics.active_fire_ha == 0
    assert first.metrics.containment_time_minutes is None
    assert first.containment_timers[0].held_fire_intensity == 0.5
    second = engine.step()
    assert second.cell_states[32][32] == CellState.BURNING
    assert second.fire_intensity[32][32] == 0.5
    assert second.metrics.status == RunStatus.RUNNING
    third = engine.step()
    assert third.cell_states[32][32] == CellState.BURNED
    assert third.metrics.status == RunStatus.CONTAINED
    assert third.metrics.containment_time_minutes == 30


def test_preventive_containment_expiry_does_not_create_fire():
    engine = create_scenario("synthetic_flat", [(40, 40)], seed=7, duration_steps=4)
    first = engine.step([_action("suppress", (31, 32), 1)])
    assert first.containment_timers[0].held_fire_intensity == 0
    assert engine.step().cell_states[31][32] == CellState.UNBURNED
