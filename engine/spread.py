"""Deterministic, synchronous wildfire spread on the shared 64 by 64 grid."""
from collections.abc import Mapping, Sequence
import copy
from math import cos, hypot, radians, sin

import numpy as np

from engine.interventions import Interventions, RejectedAction
from shared.contracts import (
    CELL_METRES, GRID_SIZE, STEP_MINUTES, AgentAction, CellState, Coordinate, RunStatus,
    SimulationState, Weather,
)

BASE_HAZARD = 0.9
WIND_COEFFICIENT = 0.12  # per m/s
GRADE_COEFFICIENT = 2.0  # per unit of rise/run
FUEL_PER_STEP = 0.2
IGNITION_INTENSITY = 0.5
OFFSETS = tuple(
    (row, column)
    for row in (-1, 0, 1)
    for column in (-1, 0, 1)
    if row or column
)


def _overlap(delta: int) -> tuple[slice, slice]:
    """Return source and destination spans for one axis, without edge wrap."""
    return slice(max(0, -delta), min(GRID_SIZE, GRID_SIZE - delta)), slice(
        max(0, delta), min(GRID_SIZE, GRID_SIZE + delta)
    )


class SpreadEngine:
    """Advance the forest state under an optional duration and weather schedule."""

    def __init__(
        self, initial_state: SimulationState, seed: int, *,
        duration_steps: int | None = None,
        weather_schedule: Mapping[int, Weather] | None = None,
        refill_depots: Mapping[Coordinate, float] | None = None,
    ):
        self._initial = initial_state.model_copy(deep=True)
        if self._initial.step != 0:
            raise ValueError("spread runs must start at step zero")
        if duration_steps is not None and (type(duration_steps) is not int or duration_steps <= 0):
            raise ValueError("duration_steps must be a positive integer")
        self._duration_steps = duration_steps
        self._weather_schedule = {}
        for step, weather in (weather_schedule or {}).items():
            if type(step) is not int or step < 0 or (duration_steps is not None and step >= duration_steps):
                raise ValueError("weather changes must use step indices within the run")
            self._weather_schedule[step] = Weather.model_validate(weather.model_dump())
        self._weather = Weather.model_validate(
            self._initial.environment.model_dump(include=set(Weather.model_fields)),
        )
        self._rng = np.random.default_rng(seed)
        self._states = np.array(self._initial.cell_states, dtype=np.uint8)
        if np.any(self._states == CellState.CONTAINED):
            raise ValueError("step-zero scenarios cannot start with temporary containment")
        if self._initial.containment_timers:
            raise ValueError("step-zero scenarios cannot start with containment timers")
        self._fuel = np.array(self._initial.remaining_fuel, dtype=float)
        self._intensity = np.array(self._initial.fire_intensity, dtype=float)
        environment = self._initial.environment
        burnable = np.asarray(environment.burnable_mask, dtype=bool)
        burning = self._states == CellState.BURNING
        if np.any(burnable == (self._states == CellState.NON_BURNABLE)):
            raise ValueError("cell states and burnable mask must agree")
        if np.any((self._fuel > 0) & (~burnable | (self._states == CellState.BURNED))):
            raise ValueError("burned and non-burnable cells must have zero remaining fuel")
        if np.any((self._intensity > 0) != burning) or np.any(burning & (self._fuel <= 0)):
            raise ValueError("burning cells require positive intensity and fuel, and other cells require zero intensity")
        self._ever_ignited = burning | (self._states == CellState.BURNED)
        if refill_depots is None:
            refill_depots = {
                depot.position: depot.remaining_stock for depot in self._initial.refill_depots
            }
            if len(refill_depots) != len(self._initial.refill_depots):
                raise ValueError("refill depot positions must be unique")
        self._interventions = Interventions(self._initial.agents, refill_depots)
        self._rejected_actions: tuple[RejectedAction, ...] = ()
        self._step = 0
        self._contained_at = None if burning.any() else 0
        if self.status == RunStatus.RUNNING:
            self._weather = self._weather_schedule.get(0, self._weather)
        self._elevation = np.asarray(environment.elevation_m, dtype=float)
        self._grade_limit = np.tan(np.deg2rad(np.asarray(environment.slope_deg)))
        self._receptivity = np.asarray(environment.vegetation_density) * (
            1 - np.asarray(environment.fuel_moisture)
        )

    @property
    def status(self) -> RunStatus:
        if self._contained_at is not None:
            return RunStatus.CONTAINED
        if self._duration_steps is not None and self._step >= self._duration_steps:
            return RunStatus.TIME_LIMIT
        return RunStatus.RUNNING

    @property
    def rejected_actions(self) -> tuple[RejectedAction, ...]:
        """Rejections from the last completed tick."""
        return self._rejected_actions

    def depot_stocks(self) -> dict[Coordinate, float]:
        """Return a detached view of current refill stock."""
        return self._interventions.depots.copy()

    def set_weather(self, weather: Weather) -> None:
        """Apply weather to the next tick of a running simulation."""
        if self.status != RunStatus.RUNNING:
            raise RuntimeError("cannot update weather for a terminal simulation")
        self._weather = Weather.model_validate(weather.model_dump())

    def fail_agent(self, agent_id: int) -> None:
        """Permanently disable an operational agent without resetting state."""
        if self.status != RunStatus.RUNNING:
            raise RuntimeError("cannot fail an agent in a terminal simulation")
        self._interventions.fail_agent(agent_id)

    def failed_agent_ids(self) -> frozenset[int]:
        return self._interventions.failed_agents

    def inject_ignition(
        self, coord: Coordinate, intensity: float = IGNITION_INTENSITY, *, allow_reopen: bool = False,
    ) -> None:
        """Inject a secondary ignition into an eligible unburned, burnable cell."""
        can_reopen = allow_reopen and self.status == RunStatus.CONTAINED and (
            self._duration_steps is None or self._step < self._duration_steps
        )
        if self.status != RunStatus.RUNNING and not can_reopen:
            raise RuntimeError("cannot inject ignition into a terminal simulation")
        if intensity <= 0 or intensity > 1:
            raise ValueError("secondary ignition intensity must be in (0, 1]")
        r, c = coord
        if not (0 <= r < GRID_SIZE and 0 <= c < GRID_SIZE):
            raise ValueError(f"ignition coordinate {coord} is out of bounds")
        if self._states[r, c] != CellState.UNBURNED:
            raise ValueError(f"cell {coord} is not UNBURNED (state={CellState(int(self._states[r, c])).name})")
        if self._fuel[r, c] <= 0:
            raise ValueError(f"cell {coord} has no burnable fuel")
        self._states[r, c] = CellState.BURNING
        self._intensity[r, c] = float(intensity)
        self._ever_ignited[r, c] = True
        self._contained_at = None

    def clone(self) -> "SpreadEngine":
        """Create an independent deep copy preserving exact RNG, state, and history."""
        cloned = object.__new__(SpreadEngine)
        cloned._initial = self._initial.model_copy(deep=True)
        cloned._duration_steps = self._duration_steps
        cloned._weather_schedule = {k: v.model_copy(deep=True) for k, v in self._weather_schedule.items()}
        cloned._weather = self._weather.model_copy(deep=True)
        cloned._rng = np.random.default_rng(0)
        cloned._rng.bit_generator.state = copy.deepcopy(self._rng.bit_generator.state)
        cloned._states = self._states.copy()
        cloned._fuel = self._fuel.copy()
        cloned._intensity = self._intensity.copy()
        cloned._ever_ignited = self._ever_ignited.copy()
        cloned._interventions = self._interventions.clone()
        cloned._rejected_actions = tuple(self._rejected_actions)
        cloned._step = self._step
        cloned._contained_at = self._contained_at
        cloned._elevation = self._elevation.copy()
        cloned._grade_limit = self._grade_limit.copy()
        cloned._receptivity = self._receptivity.copy()
        return cloned

    def snapshot(self) -> SimulationState:
        """Return a detached snapshot suitable for plugins and JSON serialization."""
        state = self._initial.model_copy(deep=True)
        state.environment = state.environment.model_copy(update=self._weather.model_dump())
        state.step = self._step
        state.elapsed_minutes = self._step * STEP_MINUTES
        state.cell_states = [[CellState(value) for value in row] for row in self._states.tolist()]
        state.remaining_fuel = self._fuel.tolist()
        state.fire_intensity = self._intensity.tolist()
        state.agents = [agent.model_copy(deep=True) for agent in self._interventions.agents.values()]
        state.refill_depots = self._interventions.snapshot_depots()
        state.containment_timers = self._interventions.snapshot_containment(self._step)
        state.metrics.resource_consumed += self._interventions.resource_consumed
        state.metrics.agent_travel_distance_m += self._interventions.travel_distance_m
        state.metrics.remaining_resources = sum(agent.resource_remaining for agent in state.agents)
        state.metrics.total_unique_burned_ha = int(self._ever_ignited.sum())
        state.metrics.active_fire_ha = int(np.count_nonzero(self._states == CellState.BURNING))
        state.metrics.containment_time_minutes = self._contained_at
        state.metrics.status = self.status
        return state

    def ignition_probabilities(self) -> np.ndarray:
        """Return this model's next-tick ignition probabilities before sampling."""
        if self.status != RunStatus.RUNNING:
            return np.zeros((GRID_SIZE, GRID_SIZE), dtype=float)
        environment = self._weather
        downwind = radians((environment.wind_direction_deg + 180) % 360)
        wind_row = -cos(downwind) * environment.wind_speed_mps
        wind_column = sin(downwind) * environment.wind_speed_mps
        weather_factor = float(np.exp(np.clip(
            0.025 * (environment.temperature_c - 25)
            - 0.012 * (environment.humidity_pct - 40), -2, 2,
        )))
        hazards = np.zeros((GRID_SIZE, GRID_SIZE), dtype=float)
        burning_strength = np.where(self._states == CellState.BURNING, self._intensity, 0)
        for dr, dc in OFFSETS:
            source_rows, target_rows = _overlap(dr)
            source_columns, target_columns = _overlap(dc)
            source = (source_rows, source_columns)
            target = (target_rows, target_columns)
            distance_in_cells = hypot(dr, dc)
            grade = (self._elevation[target] - self._elevation[source]) / (CELL_METRES * distance_in_cells)
            grade = np.clip(grade, -self._grade_limit[target], self._grade_limit[target])
            projected_wind = (wind_row * dr + wind_column * dc) / distance_in_cells
            direction = np.exp(np.clip(
                WIND_COEFFICIENT * projected_wind + GRADE_COEFFICIENT * grade, -3, 3,
            ))
            hazards[target] += burning_strength[source] * direction / distance_in_cells

        hazards *= BASE_HAZARD * weather_factor * self._receptivity * self._fuel
        return np.where(self._states == CellState.UNBURNED, -np.expm1(-hazards), 0.0)

    def step(self, actions: Sequence[AgentAction] = ()) -> SimulationState:
        if self._contained_at is not None:
            raise RuntimeError("cannot advance a contained fire")
        if self.status == RunStatus.TIME_LIMIT:
            raise RuntimeError("cannot advance a fire after its time limit")

        self._rejected_actions = self._interventions.apply(
            actions, self._step, self._states, self._fuel, self._intensity,
        )
        burning = self._states == CellState.BURNING
        draws = self._rng.random((GRID_SIZE, GRID_SIZE))
        ignites = draws < self.ignition_probabilities()
        self._fuel[burning] = np.maximum(0, self._fuel[burning] - FUEL_PER_STEP)
        exhausted = burning & (self._fuel <= 1e-12)
        self._fuel[exhausted] = 0.0
        self._states[exhausted] = CellState.BURNED
        self._states[ignites] = CellState.BURNING
        self._intensity[burning] = np.where(
            exhausted[burning], 0.0, 0.25 + 0.75 * self._fuel[burning],
        )
        self._intensity[ignites] = IGNITION_INTENSITY
        self._ever_ignited |= ignites

        self._step += 1
        self._interventions.release_expired(self._step, self._states, self._intensity)
        if not np.any(self._states == CellState.BURNING) and not self._interventions.has_suppressed_fire():
            self._contained_at = self._step * STEP_MINUTES
        if self.status == RunStatus.RUNNING:
            self._weather = self._weather_schedule.get(self._step, self._weather)
        return self.snapshot()
