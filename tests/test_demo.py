import pytest
from fastapi.testclient import TestClient

from agents.planner import astar, build_planner
from api.demo import app
from engine.planning import advance_with_planner
from engine.risk import predict_risk
from engine.scenarios import create_scenario
from shared.contracts import Strategy


def test_astar_shortest_detour_and_blocked():
    cells = [[0]*64 for _ in range(64)]
    cells[0][1] = 4
    route = astar(cells, (0, 0), {(0, 2)})
    assert route == [(0, 0), (1, 0), (1, 1), (1, 2), (0, 2)]
    cells[1][0] = 1
    assert astar(cells, (0, 0), {(0, 2)}) is None
    assert astar(cells, (0, 0), set()) is None


@pytest.mark.parametrize("strategy", list(Strategy))
def test_planners_detached_reproducible_and_valid(strategy):
    engines = [create_scenario("synthetic_ridge", [(32, 32), (34, 34)], seed=7, duration_steps=12) for _ in range(2)]
    planner = build_planner(7, strategy)
    snapshot = engines[0].snapshot()
    original = snapshot.model_copy(deep=True)
    actions = planner(snapshot, predict_risk(engines[0]).risk_map, snapshot.agents, strategy)
    assert snapshot == original
    assert actions
    for engine in engines:
        for _ in range(12):
            if engine.status != "running":
                break
            result = advance_with_planner(engine, planner, strategy)
            assert not result.rejected_actions
            assert all(a.resource_remaining >= 0 for a in result.state.agents)
            assert all(d.remaining_stock >= 0 for d in result.state.refill_depots)
    assert engines[0].snapshot() == engines[1].snapshot()


def test_refill_reservations_cooldowns_and_unavailable():
    state = create_scenario("synthetic_flat", [(32, 32)], seed=1, duration_steps=2).snapshot()
    a = state.agents[0]
    a.position = (0, 0)
    a.resource_remaining = 0
    from shared.contracts import RefillDepot
    state.refill_depots = [RefillDepot(position=(0, 0), remaining_stock=1)]
    b = a.model_copy(deep=True)
    b.agent_id = 2
    state.agents.append(b)
    planner = build_planner(1, Strategy.OPTIMISED)
    actions = planner(state, [[0.0]*64 for _ in range(64)], state.agents, Strategy.OPTIMISED)
    assert [x.action_type for x in actions] == ["refill", "wait"]
    a.available = False
    b.cooldown_steps_remaining = 1
    assert all(x.action_type == "wait" for x in planner(state, [[0.0]*64 for _ in range(64)], state.agents, Strategy.OPTIMISED))


def test_risk_strategy_prioritises_threat_and_reserves_targets():
    state = create_scenario("synthetic_flat", [(32, 32), (31, 33)], seed=1, duration_steps=2).snapshot()
    risk = [[0.0]*64 for _ in range(64)]
    risk[30][34] = 1
    baseline = build_planner(1, Strategy.BASELINE)(state, risk, state.agents, Strategy.BASELINE)
    greedy = build_planner(1, Strategy.OPTIMISED)(state, risk, state.agents, Strategy.OPTIMISED)
    assert baseline[0].target == (31, 33)  # Equal distance: stable coordinate tie-break.
    risk[30][34] = 0
    risk[33][31] = 1
    greedy = build_planner(1, Strategy.OPTIMISED)(state, risk, state.agents, Strategy.OPTIMISED)
    assert greedy[0].target == (32, 32)
    other = state.agents[0].model_copy(deep=True)
    other.agent_id = 2
    risk[30][34] = 0.45  # Second fire also poses spread threat, lower than (32, 32).
    actions = build_planner(1, Strategy.OPTIMISED)(state, risk, [*state.agents, other], Strategy.OPTIMISED)
    assert len({a.target for a in actions if a.action_type == 'suppress'}) == 2


