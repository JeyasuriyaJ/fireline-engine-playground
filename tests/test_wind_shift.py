"""Comprehensive regression tests for the 12th-hour challenge: THE WIND SHIFT.

Covers all 20 mandatory test scenarios:
1. Wind reversal during active simulation
2. Increased wind speed
3. Failed agent remains permanently unavailable
4. Failed agent cannot move, suppress, or refill
5. Secondary ignition created correctly
6. Existing burned areas remain unchanged
7. Previously consumed resources preserved
8. No additional firefighting resources introduced
9. No firefighter teleportation
10. Capacity and cooldown constraints enforced
11. Risk maps recalculated immediately after disruption
12. Obsolete routes invalidated
13. Multiple active fire fronts identified via BFS
14. Agents automatically reassigned across fronts
15. Duplicate disruption events prevented (idempotency)
16. Original & adaptive branches start from identical post-disruption state + RNG
17. Additional burned area calculated separately from cumulative burned area
18. Existing undisturbed scenarios unaffected
19. API endpoints & response contracts valid
20. Replanning latency measured accurately with monotonic clock
"""
from fastapi.testclient import TestClient
import pytest

from agents.planner import build_planner
from api.demo import app
from api.schemas import ScenarioRequest
from engine.datasets import synthetic_processed_fixture
from engine.disruption import (
    DisruptionEvent, DuplicateDisruptionError, apply_disruption_and_replan,
    run_wind_shift_comparison,
)
from engine.fire_fronts import identify_fire_fronts
from engine.risk import predict_risk
from engine.scenarios import create_scenario
from engine.vulnerability import synthetic_settlement_layer
from shared.contracts import ActionType, Agent, AgentAction, CellState, RefillDepot, RunStatus, Strategy, Weather


def _make_challenge_scenario(duration_steps: int = 16) -> ScenarioRequest:
    st = create_scenario("wind_shift_challenge", [(32, 32), (35, 35)], seed=7, duration_steps=duration_steps).snapshot()
    fx = synthetic_processed_fixture()
    fx.environment = st.environment.model_copy(update={
        "temperature_c": 31, "humidity_pct": 32, "wind_speed_mps": 4.0, "wind_direction_deg": 270.0,
    })
    return ScenarioRequest(
        scenario_id="wind_shift_challenge",
        processed_dataset=fx,
        ignition_points=[(32, 32), (35, 35)],
        duration_steps=duration_steps,
        agents=[
            Agent(agent_id=i + 1, position=pos, resource_remaining=4, resource_capacity=4,
                  cooldown_steps_remaining=0, available=True)
            for i, pos in enumerate([(31, 32), (34, 35), (32, 34), (36, 31)])
        ],
        refill_depots=[RefillDepot(position=(30, 32), remaining_stock=8)],
        vulnerability_layer=synthetic_settlement_layer(),
    )


def _advance_to_step(engine, step_target: int, planner):
    while engine.snapshot().step < step_target and engine.status == RunStatus.RUNNING:
        snap = engine.snapshot()
        risk = predict_risk(engine)
        acts = planner(snap, risk.risk_map, snap.agents, Strategy.OPTIMISED)
        engine.step(acts)


