"""Opt-in mock planners for integration demonstrations."""
from api.integration import create_team_app
from shared.contracts import GRID_SIZE, ActionType, AgentAction, CellState, Strategy

MOCK_PLANNER_ID = "synthetic-mock-v1"


def build_mock_planner(seed: int, strategy: Strategy):
    """Return a deterministic mock implementing the shared planner interface."""
    def plan_actions(simulation_state, risk_map, agents, selected_strategy):
        if selected_strategy != strategy:
            raise ValueError("planner strategy does not match its configured strategy")
        if strategy == Strategy.BASELINE:
            return []

        actions = []
        assigned = set()
        for agent in sorted(agents, key=lambda item: item.agent_id):
            if not agent.available or agent.cooldown_steps_remaining or agent.resource_remaining < 1:
                continue
            row, column = agent.position
            candidates = [
                (r, c)
                for r, c in ((row, column), (row - 1, column), (row, column - 1),
                             (row, column + 1), (row + 1, column))
                if 0 <= r < GRID_SIZE and 0 <= c < GRID_SIZE
                and simulation_state.cell_states[r][c] == CellState.BURNING
                and (r, c) not in assigned
            ]
            if candidates:
                target = min(candidates)
                assigned.add(target)
                actions.append(AgentAction(
                    agent_id=agent.agent_id,
                    action_type=ActionType.SUPPRESS,
                    target=target,
                    resource_amount=1,
                    reason="Synthetic mock: suppress a reachable burning cell",
                ))
        return actions

    return plan_actions


def create_mock_app():
    """Run only when an explicitly labelled mock-planner demonstration is needed."""
    return create_team_app(build_mock_planner, planner_config_id=MOCK_PLANNER_ID)
