"""Offline contract for processed environmental data supplied by Member 2."""
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from pydantic import Field

from engine.spread import IGNITION_INTENSITY, SpreadEngine
from shared.contracts import (
    GRID_SIZE, Agent, CellState, Contract, Coordinate, Environment, Metrics,
    RefillDepot, RunStatus, SimulationState, Weather,
)


class DatasetUnits(Contract):
    elevation_m: Literal["m"]
    slope_deg: Literal["degree"]
    vegetation_density: Literal["fraction"]
    fuel_moisture: Literal["fraction"]
    temperature_c: Literal["degC"]
    humidity_pct: Literal["percent"]
    wind_speed_mps: Literal["m/s"]
    wind_direction_deg: Literal["degree_from_north_meteorological"]


class DatasetProvenance(Contract):
    category: Literal["synthetic", "historical", "organiser"]
    dataset_id: str = Field(min_length=1)
    version: str = Field(min_length=1)
    description: str = Field(min_length=1)


class ProcessedDataset(Contract):
    provenance: DatasetProvenance
    units: DatasetUnits
    environment: Environment


class DatasetScenario(Contract):
    ignition_points: list[Coordinate] = Field(min_length=1)
    duration_steps: int = Field(gt=0, strict=True)
    seed: int = Field(ge=0, strict=True)
    agents: list[Agent] = Field(default_factory=list)
    refill_depots: list[RefillDepot] = Field(default_factory=list)
    weather_schedule: dict[int, Weather] = Field(default_factory=dict)


class SandboxDatasetScenario(DatasetScenario):
    ignition_points: list[Coordinate] = Field(default_factory=list, max_length=0)


@dataclass(frozen=True)
class DatasetRun:
    engine: SpreadEngine
    provenance: DatasetProvenance
    scenario: DatasetScenario


def load_processed_dataset(path: str | Path) -> ProcessedDataset:
    """Load a local JSON file; no network or dataset-specific assumptions."""
    with Path(path).open(encoding="utf-8") as source:
        return ProcessedDataset.model_validate(json.load(source))


def synthetic_processed_fixture() -> ProcessedDataset:
    """Return a labelled development fixture using the shared synthetic environment."""
    from shared.example_state import mock_state

    return ProcessedDataset(
        provenance=DatasetProvenance(
            category="synthetic", dataset_id="synthetic-processed-fixture",
            version="1", description="Generated from the shared synthetic development environment",
        ),
        units=DatasetUnits(
            elevation_m="m", slope_deg="degree", vegetation_density="fraction",
            fuel_moisture="fraction", temperature_c="degC", humidity_pct="percent",
            wind_speed_mps="m/s", wind_direction_deg="degree_from_north_meteorological",
        ),
        environment=mock_state().environment,
    )


def create_dataset_engine(dataset: ProcessedDataset, scenario: DatasetScenario) -> DatasetRun:
    """Build an engine from the validated processed-data contract."""
    dataset = ProcessedDataset.model_validate(dataset.model_dump())
    scenario = type(scenario).model_validate(scenario.model_dump())
    if len(set(scenario.ignition_points)) != len(scenario.ignition_points):
        raise ValueError("ignition points must be unique")
    environment = dataset.environment
    states = [
        [CellState.UNBURNED if burnable else CellState.NON_BURNABLE for burnable in row]
        for row in environment.burnable_mask
    ]
    intensity = [[0.0] * GRID_SIZE for _ in range(GRID_SIZE)]
    fuel = [
        [environment.vegetation_density[r][c] if environment.burnable_mask[r][c] else 0.0
         for c in range(GRID_SIZE)]
        for r in range(GRID_SIZE)
    ]
    for row, col in scenario.ignition_points:
        if not environment.burnable_mask[row][col] or fuel[row][col] <= 0:
            raise ValueError("ignition requires a burnable cell with fuel")
        states[row][col] = CellState.BURNING
        intensity[row][col] = IGNITION_INTENSITY
    state = SimulationState(
        step=0, elapsed_minutes=0, cell_states=states, fire_intensity=intensity,
        remaining_fuel=fuel, environment=environment, agents=scenario.agents,
        refill_depots=scenario.refill_depots,
        metrics=Metrics(
            total_unique_burned_ha=len(scenario.ignition_points),
            active_fire_ha=len(scenario.ignition_points), containment_time_minutes=None,
            resource_consumed=0, agent_travel_distance_m=0,
            remaining_resources=sum(agent.resource_remaining for agent in scenario.agents),
            status=RunStatus.RUNNING,
        ),
    )
    engine = SpreadEngine(
        state, scenario.seed, duration_steps=scenario.duration_steps,
        weather_schedule=scenario.weather_schedule,
    )
    return DatasetRun(engine, dataset.provenance.model_copy(deep=True), scenario.model_copy(deep=True))