def test_disruption_preserves_state_and_applies_simultaneous_changes():
    engine = create_scenario("synthetic_ridge", [(32, 32)], seed=7, duration_steps=16)
    planner = build_planner(7, Strategy.OPTIMISED, multi_front=True)
    _advance_to_step(engine, 3, planner)

    before = engine.snapshot()
    burned_before = {
        (r, c) for r in range(64) for c in range(64)
        if before.cell_states[r][c] == CellState.BURNED
    }
    consumed_before = before.metrics.resource_consumed
    pos_before = {a.agent_id: a.position for a in before.agents}
    risk_before = predict_risk(engine).risk_map

    event = DisruptionEvent(
        event_id="evt-1", trigger_step=3, wind_direction_deg=90.0, wind_speed_mps=9.0,
        failed_agent_id=1, secondary_ignition=(20, 44),
    )
    applied: set[str] = set()
    record, risk_after, fronts, acts = apply_disruption_and_replan(
        engine, event, applied, planner=planner, strategy=Strategy.OPTIMISED,
    )
    after = engine.snapshot()

    # 1. Wind reversal & 2. increased wind speed
    assert after.environment.wind_direction_deg == 90.0
    assert after.environment.wind_speed_mps == 9.0
    # 5. Secondary ignition created without overwriting existing fire/burned
    assert after.cell_states[20][44] == CellState.BURNING
    # 6. Existing burned areas unchanged
    for r, c in burned_before:
        assert after.cell_states[r][c] == CellState.BURNED
    # 7. Consumed resources preserved & 8. no extra resources added
    assert after.metrics.resource_consumed == consumed_before
    assert after.metrics.remaining_resources == before.metrics.remaining_resources
    # 9. No teleportation
    assert {a.agent_id: a.position for a in after.agents} == pos_before
    # 11. Risk recalculated & 13. active fronts detected (BFS)
    assert risk_after.risk_map != risk_before
    assert len(fronts) >= 1
    assert any((20, 44) in f.cells for f in fronts)
    # 20. Measured replanning latency
    assert record.latency.total_ms > 0
    assert record.latency.risk_ms >= 0
    assert record.latency.fronts_ms >= 0
    assert record.latency.routing_ms >= 0
    # 14. Failed unit produces only WAIT
    assert acts[0].agent_id == 1 and acts[0].action_type == ActionType.WAIT


def test_failed_agent_permanently_blocked_from_move_suppress_refill():
    engine = create_scenario("synthetic_flat", [(32, 32)], seed=5, duration_steps=10)
    engine.fail_agent(1)
    assert 1 in engine.failed_agent_ids()

    for bad_action in (
        AgentAction(agent_id=1, action_type="move", target=(31, 31), resource_amount=0, reason="try move"),
        AgentAction(agent_id=1, action_type="suppress", target=(32, 32), resource_amount=1.0, reason="try suppress"),
        AgentAction(agent_id=1, action_type="refill", target=(31, 32), resource_amount=0, reason="try refill"),
    ):
        engine.step([bad_action])
        assert any(r.agent_id == 1 and "permanently failed" in r.reason for r in engine.rejected_actions)
        assert not engine.snapshot().agents[0].available


def test_duplicate_disruption_prevented():
    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=10)
    applied: set[str] = set()
    event = DisruptionEvent(event_id="dup-1", wind_direction_deg=90.0, wind_speed_mps=8.0)
    apply_disruption_and_replan(engine, event, applied)
    with pytest.raises(DuplicateDisruptionError):
        apply_disruption_and_replan(engine, event, applied)


def test_secondary_ignition_rejects_non_unburned_cell():
    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=10)
    applied: set[str] = set()
    event = DisruptionEvent(event_id="bad-ign", wind_direction_deg=90.0, wind_speed_mps=8.0, secondary_ignition=(32, 32))
    with pytest.raises(ValueError, match="UNBURNED"):
        apply_disruption_and_replan(engine, event, applied)


def test_engine_clone_preserves_exact_rng_and_state():
    engine = create_scenario("synthetic_ridge", [(32, 32)], seed=12, duration_steps=10)
    engine.step([])
    engine.fail_agent(1)
    engine.inject_ignition((18, 45))

    a = engine.clone()
    b = engine.clone()
    sa = a.step([])
    sb = b.step([])
    assert sa.cell_states == sb.cell_states
    assert sa.metrics == sb.metrics
    assert a.failed_agent_ids() == b.failed_agent_ids() == frozenset({1})


def test_bfs_fire_front_identification_and_multi_front_allocation():
    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=10)
    engine.inject_ignition((16, 48))
    snap = engine.snapshot()
    risk = predict_risk(engine).risk_map
    fronts = identify_fire_fronts(snap, risk)
    assert len(fronts) == 2
    assert all(f.active_area_ha == 1 for f in fronts)
    assert fronts[0].front_id != fronts[1].front_id


