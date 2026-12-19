"""Synthetic ensemble forecast of fire reach over independent simulation seeds."""
from dataclasses import dataclass

import numpy as np

from api.schemas import ScenarioRequest
from engine.datasets import DatasetProvenance
from engine.scenario_loader import build_scenario
from shared.contracts import GRID_SIZE, CellState, RunStatus


@dataclass(frozen=True)
class EnsembleForecast:
    scenario_id: str
    data_source: str
    seeds: tuple[int, ...]
    horizon_steps: int
    reach_probability: list[list[float]]
    standard_error: list[list[float]]
    burned_area_ha: tuple[int, ...]
    contained_runs: int
    time_limited_runs: int
    dataset_provenance: DatasetProvenance | None = None
    dataset_digest: str | None = None


def forecast(scenario: ScenarioRequest, seeds: list[int]) -> EnsembleForecast:
    """Estimate fire reach from step zero with no actions for the given seeds."""
    scenario = ScenarioRequest.model_validate(scenario.model_dump())
    if not seeds or any(type(seed) is not int or seed < 0 for seed in seeds) or len(seeds) != len(set(seeds)):
        raise ValueError("seeds must be distinct nonnegative integers")
    counts = np.zeros((GRID_SIZE, GRID_SIZE), dtype=np.int64)
    areas = []
    contained = 0
    for seed in seeds:
        built = build_scenario(scenario, seed)
        engine = built.engine
        state = engine.snapshot()
        reached = np.asarray(state.cell_states) == CellState.BURNING
        while state.metrics.status == RunStatus.RUNNING:
            state = engine.step()
            reached |= np.asarray(state.cell_states) == CellState.BURNING
        counts += reached
        areas.append(state.metrics.total_unique_burned_ha)
        contained += state.metrics.status == RunStatus.CONTAINED
    probabilities = counts / len(seeds)
    standard_error = np.sqrt(probabilities * (1 - probabilities) / len(seeds))
    return EnsembleForecast(
        scenario_id=scenario.scenario_id,
        data_source=built.data_source,
        seeds=tuple(seeds),
        horizon_steps=scenario.duration_steps,
        reach_probability=probabilities.tolist(),
        standard_error=standard_error.tolist(),
        burned_area_ha=tuple(areas),
        contained_runs=contained,
        time_limited_runs=len(seeds) - contained,
        dataset_provenance=built.dataset_provenance,
        dataset_digest=built.dataset_digest,
    )
