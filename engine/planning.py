"""Integrate an external action planner without exposing mutable engine state."""
from dataclasses import dataclass

from pydantic import TypeAdapter

from engine.interventions import RejectedAction
from engine.risk import RiskResult, predict_risk
from engine.spread import SpreadEngine
from shared.contracts import ActionPlanner, AgentAction, RiskPredictor, RunStatus, SimulationState, Strategy

_ACTIONS = TypeAdapter(list[AgentAction])


class PlanningError(RuntimeError):
    """The planner did not produce a usable action list."""


@dataclass(frozen=True)
class PlannedStep:
    state: SimulationState
    risk: RiskResult
    recommendations: tuple[AgentAction, ...]
    rejected_actions: tuple[RejectedAction, ...]


def advance_with_planner(
    engine: SpreadEngine,
    planner: ActionPlanner,
    strategy: Strategy,
    predictor: RiskPredictor | None = None,
    *,
    risk_result: RiskResult | None = None,
) -> PlannedStep:
    """Plan from the current snapshot, then let the engine validate and apply actions."""
    strategy = Strategy(strategy)
    snapshot = engine.snapshot()
    if snapshot.metrics.status != RunStatus.RUNNING:
        raise RuntimeError("cannot plan for a terminal simulation")

    risk = risk_result if risk_result is not None else predict_risk(engine, predictor)
    try:
        recommendations = planner(
            snapshot.model_copy(deep=True),
            [row.copy() for row in risk.risk_map],
            [agent.model_copy(deep=True) for agent in snapshot.agents],
            strategy,
        )
        if not isinstance(recommendations, list):
            raise ValueError("planner must return a list of actions")
        actions = _ACTIONS.validate_python([
            item.model_dump() if isinstance(item, AgentAction) else item
            for item in recommendations
        ])
    except Exception as exc:
        raise PlanningError(f"planner failed: {exc}") from exc

    state = engine.step(actions)
    return PlannedStep(
        state=state,
        risk=risk,
        recommendations=tuple(action.model_copy(deep=True) for action in actions),
        rejected_actions=engine.rejected_actions,
    )