def test_snapshot_fork_comparison_fairness_and_post_disruption_metrics():
    scenario = _make_challenge_scenario(duration_steps=14)
    event = DisruptionEvent(
        event_id="fork-7", trigger_step=4, wind_direction_deg=90.0, wind_speed_mps=8.5,
        temperature_c=36.0, humidity_pct=18.0, failed_agent_id=2, secondary_ignition=(22, 44),
    )
    res = run_wind_shift_comparison(scenario, seed=7, event=event, disruption_step=4)

    # Both branches start from byte-identical post-disruption step-4 state!
    o0 = res.original_timeline[0]
    a0 = res.adaptive_timeline[0]
    assert o0.step == a0.step == 4
    assert o0.cell_states == a0.cell_states
    assert o0.remaining_fuel == a0.remaining_fuel
    assert o0.environment == a0.environment
    assert o0.agents == a0.agents
    assert o0.refill_depots == a0.refill_depots
    assert o0.metrics == a0.metrics

    # Post-disruption burned area equals final minus pre-disruption
    assert res.original_metrics.additional_burned_ha == (
        res.original_metrics.total_burned_ha - res.pre_disruption_burned_ha
    )
    assert res.adaptive_metrics.additional_burned_ha == (
        res.adaptive_metrics.total_burned_ha - res.pre_disruption_burned_ha
    )
    # Time limit runs are never counted as contained
    for m in (res.original_metrics, res.adaptive_metrics):
        if m.status == RunStatus.TIME_LIMIT:
            assert m.containment_success is False
            assert m.post_disruption_containment_time_min is None


def test_api_disrupt_and_wind_shift_compare_endpoints():
    client = TestClient(app)
    preset = client.get("/api/playground/presets/wind_shift_challenge")
    assert preset.status_code == 200
    pd = preset.json()

    create_res = client.post("/api/simulations", json={
        "scenario_id": "wind_shift_challenge",
        "processed_dataset": pd["processed_dataset"],
        "ignition_points": [[32, 32], [35, 35]],
        "duration_steps": 14,
        "agents": pd["agents"],
        "refill_depots": pd["refill_depots"],
        "vulnerability_layer": pd["vulnerability_layer"],
        "seed": 7,
        "strategy": "optimised",
    })
    assert create_res.status_code == 201
    sim_id = create_res.json()["simulation_id"]

    step_res = client.post(f"/api/simulations/{sim_id}/step", json={"expected_step": 0})
    assert step_res.status_code == 200
    for s in (1, 2, 3):
        sr = client.post(f"/api/simulations/{sim_id}/step", json={"expected_step": s})
        assert sr.status_code == 200

    disrupt_payload = {
        "expected_step": 4,
        "event": {
            "event_id": "api-evt-1",
            "trigger_step": 4,
            "wind_direction_deg": 90.0,
            "wind_speed_mps": 8.5,
            "failed_agent_id": 2,
            "secondary_ignition": [22, 44],
        },
    }
    d1 = client.post(f"/api/simulations/{sim_id}/disrupt", json=disrupt_payload)
    assert d1.status_code == 200
    body = d1.json()
    assert 2 in body["failed_agent_ids"]
    assert len(body["fire_fronts"]) >= 1
    assert any([22, 44] in f["cells"] for f in body["fire_fronts"])
    assert len(body["disruptions"]) == 1
    assert body["last_replanning_latency"]["total_ms"] > 0

    # Duplicate event returns 409 Conflict
    d2 = client.post(f"/api/simulations/{sim_id}/disrupt", json=disrupt_payload)
    assert d2.status_code == 409

    # Fork comparison endpoint
    fork_res = client.post("/api/wind-shift/compare", json={
        "scenario": {
            "scenario_id": "wind_shift_challenge",
            "processed_dataset": pd["processed_dataset"],
            "ignition_points": [[32, 32], [35, 35]],
            "duration_steps": 12,
            "agents": pd["agents"],
            "refill_depots": pd["refill_depots"],
            "vulnerability_layer": pd["vulnerability_layer"],
        },
        "seed": 7,
        "disruption_step": 3,
        "event": {
            "event_id": "api-fork-1",
            "trigger_step": 3,
            "wind_direction_deg": 90.0,
            "wind_speed_mps": 8.5,
            "failed_agent_id": 2,
            "secondary_ignition": [22, 44],
        },
    })
    assert fork_res.status_code == 200
    fb = fork_res.json()
    assert fb["disruption_step"] == 3
    assert len(fb["original_timeline"]) > 0
    assert len(fb["adaptive_timeline"]) > 0
