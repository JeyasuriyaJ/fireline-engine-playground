"""Deterministic intervention rules owned by the simulation engine."""
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

import numpy as np
from pydantic import TypeAdapter, ValidationError

from shared.contracts import (
    CELL_METRES, ActionType, Agent, AgentAction, Amount, CellState,
    ContainmentTimer, Coordinate, RefillDepot,
)

SUPPRESSION_COST = 1.0
SUPPRESSION_STEPS = 2
SERVICE_COOLDOWN_STEPS = 1
REFILL_PER_STEP = 2.0

_DEPOTS = TypeAdapter(dict[Coordinate, Amount])


@dataclass(frozen=True)
class RejectedAction:
    agent_id: int
    reason: str


class Interventions:
    def __init__(self, agents: Sequence[Agent], depots: Mapping[Coordinate, float]):
        self.agents = {agent.agent_id: Agent.model_validate(agent.model_dump()) for agent in agents}
        if len(self.agents) != len(agents):
            raise ValueError("agent IDs must be unique")
        self.depots = _DEPOTS.validate_python(dict(depots))
        self.resource_consumed = 0.0
        self.travel_distance_m = 0.0
        self._release_steps: dict[Coordinate, int] = {}
        self._held_fire: dict[Coordinate, float] = {}
        self._failed_agents: set[int] = set()

    def clone(self) -> "Interventions":
        copied = Interventions([], {})
        copied.agents = {k: v.model_copy(deep=True) for k, v in self.agents.items()}
        copied.depots = dict(self.depots)
        copied.resource_consumed = self.resource_consumed
        copied.travel_distance_m = self.travel_distance_m
        copied._release_steps = dict(self._release_steps)
        copied._held_fire = dict(self._held_fire)
        copied._failed_agents = set(self._failed_agents)
        return copied

    def fail_agent(self, agent_id: int) -> Agent:
        agent = self.agents.get(agent_id)
        if agent is None:
            raise ValueError(f"unknown agent_id: {agent_id}")
        if agent_id in self._failed_agents:
            raise ValueError(f"agent {agent_id} has already permanently failed")
        self._failed_agents.add(agent_id)
        agent.available = False
        return agent.model_copy(deep=True)

    @property
    def failed_agents(self) -> frozenset[int]:
        return frozenset(self._failed_agents)

    def snapshot_depots(self) -> list[RefillDepot]:
        return [
            RefillDepot(position=position, remaining_stock=stock)
            for position, stock in sorted(self.depots.items())
        ]

    def snapshot_containment(self, step: int) -> list[ContainmentTimer]:
        return [
            ContainmentTimer(position=position, release_step=release, remaining_steps=release - step,
                             held_fire_intensity=self._held_fire.get(position, 0.0))
            for position, release in sorted(self._release_steps.items())
        ]

    def apply(
        self, actions: Sequence[AgentAction], step: int,
        states: np.ndarray, fuel: np.ndarray, intensity: np.ndarray,
    ) -> tuple[RejectedAction, ...]:
        cooling = [agent for agent in self.agents.values() if agent.cooldown_steps_remaining]
        counts = Counter(action.agent_id for action in actions)
        rejected = []
        for action in sorted(actions, key=lambda action: action.agent_id):
            if counts[action.agent_id] > 1:
                reason = "agent has multiple actions this tick"
            else:
                try:
                    validated = AgentAction.model_validate(action.model_dump())
                except ValidationError:
                    reason = "invalid action payload"
                else:
                    reason = self._apply_one(validated, step, states, fuel, intensity)
            if reason:
                rejected.append(RejectedAction(action.agent_id, reason))
        for agent in cooling:
            agent.cooldown_steps_remaining -= 1
        return tuple(rejected)

    def _apply_one(
        self, action: AgentAction, step: int,
        states: np.ndarray, fuel: np.ndarray, intensity: np.ndarray,
    ) -> str | None:
        agent = self.agents.get(action.agent_id)
        if agent is None:
            return "unknown agent"
        target = action.target
        kind = action.action_type
        distance = sum(abs(a - b) for a, b in zip(agent.position, target))
        if kind == ActionType.WAIT:
            return "wait target must be the agent position" if distance else None
        if agent.agent_id in self._failed_agents:
            return "agent has permanently failed"
        if not agent.available:
            return "agent is unavailable"
        if agent.cooldown_steps_remaining:
            return "agent is on cooldown"

        if kind == ActionType.MOVE:
            if distance != 1:
                return "move requires one orthogonal cell"
            if states[target] in (CellState.BURNING, CellState.NON_BURNABLE):
                return "move target is blocked"
            agent.position = target
            self.travel_distance_m += CELL_METRES
        elif kind == ActionType.SUPPRESS:
            if distance > 1:
                return "suppression target is out of reach"
            if states[target] not in (CellState.UNBURNED, CellState.BURNING) or fuel[target] <= 0:
                return "target has no eligible fuel to suppress"
            if action.resource_amount < SUPPRESSION_COST:
                return "suppression requires at least one resource unit"
            if action.resource_amount > agent.resource_remaining:
                return "insufficient onboard resources"
            agent.resource_remaining -= action.resource_amount
            self.resource_consumed += action.resource_amount
            agent.cooldown_steps_remaining = SERVICE_COOLDOWN_STEPS
            self._release_steps[target] = step + SUPPRESSION_STEPS
            if states[target] == CellState.BURNING:
                self._held_fire[target] = float(intensity[target])
            states[target] = CellState.CONTAINED
            intensity[target] = 0.0
        elif kind == ActionType.REFILL:
            if distance or target not in self.depots:
                return "refill requires the agent to be at a depot"
            missing = agent.resource_capacity - agent.resource_remaining
            if missing <= 0:
                return "onboard capacity is full"
            stock = self.depots[target]
            if stock <= 0:
                return "depot stock is empty"
            amount = min(missing, stock, REFILL_PER_STEP)
            agent.resource_remaining = min(agent.resource_capacity, agent.resource_remaining + amount)
            self.depots[target] -= amount
            agent.cooldown_steps_remaining = SERVICE_COOLDOWN_STEPS
        return None

    def release_expired(self, step: int, states: np.ndarray, intensity: np.ndarray) -> None:
        expired = [target for target, release in self._release_steps.items() if release <= step]
        for target in expired:
            held = self._held_fire.pop(target, 0.0)
            states[target] = CellState.BURNING if held else CellState.UNBURNED
            intensity[target] = held
            del self._release_steps[target]

    def has_suppressed_fire(self) -> bool:
        return bool(self._held_fire)
