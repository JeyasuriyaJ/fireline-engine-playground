from collections import Counter

from fastapi.testclient import TestClient

from api.demo import app


DEPLOYMENT = {
    'crew_count': 5, 'crew_capacity': 2, 'depot_count': 2, 'depot_capacity': 7,
    'crew_positions': [[31, 32], [35, 34], [31, 35], [34, 31], [36, 36]],
    'depot_positions': [[31, 32], [34, 36]],
}


def test_manual_deployment_validation_and_automatic_capacity():
    with TestClient(app) as client:
        response = client.post('/api/sandbox', json=DEPLOYMENT)
        assert response.status_code == 201
        state = response.json()['state']
        assert [agent['position'] for agent in state['agents']] == DEPLOYMENT['crew_positions']
        assert [depot['position'] for depot in state['refill_depots']] == DEPLOYMENT['depot_positions']
        assert state['metrics']['total_unique_burned_ha'] == 0
        blocked = next([r, c] for r, row in enumerate(state['cell_states']) for c, cell in enumerate(row) if cell == 4)
        for updates in ({'crew_positions': [[31, 32]] * 5}, {'depot_positions': [[31, 32], blocked]},
                        {'crew_positions': [[64, 0]] * 5}, {'crew_count': 21}, {'depot_capacity': 101}):
            assert client.post('/api/sandbox', json={**DEPLOYMENT, **updates}).status_code == 422
        auto = client.post('/api/sandbox', json={'crew_count': 20, 'crew_capacity': 3, 'depot_count': 0, 'depot_capacity': 7})
        assert auto.status_code == 201
        assert len({tuple(a['position']) for a in auto.json()['state']['agents']}) == 20
        assert not auto.json()['state']['refill_depots']


def test_sandbox_runtime_campaign_contains_and_reopens_without_reset():
    with TestClient(app) as client:
        run = client.post('/api/sandbox', json=DEPLOYMENT).json()
        path = '/api/simulations/' + run['simulation_id']

        def revision():
            return {'expected_step': run['state']['step'], 'expected_ignitions': run['sandbox_ignitions']}

        def ignite(position):
            return client.post(path + '/ignitions', json={**revision(), 'position': position})

        assert ignite([31, 32]).status_code == 422
        assert ignite([64, 0]).status_code == 422
        blocked = next([r, c] for r, row in enumerate(run['state']['cell_states']) for c, cell in enumerate(row) if cell == 4)
        assert ignite(blocked).status_code == 422
        actions, refilled, resumed = Counter(), set(), set()
        schedule = {0: [32, 32], 1: [35, 35], 3: [34, 33]}
        for step in range(100):
            if step in schedule:
                old = run
                token = revision()
                position = schedule[step]
                event = ignite(position)
                assert event.status_code == 200, event.text
                assert client.post(path + '/ignitions', json={**token, 'position': position}).status_code == 409
                assert client.post(path + '/step', json=token).status_code == 409
                run = event.json()
                assert ignite(position).status_code == 422
                assert run['state']['agents'] == old['state']['agents']
                assert run['state']['refill_depots'] == old['state']['refill_depots']
                assert run['state']['remaining_fuel'] == old['state']['remaining_fuel']
                assert run['state']['elapsed_minutes'] == old['state']['elapsed_minutes']
                assert run['state']['metrics']['resource_consumed'] == old['state']['metrics']['resource_consumed']
                r, c = position
                assert run['state']['cell_states'][r][c] == 1
                assert run['risk_map'] != old['risk_map']

            tick = client.post(path + '/step', json=revision())
            assert tick.status_code == 200, tick.text
            run = tick.json()
            assert not run['rejected_actions']
            for action in run['applied_actions']:
                kind, agent = action['action_type'], action['agent_id']
                actions[kind] += 1
                if kind == 'refill':
                    refilled.add(agent)
                elif kind == 'suppress' and agent in refilled:
                    resumed.add(agent)
            state = run['state']
            used = state['metrics']['resource_consumed']
            assert sum(d['remaining_stock'] for d in state['refill_depots']) + state['metrics']['remaining_resources'] + used == 24
            if state['metrics']['status'] != 'running':
                break

        assert actions['move'] and actions['suppress'] and actions['refill'] and resumed
        assert used > 0
        assert run['safety_metrics']['preventive_wetlines_applied'] > 0
        assert state['metrics']['status'] == 'contained'
        assert state['metrics']['active_fire_ha'] == 0 and not state['containment_timers']
        assert state['step'] == 28 and state['metrics']['total_unique_burned_ha'] == 8
        assert ignite([32, 32]).status_code == 422
        reopened = ignite([38, 39])
        assert reopened.status_code == 200
        next_state = reopened.json()['state']
        assert next_state['metrics']['status'] == 'running'
        assert next_state['metrics']['resource_consumed'] == used
        assert next_state['step'] == state['step'] and next_state['elapsed_minutes'] == state['elapsed_minutes']
        assert next_state['agents'] == state['agents'] and next_state['refill_depots'] == state['refill_depots']
        assert next_state['cell_states'][32][32] == 2