def test_controlled_preset_contains_after_refill_with_finite_resources():
    from api.schemas import ScenarioRequest
    from engine.scenario_loader import build_scenario

    with TestClient(app) as client:
        preset = client.get('/api/playground/presets/synthetic_controlled').json()
    preset['processed_dataset']['environment'].update(
        temperature_c=32, humidity_pct=55, wind_speed_mps=3,
        wind_direction_deg=270, fuel_moisture=[[0.55] * 64 for _ in range(64)],
    )
    scenario = ScenarioRequest.model_validate(dict(
        preset, scenario_id='synthetic_controlled',
        ignition_points=[[32, 32], [35, 35], [34, 33]], duration_steps=36,
    ))
    engine = build_scenario(scenario, 7).engine
    planner = build_planner(7, Strategy.OPTIMISED)
    refilled, resumed, movers = set(), set(), set()
    wetlines = 0
    while engine.status == 'running':
        before = engine.snapshot()
        result = advance_with_planner(engine, planner, Strategy.OPTIMISED)
        assert not result.rejected_actions
        for action in result.recommendations:
            if action.action_type == 'refill':
                refilled.add(action.agent_id)
            elif action.action_type == 'move':
                movers.add(action.agent_id)
            elif action.action_type == 'suppress':
                row, col = action.target
                wetlines += before.cell_states[row][col] == 0
                if action.agent_id in refilled and before.cell_states[row][col] == 1:
                    resumed.add(action.agent_id)
        assert all(0 <= agent.resource_remaining <= agent.resource_capacity for agent in result.state.agents)
        assert 0 <= sum(depot.remaining_stock for depot in result.state.refill_depots) <= 14

    final = engine.snapshot()
    assert len(movers) > 1 and wetlines > 0 and resumed
    assert final.metrics.status == 'contained'
    assert final.metrics.active_fire_ha == 0
    assert not final.containment_timers
    assert final.metrics.total_unique_burned_ha == 10
    assert final.metrics.containment_time_minutes == 230


def test_dashboard_bundle_and_legacy_playground():
    import re
    with TestClient(app) as client:
        page = client.get('/')
        assert page.status_code == 200
        assert 'FIRELINE' in page.text
        assets = re.findall(r'(?:src|href)="(/dashboard/assets/[^"]+)"', page.text)
        assert assets
        assert all(client.get(asset).status_code == 200 for asset in assets)
        assert client.get('/playground').status_code == 200
        assert client.get('/model-preview/').status_code == 200
        assert client.get('/model-preview/playground').status_code == 200
        assert client.get('/api/ai-metadata').json()['prediction_mode'] == 'heuristic'
        assert client.get('/model-preview/api/ai-metadata').json()['prediction_mode'] == 'trained'


def test_demo_api_autonomy_weather_reset_comparison():
    with TestClient(app) as client:
        fixture = client.get('/api/playground/presets/synthetic_flat').json()
        scenario = dict(scenario_id="synthetic_flat", ignition_points=[[32,32]], duration_steps=6, **fixture)
        created = client.post('/api/simulations', json=dict(**scenario, seed=7, strategy="optimised"))
        assert created.status_code == 201
        data = created.json()
        assert data['planner_config'] == 'astar-adaptive-v4'
        assert data['risk_metadata']['source'] == 'heuristic'
        url = '/api/simulations/' + data['simulation_id']
        stepped = client.post(url+'/step', json={'expected_step':0})
        assert stepped.status_code == 200
        assert stepped.json()['state']['metrics']['resource_consumed'] == 1
        assert not stepped.json()['rejected_actions']
        weather = dict(temperature_c=35, humidity_pct=20, wind_speed_mps=8, wind_direction_deg=90)
        assert client.post(url+'/weather', json={'expected_step':1,'weather':weather}).status_code == 200
        reset = client.post(url+'/reset')
        assert reset.status_code == 200 and reset.json()['state']['step'] == 0
        assert client.post(url+'/step', json={'expected_step':1}).status_code == 404
        compared = client.post('/api/compare', json={'scenarios':[scenario], 'seeds':[7,8]})
        assert compared.status_code == 200, compared.text
        assert len(compared.json()['pairs']) == 2
        assert all(p['planner_config']=='astar-adaptive-v4' for p in compared.json()['pairs'])

def test_team_susceptibility_contract():
    with TestClient(app) as client:
        data = client.post('/api/simulations', json=dict(scenario_id='synthetic_flat', ignition_points=[[32,32]], duration_steps=3, seed=7, strategy='baseline')).json()
        url = '/api/simulations/'+data['simulation_id']
        result = client.get(url+'/susceptibility/32/33')
        assert result.status_code == 200
        values = result.json()['explanation']['local_score_contributions']
        assert 0 <= sum(values.values()) <= 1
        assert 'not ignition probability' in result.json()['meaning']
        assert client.get(url+'/susceptibility/64/0').status_code == 422
        assert client.get(url).json()['state'] == data['state']



