"""Run paired synthetic benchmarks using externally supplied strategy planners."""
from collections.abc import Callable

from api.schemas import CompareRequest, CompareResponse, PairedResult, ScenarioRequest
from engine.planning import advance_with_planner
from engine.scenario_loader import BuiltScenario, build_scenario
from shared.contracts import ActionPlanner, Metrics, RiskPredictor, RunStatus, Strategy

PlannerFactory = Callable[[ScenarioRequest, int, Strategy], ActionPlanner]
PredictorFactory = Callable[[ScenarioRequest, int, Strategy], RiskPredictor | None]


def _improvement(baseline: float | None, optimised: float | None) -> float | None:
    if baseline is None or optimised is None or baseline == 0:
        return None
    return 100.0 * (baseline - optimised) / baseline


def _run(
    scenario: ScenarioRequest,
    seed: int,
    strategy: Strategy,
    planner_factory: PlannerFactory,
    predictor_factory: PredictorFactory | None,
) -> tuple[Metrics, BuiltScenario]:
    built = build_scenario(scenario, seed)
    engine = built.engine
    planner = planner_factory(scenario.model_copy(deep=True), seed, strategy)
    # A paired comparison fixes predictor configuration across both strategies.
    predictor = predictor_factory(scenario.model_copy(deep=True), seed, Strategy.BASELINE) if predictor_factory else None
    state = engine.snapshot()
    while state.metrics.status == RunStatus.RUNNING:
        result = advance_with_planner(engine, planner, strategy, predictor)
        if predictor is not None and result.risk.metadata.source != "trained":
            raise ValueError("configured predictor failed during comparison")
        if result.rejected_actions:
            raise ValueError(
                f"{strategy.value} planner produced rejected actions at step {state.step}: "
                f"{result.rejected_actions}"
            )
        state = result.state
    return state.metrics, built


def compare(
    request: CompareRequest,
    planner_factory: PlannerFactory,
    predictor_factory: PredictorFactory | None = None,
    *,
    predictor_config_id: str | None = None,
    planner_config_id: str | None = None,
) -> CompareResponse:
    """Create a fresh engine and independent planner for every scenario/seed/strategy."""
    request = CompareRequest.model_validate(request.model_dump())
    pairs = []
    if predictor_config_id is not None and not predictor_config_id.strip():
        raise ValueError("predictor_config_id must be nonempty")
    if planner_config_id is not None and not planner_config_id.strip():
        raise ValueError("planner_config_id must be nonempty")
    predictor_config = predictor_config_id or (
        f"{getattr(predictor_factory, '__module__', type(predictor_factory).__module__)}."
        f"{getattr(predictor_factory, '__qualname__', type(predictor_factory).__qualname__)}"
        if predictor_factory else "engine heuristic"
    )
    for scenario_index, scenario in enumerate(request.scenarios):
        for seed in request.seeds:
            baseline, baseline_scenario = _run(scenario, seed, Strategy.BASELINE, planner_factory, predictor_factory)
            optimised, optimised_scenario = _run(scenario, seed, Strategy.OPTIMISED, planner_factory, predictor_factory)
            if (baseline_scenario.data_source, baseline_scenario.dataset_digest) != (
                optimised_scenario.data_source, optimised_scenario.dataset_digest
            ):
                raise ValueError("paired runs have different dataset inputs")
            pairs.append(PairedResult(
                scenario_id=scenario.scenario_id,
                scenario_index=scenario_index,
                scenario_config=scenario,
                predictor_config=predictor_config,
                planner_config=planner_config_id,
                data_source=baseline_scenario.data_source,
                dataset_provenance=baseline_scenario.dataset_provenance,
                dataset_digest=baseline_scenario.dataset_digest,
                seed=seed,
                baseline=baseline,
                optimised=optimised,
                burned_area_improvement_pct=_improvement(
                    baseline.total_unique_burned_ha, optimised.total_unique_burned_ha,
                ),
                containment_time_improvement_pct=_improvement(
                    baseline.containment_time_minutes, optimised.containment_time_minutes,
                ),
                resource_improvement_pct=_improvement(
                    baseline.resource_consumed, optimised.resource_consumed,
                ),
                travel_improvement_pct=_improvement(
                    baseline.agent_travel_distance_m, optimised.agent_travel_distance_m,
                ),
            ))
    return CompareResponse(pairs=pairs)
