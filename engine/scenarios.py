"""Create offline synthetic Fireline runs from the shared development fixture."""
from collections.abc import Mapping, Sequence
from math import atan, degrees

from pydantic import TypeAdapter

from engine.spread import IGNITION_INTENSITY, SpreadEngine
from shared.contracts import CELL_METRES, GRID_SIZE, CellState, Coordinate, SimulationState, Weather
from shared.example_state import mock_state

DATA_SOURCE = "synthetic"
PRESET_IDS = ("synthetic_flat", "synthetic_ridge", "synthetic_settlement", "wind_shift_challenge",
              "synthetic_controlled", "synthetic_escalating")
SYNTHETIC_DEPOT = (31, 32)
SYNTHETIC_DEPOT_STOCK = 3.0
_IGNITIONS = TypeAdapter(list[Coordinate])


def _add_ridge(state: SimulationState) -> None:
    """Add positive eastward grade and an interrupted north-south firebreak."""
    environment = state.environment
    grade = 0.1
    slope_deg = degrees(atan(grade))
    for row in range(GRID_SIZE):
        for column in range(GRID_SIZE):
            environment.elevation_m[row][column] += column * CELL_METRES * grade
            environment.slope_deg[row][column] = slope_deg
            if column == 28 and not 30 <= row <= 33:
                environment.burnable_mask[row][column] = False
                state.remaining_fuel[row][column] = 0.0


def create_scenario(
    scenario_id: str,
    ignition_points: Sequence[Coordinate],
    *,
    seed: int,
    duration_steps: int,
    weather_schedule: Mapping[int, Weather] | None = None,
) -> SpreadEngine:
    """Build a fresh run using an explicitly synthetic terrain preset."""
    if scenario_id not in PRESET_IDS:
        raise ValueError(f"unknown scenario preset: {scenario_id}")
    points = _IGNITIONS.validate_python(ignition_points)
    if not points or len(points) != len(set(points)):
        raise ValueError("provide at least one ignition point and no duplicates")

    state = mock_state()
    if scenario_id in ("synthetic_ridge", "synthetic_settlement", "wind_shift_challenge"):
        _add_ridge(state)
    state.cell_states = [
        [CellState.UNBURNED if burnable else CellState.NON_BURNABLE for burnable in row]
        for row in state.environment.burnable_mask
    ]
    state.fire_intensity = [[0.0] * GRID_SIZE for _ in range(GRID_SIZE)]
    for row, column in points:
        if not state.environment.burnable_mask[row][column] or state.remaining_fuel[row][column] <= 0:
            raise ValueError(f"ignition point [{row}, {column}] has no burnable fuel")
        state.cell_states[row][column] = CellState.BURNING
        state.fire_intensity[row][column] = IGNITION_INTENSITY

    return SpreadEngine(
        state, seed, duration_steps=duration_steps, weather_schedule=weather_schedule,
        refill_depots={SYNTHETIC_DEPOT: SYNTHETIC_DEPOT_STOCK},
    )