def test_team_allocator_assigns_nearer_unit_independent_of_order():
    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=3)
    state = engine.snapshot()
    first = state.agents[0].model_copy(update={"position": (31, 30)})
    second = first.model_copy(update={"agent_id": first.agent_id + 1, "position": (31, 32)})
    risk = predict_risk(engine).risk_map
    planner = build_planner(7, Strategy.OPTIMISED)
    actions = planner(state, risk, [first, second], Strategy.OPTIMISED)
    assert actions == planner(state, risk, [second, first], Strategy.OPTIMISED)
    assert [(action.agent_id, action.action_type) for action in actions] == [
        (first.agent_id, "wait"), (second.agent_id, "suppress"),
    ]


@pytest.mark.parametrize("strategy", ["baseline", "optimised"])
def test_firefighter_telemetry_matches_applied_actions(strategy):
    with TestClient(app) as client:
        created = client.post("/api/simulations", json={
            "scenario_id": "synthetic_flat", "ignition_points": [[32, 35]],
            "duration_steps": 12, "seed": 7, "strategy": strategy,
        }).json()
        url = "/api/simulations/" + created["simulation_id"]
        old_position = created["state"]["agents"][0]["position"]
        stepped = client.post(url + "/step", json={"expected_step": 0}).json()
        action = stepped["applied_actions"][0]
        assert action["action_type"] == "move"
        assert action["route"][0] == old_position
        assert action["route"][1] == stepped["state"]["agents"][0]["position"]
        assert sum(abs(a-b) for a,b in zip(*action["route"][:2])) == 1
        assert stepped["agent_distance_m"] == {"1": 100.0}
        assert action["assigned_target"] == [32, 35]
        assert client.get(url).json()["applied_actions"] == stepped["applied_actions"]
        reset = client.post(url + "/reset").json()
        assert reset["applied_actions"] == [] and reset["agent_distance_m"] == {}
        assert client.get("/dashboard/firefighter.svg").status_code == 200


def test_optimised_skips_dying_fire_and_places_preventive_wetline():
    from agents.planner import build_planner
    from engine.spread import FUEL_PER_STEP
    from shared.contracts import ActionType, CellState

    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=5)
    state = engine.snapshot()
    state.remaining_fuel[32][32] = FUEL_PER_STEP
    state.agents[0].position = (32, 33)
    risk = [[0.0] * 64 for _ in range(64)]
    risk[32][33] = 0.65
    actions = build_planner(7, Strategy.OPTIMISED)(state, risk, state.agents, Strategy.OPTIMISED)
    assert actions[0].action_type == ActionType.SUPPRESS
    assert state.cell_states[actions[0].target[0]][actions[0].target[1]] == CellState.UNBURNED
    assert actions[0].target == (32, 33)
    assert "wetline" in actions[0].reason.lower()


def test_optimised_prepositions_for_imminent_reignition():
    from agents.planner import build_planner
    from shared.contracts import ActionType, CellState, ContainmentTimer

    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=5)
    state = engine.snapshot()
    state.cell_states[32][32] = CellState.CONTAINED
    state.fire_intensity[32][32] = 0.0
    state.containment_timers = [
        ContainmentTimer(position=(32, 32), release_step=1, remaining_steps=1, held_fire_intensity=0.5)
    ]
    state.agents[0].position = (32, 35)
    risk = [[0.0] * 64 for _ in range(64)]
    actions = build_planner(7, Strategy.OPTIMISED)(state, risk, state.agents, Strategy.OPTIMISED)
    assert actions[0].action_type == ActionType.MOVE
    assert actions[0].assigned_target == (32, 32)
    assert "reignition" in actions[0].reason.lower()


