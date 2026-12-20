"""Resolve a scenario request into a fresh engine and data provenance."""
from dataclasses import dataclass
import hashlib
import json

from api.schemas import SandboxScenario, ScenarioRequest
from engine.datasets import DatasetProvenance, DatasetScenario, SandboxDatasetScenario, create_dataset_engine
from engine.scenarios import DATA_SOURCE, create_scenario
from engine.spread import SpreadEngine


@dataclass(frozen=True)
class BuiltScenario:
    engine: SpreadEngine
    data_source: str
    dataset_provenance: DatasetProvenance | None = None
    dataset_digest: str | None = None


def build_scenario(scenario: ScenarioRequest, seed: int) -> BuiltScenario:
    """Create an isolated run from either a preset or embedded processed data."""
    schedule = {change.step: change.weather for change in scenario.weather_changes}
    if scenario.processed_dataset is None:
        engine = create_scenario(
            scenario.scenario_id, scenario.ignition_points, seed=seed,
            duration_steps=scenario.duration_steps, weather_schedule=schedule,
        )
        return BuiltScenario(engine=engine, data_source=DATA_SOURCE)

    dataset = scenario.processed_dataset
    encoded = json.dumps(
        dataset.model_dump(mode="json"), sort_keys=True, separators=(",", ":"), allow_nan=False,
    ).encode("utf-8")
    config_type = SandboxDatasetScenario if isinstance(scenario, SandboxScenario) else DatasetScenario
    dataset_scenario = config_type(
        ignition_points=scenario.ignition_points, duration_steps=scenario.duration_steps,
        seed=seed, agents=scenario.agents, refill_depots=scenario.refill_depots,
        weather_schedule=schedule,
    )
    run = create_dataset_engine(dataset, dataset_scenario)
    return BuiltScenario(
        engine=run.engine, data_source=run.provenance.category,
        dataset_provenance=run.provenance,
        dataset_digest=hashlib.sha256(encoded).hexdigest(),
    )
