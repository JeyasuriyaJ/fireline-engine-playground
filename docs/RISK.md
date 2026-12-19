# Predictive risk integration

The engine/risk.py predict_risk(engine, predictor=None) entry point returns a RiskResult with risk_map, metadata and fallback_reason. The engine supplies the authoritative state and the current scheduled weather. Prediction has no effect on simulation state or its random generator.

Member 2 supplies a callable predict_risk(environment_data, simulation_state), using the existing shared RiskPredictor contract. It receives detached Pydantic models and may return a NumPy array or a nested list of numbers. Supply the callable explicitly:

    from engine.risk import predict_risk
    from engine.scenarios import create_scenario
    # Import Member 2's predictor after it is available.
    # from member2_package import predict_risk as model_predict
    engine = create_scenario("synthetic_flat", [(32, 32)], seed=7, duration_steps=10)
    fallback = predict_risk(engine)
    # result = predict_risk(engine, model_predict)
    print(fallback.metadata.model_dump(), fallback.fallback_reason)

For a configured model the integration expects its documented target to be the probability that a currently unburned, burnable, fuel-bearing cell ignites in the next ten-minute step before new interventions. Every other cell must be zero. The adapter checks shape, numeric type, finite values, the 0-to-1 range and eligible-cell zeros. This validates the interface, not the accuracy, calibration, training, or provenance of the model. The caller is responsible for providing a trained model with the agreed semantics.

With no model, an inference exception, or an invalid output, the adapter uses the existing cellular-automaton conditional ignition probabilities and sets source to heuristic. The reason is returned and inference failures are logged. The score is a one-tick simulation-model probability based on current fire, fuel and weather. It uses prototype coefficients, with no empirical validation. Terminal runs return an all-zero heuristic map and do not invoke the model. An API integration can map the risk_map and metadata fields directly into SimulationResponse and should surface fallback_reason in logs until the API contract is extended.

Run verification:

    .\.venv\Scripts\python.exe -m pytest tests/test_engine.py tests/test_integration.py -q

For judges: the map highlights eligible cells likely to ignite on the next simulated step. The displayed source identifies whether the numbers came from a supplied trained model or the simulation fallback. The synthetic fixture and injected test model establish integration behavior; they do not establish real-world model performance.