def test_hazard_scoring_and_enroute_depot_reservation():
    from agents.planner import build_planner, cell_hazard_score, safe_astar
    from shared.contracts import ActionType, RefillDepot

    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=5)
    state = engine.snapshot()
    # Default wind is FROM 270 deg (west), so east (32, 33) is downwind.
    downwind_haz = cell_hazard_score(state.cell_states, state.fire_intensity, state.environment, (32, 33))
    upwind_haz = cell_hazard_score(state.cell_states, state.fire_intensity, state.environment, (32, 31))
    assert downwind_haz > upwind_haz
    memo = {}
    path, cost = safe_astar(
        state.cell_states, (31, 31), {(33, 33)},
        lambda p: memo.setdefault(p, cell_hazard_score(state.cell_states, state.fire_intensity, state.environment, p)),
    )
    assert path is not None and cost > len(path) - 1

    # En-route depot reservation: closer unit claims limited stock so distant unit waits.
    state.refill_depots = [RefillDepot(position=(10, 10), remaining_stock=2)]
    a1 = state.agents[0].model_copy(update={"agent_id": 1, "position": (10, 11), "resource_remaining": 0, "resource_capacity": 4})
    a2 = state.agents[0].model_copy(update={"agent_id": 2, "position": (10, 15), "resource_remaining": 0, "resource_capacity": 4})
    actions = build_planner(7, Strategy.OPTIMISED)(state, [[0.0] * 64 for _ in range(64)], [a1, a2], Strategy.OPTIMISED)
    by_id = {a.agent_id: a for a in actions}
    assert by_id[1].action_type == ActionType.MOVE and by_id[1].assigned_target == (10, 10)
    assert by_id[2].action_type == ActionType.WAIT


def test_vulnerability_layer_and_settlement_preset_api():
    from engine.vulnerability import synthetic_settlement_layer

    layer = synthetic_settlement_layer()
    assert layer.category == "synthetic"
    with TestClient(app) as client:
        preset = client.get("/api/playground/presets/synthetic_settlement")
        assert preset.status_code == 200
        data = preset.json()
        assert data["vulnerability_layer"]["category"] == "synthetic"
        assert data["weather_changes"]
        scenario = dict(scenario_id="synthetic_settlement", ignition_points=[[32, 32], [35, 35]], duration_steps=8, **data)
        created = client.post("/api/simulations", json=dict(**scenario, seed=7, strategy="optimised"))
        assert created.status_code == 201, created.text
        body = created.json()
        assert body["vulnerability_layer"]["category"] == "synthetic"
        assert body["safety_metrics"]["assets_total"] == 3
        stepped = client.post("/api/simulations/" + body["simulation_id"] + "/step", json={"expected_step": 0})
        assert stepped.status_code == 200
        assert stepped.json()["safety_metrics"]["firefighter_hazard_exposure"] >= 0
        compared = client.post("/api/compare", json={"scenarios": [scenario], "seeds": [7]})
        assert compared.status_code == 200, compared.text
        pair = compared.json()["pairs"][0]
        assert pair["baseline_safety"] is not None and pair["optimised_safety"] is not None
        assert pair["optimised_safety"]["assets_total"] == 3


def test_v4_low_spread_burnout_and_safety_retreat():
    from agents.planner import build_planner
    from shared.contracts import ActionType, CellState, RefillDepot

    # Low-spread wet fire burns out naturally without being repeatedly frozen.
    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=5)
    state = engine.snapshot()
    state.environment.fuel_moisture = [[0.85] * 64 for _ in range(64)]
    state.agents[0].position = (32, 33)
    risk = [[0.01 if abs(r - 32) <= 1 and abs(c - 32) <= 1 and state.cell_states[r][c] == CellState.UNBURNED else 0.0
             for c in range(64)] for r in range(64)]
    actions = build_planner(7, Strategy.OPTIMISED)(state, risk, state.agents, Strategy.OPTIMISED)
    assert actions[0].action_type == ActionType.WAIT
    assert "burn out" in actions[0].reason.lower()

    # Empty stranded crew in high heat retreats one orthogonal step to lower hazard.
    hot = engine.snapshot()
    hot.refill_depots = [RefillDepot(position=(0, 0), remaining_stock=0)]
    for pos in ((32, 32), (31, 33), (33, 33)):
        hot.cell_states[pos[0]][pos[1]] = CellState.BURNING
        hot.fire_intensity[pos[0]][pos[1]] = 0.8
    hot.agents[0].position = (32, 33)
    hot.agents[0].resource_remaining = 0
    retreat = build_planner(7, Strategy.OPTIMISED)(hot, [[0.0] * 64 for _ in range(64)], hot.agents, Strategy.OPTIMISED)
    assert retreat[0].action_type == ActionType.MOVE
    assert retreat[0].target == (32, 34)
    assert "retreat" in retreat[0].reason.lower()



