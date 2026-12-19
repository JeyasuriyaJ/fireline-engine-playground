"""Reproduce a paired benchmark using a no-action test planner."""
import json

from api.schemas import CompareRequest
from engine.benchmark import compare


def no_action_factory(scenario, seed, strategy):
    def no_action_planner(simulation_state, risk_map, agents, selected_strategy):
        return []
    return no_action_planner


def main():
    request = CompareRequest.model_validate({
        "scenarios": [
            {"scenario_id": "synthetic_flat", "ignition_points": [[32, 32]], "duration_steps": 4},
            {
                "scenario_id": "synthetic_ridge",
                "ignition_points": [[12, 12], [50, 50]],
                "duration_steps": 4,
                "weather_changes": [{
                    "step": 1,
                    "weather": {
                        "temperature_c": 35, "humidity_pct": 20,
                        "wind_speed_mps": 8, "wind_direction_deg": 90,
                    },
                }],
            },
        ],
        "seeds": [7, 19],
    })
    result = compare(request, no_action_factory)
    print(json.dumps({
        "planner": "synthetic no-action test callable for both strategies",
        "risk_source": "heuristic",
        "request": request.model_dump(mode="json"),
        "result": result.model_dump(mode="json"),
    }, indent=2))


if __name__ == "__main__":
    main()
