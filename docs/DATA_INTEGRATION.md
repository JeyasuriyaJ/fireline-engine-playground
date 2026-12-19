# Processed dataset integration

Member 2 can pass processed data through the existing create, comparison and forecast endpoints. Each request embeds one ProcessedDataset object in its scenario. The API uses that object directly and performs no network access. It does not read arbitrary client-supplied paths.

A ProcessedDataset contains:

- provenance with category (synthetic, historical or organiser), dataset_id, version and description
- units with the exact unit names defined in engine.datasets.DatasetUnits
- environment with 64 by 64 elevation_m, slope_deg, vegetation_density, fuel_moisture and burnable_mask grids plus temperature_c, humidity_pct, wind_speed_mps and wind_direction_deg

Wind direction is the meteorological FROM direction in degrees clockwise from north. Grids use [row, column], 100 m per cell and a 10-minute simulation step. Numeric inputs must be finite. Density and moisture are 0 to 1, humidity is 0 to 100 and burnable_mask values are booleans. The adapter rejects malformed shapes, missing values, unit mismatches, duplicate ignition points and invalid ignition locations. It does not reproject, resample, convert units, repair missing data or verify that a provenance claim is accurate. Member 2 must do those preprocessing tasks.

The processed scenario adds processed_dataset, agents and refill_depots to the existing scenario fields. The scenario_id is a caller-chosen label. An omitted agents or refill_depots list means an empty list, so provide actual resources for intervention runs. Remaining fuel initially equals vegetation_density for each burnable cell. This is a modelling assumption pending review against the organiser data.

Simulation responses, forecast results and comparison pairs include data_source, dataset_provenance and dataset_digest. The digest is SHA-256 over the validated dataset's canonical JSON representation and identifies the exact processed input used for that run. Comparison pairs also retain the complete scenario_config. Both strategies receive isolated engines created from the same in-memory request, seed, resources and weather schedule. Each reset recreates the run from its original request and returns a new simulation_id.

## Runnable synthetic example

From the project folder, this generates labelled synthetic data in memory and uses the FastAPI test client. It does not create an organiser dataset or require a server.

    @'
    from fastapi.testclient import TestClient
    from api.main import create_app
    from engine.datasets import synthetic_processed_fixture
    from shared.example_state import mock_state

    def no_action_factory(scenario, seed, strategy):
        return lambda state, risk, agents, chosen: []

    fixture = synthetic_processed_fixture().model_dump(mode="json")
    scenario = {
        "scenario_id": "processed-synthetic-demo",
        "processed_dataset": fixture,
        "ignition_points": [[32, 32]],
        "duration_steps": 4,
        "agents": [agent.model_dump(mode="json") for agent in mock_state().agents],
        "refill_depots": [{"position": [31, 32], "remaining_stock": 3}],
    }
    with TestClient(create_app(planner_factory=no_action_factory)) as client:
        run = client.post("/api/simulations", json={
            **scenario, "seed": 7, "strategy": "baseline"
        })
        run.raise_for_status()
        print("source", run.json()["data_source"])
        print("provenance", run.json()["dataset_provenance"])
        result = client.post("/api/compare", json={
            "scenarios": [scenario], "seeds": [7, 19]
        })
        result.raise_for_status()
        for pair in result.json()["pairs"]:
            print(pair["seed"], pair["baseline"]["total_unique_burned_ha"],
                  pair["optimised"]["total_unique_burned_ha"], pair["dataset_digest"])
    '@ | .\.venv\Scripts\python.exe -

The no-action planner is a synthetic integration test. Its comparison results do not measure Member 3's strategy. For an actual server, send the same JSON payload to POST /api/simulations, POST /api/compare, or POST /api/forecast. The default server has no planner, so /api/compare needs an app configured with Member 3's planner.

To read Member 2's local JSON before building the request, call engine.datasets.load_processed_dataset(path) and use dataset.model_dump(mode="json") as processed_dataset. Configuration, data preprocessing and provenance are supplied by the caller. The API response includes the complete processed dataset within scenario_config for comparison traceability, so payloads are larger than preset-only responses.

## Remaining Member 2 handoff

1. Inspect the actual organiser datasets and document their schemas, coordinate reference system, spatial extent, acquisition times and licensing.
2. Produce aligned 64 by 64 arrays at 100 m per cell. Record resampling, missing-value and duplicate-handling methods, and convert measurements into the contract units.
3. Supply honest provenance and dataset versions. Agree on how initial fuel should be derived from real data, and validate the adapter assumption.
4. Provide reproducible, local preprocessing and representative processed fixtures. Validate their values, spatial alignment and weather schedules before running the engine.
5. Deliver the actual predictive model, version or digest, target definition and evaluation. Test it alongside Member 3's planner and the frontend. Model and organiser data integration remain pending.

## Offline preprocessing for aligned CSV exports

Run `python -m scripts.preprocess_dataset cells.csv weather.csv manifest.json scenario-data.json` from the project root. The output path must be new.

- Cells CSV columns are `row,column,elevation_m,slope_deg,vegetation_density,fuel_moisture,burnable_mask`. Provide all 4,096 zero-based cells on the same north-up 100 m grid. Use true/false for the mask.
- Weather CSV columns are `timestamp,temperature_c,humidity_pct,wind_speed_mps,wind_direction_deg`. Use offset-aware ISO 8601 timestamps at contiguous 10-minute intervals. The earliest observation is step zero and each record covers one simulation interval. Wind uses the meteorological FROM convention.
- The manifest supplies `provenance` and `units` using the existing DatasetProvenance and DatasetUnits contracts. Only mark verified organiser inputs as organiser data. Identical records are collapsed and conflicting duplicates, missing coverage, blanks and invalid values are rejected.
- Add `scenario_id` and `ignition_points` to the output to use it in the compare API. Also add `seed` and `strategy` for simulation creation. Optional agents and depots can be supplied with the existing API fields.

This adapter integrates already aligned sources. Raw format parsing, unit conversion, reprojection, resampling and any imputation policy depend on the actual organiser files and specifications.