def test_sandbox_step_limit_and_stop_are_enforced():
    with TestClient(app) as client:
        run = client.post('/api/sandbox', json={**DEPLOYMENT, 'duration_steps': 1}).json()
        path = '/api/simulations/' + run['simulation_id']
        assert client.post(path + '/ignitions', json={'expected_step': 0, 'expected_ignitions': 0, 'position': [32, 32]}).status_code == 200
        assert client.post(path + '/step', json={'expected_step': 0, 'expected_ignitions': 1, 'actions': []}).status_code == 409
        tick = client.post(path + '/step', json={'expected_step': 0, 'expected_ignitions': 1}).json()
        assert tick['state']['step'] == 1
        assert client.post(path + '/ignitions', json={'expected_step': 1, 'expected_ignitions': 1, 'position': [38, 39]}).status_code == 409
        assert client.post(path + '/stop', json={}).json()['user_stopped']
        assert client.post(path + '/step', json={'expected_step': 1, 'expected_ignitions': 1}).status_code == 409


def test_simultaneous_ignitions_form_separate_fronts():
    with TestClient(app) as client:
        mission = client.post('/api/sandbox', json=DEPLOYMENT).json()
        path = '/api/simulations/' + mission['simulation_id']
        for revision, position in enumerate(([32, 32], [36, 38])):
            response = client.post(path + '/ignitions', json={
                'expected_step': 0, 'expected_ignitions': revision, 'position': position,
            })
            assert response.status_code == 200
        assert response.json()['state']['metrics']['active_fire_ha'] == 2
        assert len(response.json()['fire_fronts']) == 2
        tick = client.post(path + '/step', json={'expected_step': 0, 'expected_ignitions': 2}).json()
        targets = {tuple(a['assigned_target']) for a in tick['applied_actions'] if a['assigned_target']}
        assert len(targets) >= 2


def test_sandbox_dispatches_one_crew_to_quiet_fire_then_conserves_water():
    from agents.planner import build_planner
    from engine.scenarios import create_scenario
    from shared.contracts import Strategy

    engine = create_scenario('synthetic_flat', [(31, 36)], seed=7, duration_steps=20)
    state = engine.snapshot()
    strategy = Strategy.OPTIMISED
    risk = [[0.0] * 64 for _ in range(64)]
    planner = build_planner(7, strategy, dispatch_quiet_fires=True)
    assert build_planner(7, strategy)(state, risk, state.agents, strategy)[0].action_type == 'wait'
    move, = planner(state, risk, state.agents, strategy)
    assert move.action_type == 'move' and move.assigned_target == (31, 36)
    state.agents[0].position = (31, 35)
    suppression, = planner(state, risk, state.agents, strategy)
    assert suppression.action_type == 'suppress' and suppression.target == (31, 36)
    assert planner(state, risk, state.agents, strategy)[0].action_type == 'wait'


def test_distant_sandbox_fire_contains_with_depot_round_trip():
    with TestClient(app) as client:
        deployment = dict(crew_count=7, crew_capacity=1, depot_count=2, depot_capacity=6,
                          depot_positions=[[25, 53], [29, 49]])
        initial = client.post('/api/sandbox', json=deployment).json()
        path = '/api/simulations/' + initial['simulation_id']
        run = client.post(path + '/ignitions', json={
            'expected_step': 0, 'expected_ignitions': 0, 'position': [31, 46],
        }).json()
        returned, refilled, resumed = set(), set(), set()
        first_suppression = None
        while run['state']['metrics']['status'] == 'running':
            before = run['state']
            tick = client.post(path + '/step', json={'expected_step': before['step'], 'expected_ignitions': 1})
            assert tick.status_code == 200
            run = tick.json()
            state = run['state']
            assert not run['rejected_actions']
            stock = sum(depot['remaining_stock'] for depot in state['refill_depots'])
            metrics = state['metrics']
            assert stock + metrics['remaining_resources'] + metrics['resource_consumed'] == 19
            for action in run['applied_actions']:
                agent = action['agent_id']
                row, col = action['target']
                if action['action_type'] == 'move' and 'route to depot' in action['reason']:
                    assert before['agents'][agent - 1]['resource_remaining'] == 0
                    returned.add(agent)
                elif action['action_type'] == 'refill' and agent in returned:
                    refilled.add(agent)
                elif action['action_type'] == 'suppress' and before['cell_states'][row][col] == 1:
                    if first_suppression is None:
                        first_suppression = state['step']
                    if agent in refilled:
                        resumed.add(agent)
        assert first_suppression == 23
        assert resumed
        assert stock == 10 and metrics['resource_consumed'] == 3
        assert metrics['status'] == 'contained' and metrics['active_fire_ha'] == 0
        assert not state['containment_timers']
