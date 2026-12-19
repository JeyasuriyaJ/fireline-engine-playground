import json

from shared.contracts import GRID_SIZE, Agent, CellState, Environment, Metrics, RunStatus, SimulationState


def mock_state() -> SimulationState:
    """Synthetic contract example, independent of the eventual simulation engine."""
    def grid(value):
        return [[value] * GRID_SIZE for _ in range(GRID_SIZE)]

    states = grid(CellState.UNBURNED)
    states[32][32] = CellState.BURNING
    intensity = grid(0.0)
    intensity[32][32] = 0.5
    environment = Environment(
        elevation_m=grid(1200.0), slope_deg=grid(0.0),
        vegetation_density=grid(0.6), fuel_moisture=grid(0.25),
        burnable_mask=grid(True), temperature_c=28, humidity_pct=40,
        wind_speed_mps=4, wind_direction_deg=270,
    )
    return SimulationState(
        step=0, elapsed_minutes=0, cell_states=states, fire_intensity=intensity,
        remaining_fuel=grid(0.6), environment=environment,
        agents=[Agent(agent_id=1, position=(31, 32), resource_remaining=4,
                      resource_capacity=4, cooldown_steps_remaining=0, available=True)],
        metrics=Metrics(total_unique_burned_ha=1, active_fire_ha=1,
                        containment_time_minutes=None, resource_consumed=0,
                        agent_travel_distance_m=0, remaining_resources=4, status=RunStatus.RUNNING),
    )


if __name__ == "__main__":
    print(json.dumps({"data_source": "synthetic_contract_mock",
                      "state": mock_state().model_dump(mode="json")}))
