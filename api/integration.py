"""Explicit integration factories for team-owned predictor and planner callables."""
from collections.abc import Callable
import inspect

from api.main import create_app
from shared.contracts import ActionPlanner, RiskPredictor, Strategy


def create_team_app(
    planner_builder: Callable[..., ActionPlanner],
    predictor_builder: Callable[[int], RiskPredictor] | None = None,
    *,
    predictor_config_id: str | None = None,
    planner_config_id: str | None = None,
):
    """Create fresh team components per run using the run seed."""
    accepts_vuln = "vulnerability_map" in inspect.signature(planner_builder).parameters

    def planner_factory(scenario, seed, strategy):
        if accepts_vuln:
            vuln = scenario.vulnerability_layer.weights if scenario.vulnerability_layer is not None else None
            return planner_builder(seed, strategy, vulnerability_map=vuln)
        return planner_builder(seed, strategy)

    def predictor_factory(scenario, seed, strategy):
        return predictor_builder(seed)

    return create_app(
        planner_factory=planner_factory,
        predictor_factory=predictor_factory if predictor_builder is not None else None,
        predictor_config_id=predictor_config_id,
        planner_config_id=planner_config_id,
    )
