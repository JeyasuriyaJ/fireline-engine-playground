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
    actions = build_planner(1, Strategy.OPTIMISED)(state, risk, [*state.agents, other], Strategy.OPTIMISED)
    assert len({a.target for a in actions if a.action_type == 'suppress'}) == 2


def test_dashboard_bundle_and_legacy_playground():
    import re
    with TestClient(app) as client:
        page = client.get('/')
        assert page.status_code == 200
        assert 'Mission control' in page.text
        assets = re.findall(r'(?:src|href)="(/dashboard/assets/[^"]+)"', page.text)
        assert assets
        assert all(client.get(asset).status_code == 200 for asset in assets)
        assert client.get('/playground').status_code == 200


def test_demo_api_autonomy_weather_reset_comparison():
    with TestClient(app) as client:
        fixture = client.get('/api/playground/presets/synthetic_flat').json()
        scenario = dict(scenario_id="synthetic_flat", ignition_points=[[32,32]], duration_steps=6, **fixture)
        created = client.post('/api/simulations', json=dict(**scenario, seed=7, strategy="optimised"))
        assert created.status_code == 201
        data = created.json()
        assert data['planner_config'] == 'astar-greedy-v1'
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
        assert all(p['planner_config']=='astar-greedy-v1' for p in compared.json()['pairs'])
