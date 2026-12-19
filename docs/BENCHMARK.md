# Paired strategy benchmarking

The engine.benchmark.compare function accepts a CompareRequest and a planner factory. The factory signature is (scenario, seed, strategy) -> plan_actions callable. It is called separately for each run so the caller can construct independent planner state. The same scenario configuration, ignition cells, weather schedule, initial agents, refill stock, duration and seed are used for both strategies. Full-grid random draws are shared by cell and tick for each paired seed. A predictor factory may also create an independent predictor per run.

The result is a CompareResponse containing one PairedResult per scenario and seed, with both complete Metrics objects. Percent improvement is 100 times (baseline - optimised) divided by baseline. Negative values report regressions. A zero baseline or unavailable metric produces null. In particular a time-limited run has no containment time, so a containment-time percentage is undefined unless both runs contain the fire. Active area and onboard remaining resources are available in each Metrics object.

Planner exceptions and rejected actions stop the benchmark with an error. A caller should not treat that failed run as a comparison result. Each pair contains scenario_index, the full scenario_config, seed and predictor factory identifier. The comparison is a synthetic scenario benchmark until organiser datasets are integrated. A factory should produce deterministic independent planners and predictors for a given scenario and seed.

Reproduce the no-action framework check:

    .\.venv\Scripts\python.exe -m engine.benchmark_example

This example uses the same no-action test callable for both strategy labels, with synthetic presets and heuristic risk. It measures framework consistency and provides no evidence of Member 3 planner performance. It prints the complete input and per-pair output in JSON. In the verified four-step run, both labels reached the time limit in every pair:

| Synthetic preset | Seed | Burned hectares, each strategy | Active hectares, each strategy |
|---|---:|---:|---:|
| flat | 7 | 4 | 3 |
| flat | 19 | 9 | 6 |
| ridge with wind change | 7 | 22 | 20 |
| ridge with wind change | 19 | 28 | 23 |

Every run used zero resource and zero travel, retained four onboard units, and had no containment time. The reported burned-area difference was 0% for each pair. Resource, travel and containment percentages were null.

To use Member 3's implementation, supply a factory that constructs a fresh planner callable for each invocation:

    from engine.benchmark import compare
    # from member3_package import make_planner
    # result = compare(request, lambda scenario, seed, strategy: make_planner(seed=seed))
    # print(result.model_dump_json(indent=2))

Run tests with:

    .\.venv\Scripts\python.exe -m pytest tests/test_engine.py tests/test_integration.py -q
