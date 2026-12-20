"""Synthetic Command Centre deployment using the controlled exercise terrain."""

from api.schemas import SandboxDeployment, SandboxRunRequest
from engine.datasets import DatasetProvenance, ProcessedDataset, synthetic_processed_fixture
from engine.scenarios import create_scenario
from engine.vulnerability import synthetic_settlement_layer
from shared.contracts import Agent, Coordinate, GRID_SIZE, RefillDepot


def build_sandbox_request(deployment: SandboxDeployment) -> SandboxRunRequest:
    environment = create_scenario('synthetic_controlled', [(32, 32)], seed=0, duration_steps=1).snapshot().environment
    environment.temperature_c = 32
    environment.humidity_pct = 55
    environment.wind_speed_mps = 3
    environment.wind_direction_deg = 270
    environment.fuel_moisture = [[0.55] * GRID_SIZE for _ in range(GRID_SIZE)]
    for row in range(3):
        for col in range(3):
            environment.burnable_mask[row][col] = False

    candidates = sorted(
        ((r, c) for r in range(GRID_SIZE) for c in range(GRID_SIZE) if environment.burnable_mask[r][c]),
        key=lambda cell: (abs(cell[0] - 32) + abs(cell[1] - 32), cell),
    )

    def positions(kind: str, manual: list[Coordinate] | None, count: int, preferred: list[Coordinate]):
        if manual is not None:
            if len(manual) != count or len(set(manual)) != count:
                raise ValueError(f'Place exactly {count} distinct {kind} locations')
            if any(not environment.burnable_mask[r][c] for r, c in manual):
                raise ValueError(f'{kind} locations must be on traversable terrain')
            return manual
        result: list[Coordinate] = []
        for coord in preferred + candidates:
            if len(result) == count:
                break
            if coord in preferred or all(max(abs(coord[0] - r), abs(coord[1] - c)) >= 3 for r, c in result):
                if coord not in result and environment.burnable_mask[coord[0]][coord[1]]:
                    result.append(coord)
        return result

    crews = positions('firefighter', deployment.crew_positions, deployment.crew_count,
                      [(31, 32), (35, 34), (31, 35), (34, 31), (36, 36)])
    depots = positions('depot', deployment.depot_positions, deployment.depot_count, [(31, 32), (34, 36)])
    return SandboxRunRequest(
        scenario_id='interactive_sandbox', seed=deployment.seed, duration_steps=deployment.duration_steps,
        processed_dataset=ProcessedDataset(
            provenance=DatasetProvenance(category='synthetic', dataset_id='interactive-sandbox', version='1',
                                         description='Controlled terrain for interactive synthetic exercises'),
            units=synthetic_processed_fixture().units, environment=environment,
        ),
        agents=[Agent(agent_id=index, position=cell, resource_remaining=deployment.crew_capacity,
                      resource_capacity=deployment.crew_capacity, cooldown_steps_remaining=0,
                      available=True) for index, cell in enumerate(crews, 1)],
        refill_depots=[RefillDepot(position=cell, remaining_stock=deployment.depot_capacity) for cell in depots],
        vulnerability_layer=synthetic_settlement_layer(),
    )
