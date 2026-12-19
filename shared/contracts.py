from enum import Enum, IntEnum
from typing import Annotated, Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field, model_validator

GRID_SIZE = 64
CELL_METRES = 100
STEP_MINUTES = 10

Index = Annotated[int, Field(ge=0, lt=GRID_SIZE, strict=True)]
Coordinate = tuple[Index, Index]
Fraction = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]
Finite = Annotated[float, Field(allow_inf_nan=False)]
Amount = Annotated[float, Field(ge=0, allow_inf_nan=False)]
Count = Annotated[int, Field(ge=0, strict=True)]
Row = Annotated[list[Fraction], Field(min_length=GRID_SIZE, max_length=GRID_SIZE)]
RiskMap = Annotated[list[Row], Field(min_length=GRID_SIZE, max_length=GRID_SIZE)]


class CellState(IntEnum):
    UNBURNED = 0
    BURNING = 1
    BURNED = 2
    CONTAINED = 3
    NON_BURNABLE = 4


class ActionType(str, Enum):
    MOVE = "move"
    SUPPRESS = "suppress"
    REFILL = "refill"
    WAIT = "wait"


class Strategy(str, Enum):
    BASELINE = "baseline"
    OPTIMISED = "optimised"


class RunStatus(str, Enum):
    RUNNING = "running"
    CONTAINED = "contained"
    TIME_LIMIT = "time_limit"


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Weather(Contract):
    temperature_c: Finite
    humidity_pct: Annotated[float, Field(ge=0, le=100)]
    wind_speed_mps: Amount
    wind_direction_deg: Annotated[float, Field(ge=0, lt=360)]


class Environment(Weather):
    elevation_m: list[list[Finite]]
    slope_deg: list[list[Annotated[float, Field(ge=0, le=90)]]]
    vegetation_density: RiskMap
    fuel_moisture: RiskMap
    burnable_mask: list[list[Annotated[bool, Field(strict=True)]]]

    @model_validator(mode="after")
    def validate_shapes(self):
        for name in ("elevation_m", "slope_deg", "burnable_mask"):
            grid = getattr(self, name)
            if len(grid) != GRID_SIZE or any(len(row) != GRID_SIZE for row in grid):
                raise ValueError(f"{name} must be 64 by 64")
        return self


class Agent(Contract):
    agent_id: Count
    position: Coordinate
    resource_remaining: Amount
    resource_capacity: Amount
    cooldown_steps_remaining: Count
    available: bool

    @model_validator(mode="after")
    def validate_capacity(self):
        if self.resource_remaining > self.resource_capacity:
            raise ValueError("resource_remaining exceeds resource_capacity")
        return self


class RefillDepot(Contract):
    position: Coordinate
    remaining_stock: Amount


class ContainmentTimer(Contract):
    position: Coordinate
    release_step: Count
    remaining_steps: Annotated[int, Field(gt=0, strict=True)]
    held_fire_intensity: Fraction = 0


class AgentAction(Contract):
    agent_id: Count
    action_type: ActionType
    target: Coordinate
    resource_amount: Amount
    reason: Annotated[str, Field(min_length=1)]
    assigned_target: Coordinate | None = None
    route: list[Coordinate] = Field(default_factory=list, max_length=GRID_SIZE ** 2)

    @model_validator(mode="after")
    def validate_amount(self):
        if (self.resource_amount > 0) != (self.action_type == ActionType.SUPPRESS):
            raise ValueError("suppression requires a positive amount; other actions require zero")
        return self


class Metrics(Contract):
    total_unique_burned_ha: Count
    active_fire_ha: Count
    containment_time_minutes: Count | None
    resource_consumed: Amount
    agent_travel_distance_m: Amount
    remaining_resources: Amount
    status: RunStatus


StateRow = Annotated[list[CellState], Field(min_length=GRID_SIZE, max_length=GRID_SIZE)]


class SimulationState(Contract):
    step: Count
    elapsed_minutes: Count
    cell_states: Annotated[list[StateRow], Field(min_length=GRID_SIZE, max_length=GRID_SIZE)]
    fire_intensity: RiskMap
    remaining_fuel: RiskMap
    environment: Environment
    agents: list[Agent]
    metrics: Metrics
    refill_depots: list[RefillDepot] = Field(default_factory=list)
    containment_timers: list[ContainmentTimer] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_clock(self):
        if self.elapsed_minutes != self.step * STEP_MINUTES:
            raise ValueError("elapsed_minutes must equal step times 10")
        return self


class RiskMetadata(Contract):
    source: Literal["trained", "heuristic"]
    meaning: Annotated[str, Field(min_length=1)]
    horizon_steps: Annotated[int, Field(gt=0)]


class RiskPredictor(Protocol):
    def __call__(self, environment_data: Environment, simulation_state: SimulationState) -> RiskMap: ...


class ActionPlanner(Protocol):
    def __call__(
        self, simulation_state: SimulationState, risk_map: RiskMap,
        agents: list[Agent], strategy: Strategy,
    ) -> list[AgentAction]: ...
