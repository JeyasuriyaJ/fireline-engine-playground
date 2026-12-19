import json
import numpy as np
from engine.synthetic_model import SyntheticForest
from engine.scenarios import create_scenario
from engine.risk import predict_risk

def test_synthetic_forest_contract_and_engine_isolation():
    engine=create_scenario('synthetic_flat',[(32,32)],seed=900,duration_steps=3)
    before=engine.snapshot()
    model=SyntheticForest()
    a=model(before.environment,before)
    assert a.shape==(64,64) and np.isfinite(a).all()
    assert ((a>=0)&(a<=1)).all()
    assert a[32,32]==0 and a[0,0]==0
    assert a[32,33]>0
    np.testing.assert_array_equal(a,model(before.environment,before))
    assert engine.snapshot()==before
    assert predict_risk(engine,model).metadata.source=='trained'

def test_synthetic_report_seeds_are_disjoint():
    report=json.load(open('models/synthetic_model_report.json'))
    groups=[set(v) for v in report['splits'].values()]
    assert not groups[0]&groups[1] and not groups[0]&groups[2] and not groups[1]&groups[2]
    assert 'SYNTHETIC' in report['provenance']
    assert report['evaluation']['test']['positives']>0

def test_synthetic_model_api_label_and_planner():
    from fastapi.testclient import TestClient
    from api.model_demo import app
    with TestClient(app) as client:
        result=client.post('/api/simulations',json=dict(scenario_id='synthetic_flat',ignition_points=[[32,32]],duration_steps=3,seed=7,strategy='optimised'))
        assert result.status_code==201
        data=result.json()
        assert 'SYNTHETIC-trained' in data['risk_metadata']['meaning']
        next_state=client.post('/api/simulations/'+data['simulation_id']+'/step',json={'expected_step':0})
        assert next_state.status_code==200
        assert not next_state.json()['rejected_actions']

def test_dashboard_risk_comparison_uses_same_snapshot():
    from fastapi.testclient import TestClient
    from api.demo import app
    with TestClient(app) as client:
        created = client.post('/api/simulations', json=dict(scenario_id='synthetic_flat', ignition_points=[[32,32]], duration_steps=3, seed=7, strategy='baseline')).json()
        url = '/api/simulations/' + created['simulation_id']
        path = url + '/risk-comparison?expected_step=0'
        response = client.get(path)
        assert response.status_code == 200
        pair = response.json()
        assert pair['heuristic']['scores'] == created['risk_map']
        scores = np.asarray(pair['synthetic']['scores'])
        assert scores.shape == (64,64) and 0 < scores[32,33] <= 1
        assert 'SYNTHETIC-trained' in pair['synthetic']['definition']
        assert pair['synthetic']['scores'] != pair['heuristic']['scores']
        assert client.get(url).json()['state'] == created['state']
        assert client.post(url+'/step', json={'expected_step':0}).status_code == 200
        assert client.get(path).status_code == 409
        assert client.get(url+'/risk-comparison?expected_step=1').status_code == 200


def test_model_demo_paired_strategies_use_same_trained_predictor():
    from fastapi.testclient import TestClient
    from api.model_demo import app
    payload = {
        "scenarios": [{"scenario_id": "synthetic_ridge", "ignition_points": [[32, 35]],
                       "duration_steps": 5}],
        "seeds": [7, 8],
    }
    with TestClient(app) as client:
        response = client.post("/api/compare", json=payload)
        assert response.status_code == 200, response.text
        pairs = response.json()["pairs"]
        assert [pair["seed"] for pair in pairs] == [7, 8]
        for pair in pairs:
            assert pair["predictor_config"] == "SYNTHETIC-forest-v1-100m-10min"
            assert pair["data_source"] == "synthetic"
            assert pair["baseline"]["status"] != "running"
            assert pair["optimised"]["status"] != "running"


def test_ai_metadata_endpoint_and_invalid_model_fallback():
    from fastapi.testclient import TestClient
    from api.demo import app
    from engine.scenarios import create_scenario
    from engine.risk import predict_risk

    with TestClient(app) as client:
        resp = client.get("/api/ai-metadata")
        assert resp.status_code == 200
        meta = resp.json()
        assert meta["prediction_mode"] == "heuristic"
        assert meta["dataset_type"] == "synthetic"
        assert meta["organiser_dataset_available"] is False
        assert meta["preprocessing_report"]["final_processed_records"]["cells"] == 4096
        assert meta["model_report"]["selected_ml_model"] in (
            "logistic_regression", "random_forest", "gradient_boosting",
        )

    # Corrupt/invalid predictor outputs are rejected and cleanly fall back to heuristic.
    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=3)
    bad_nan = lambda env, state: np.full((64, 64), np.nan)
    bad_shape = lambda env, state: np.zeros((32, 32))
    bad_boom = lambda env, state: (_ for _ in ()).throw(RuntimeError("model load failed"))
    for bad in (bad_nan, bad_shape, bad_boom):
        res = predict_risk(engine, bad)
        assert res.metadata.source == "heuristic"
        assert res.fallback_reason is not None
