"""Explicit integration factories for team-owned predictor and planner callables."""
from collections.abc import Callable
import inspect

from api.main import create_app
from api.schemas import SandboxScenario
from shared.contracts import ActionPlanner, RiskPredictor, Strategy


def create_team_app(
    planner_builder: Callable[..., ActionPlanner],
    predictor_builder: Callable[[int], RiskPredictor] | None = None,
    *,
    predictor_config_id: str | None = None,
    planner_config_id: str | None = None,
):
    """Create fresh team components per run using the run seed."""
    parameters = inspect.signature(planner_builder).parameters

    def planner_factory(scenario, seed, strategy):
        options = {}
        if "vulnerability_map" in parameters:
            options["vulnerability_map"] = scenario.vulnerability_layer.weights if scenario.vulnerability_layer is not None else None
        if isinstance(scenario, SandboxScenario):
            for option in ("dispatch_quiet_fires", "distant_response"):
                if option in parameters:
                    options[option] = True
        return planner_builder(seed, strategy, **options)

    def predictor_factory(scenario, seed, strategy):
        return predictor_builder(seed)

    return create_app(
        planner_factory=planner_factory,
        predictor_factory=predictor_factory if predictor_builder is not None else None,
        predictor_config_id=predictor_config_id,
        planner_config_id=planner_config_id,
    )
