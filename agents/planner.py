"""Deterministic, offline planners. Recommendations never mutate engine state."""
import heapq

from shared.contracts import AgentAction, CellState, Strategy

PLANNER_ID = "astar-greedy-v1"


def neighbours(p):
    r, c = p
    return [(a, b) for a, b in ((r-1, c), (r, c-1), (r, c+1), (r+1, c))
            if 0 <= a < 64 and 0 <= b < 64]


def astar(states, start, goals):
    """Shortest orthogonal path to any goal, excluding burning/barrier cells."""
    goals = set(goals)
    if not goals:
        return None
    def heuristic(p):
        return min(abs(p[0]-q[0])+abs(p[1]-q[1]) for q in goals)
    queue = [(heuristic(start), 0, start)]
    costs, previous = {start: 0}, {}
    while queue:
        _, cost, p = heapq.heappop(queue)
        if cost != costs[p]:
            continue
        if p in goals:
            path = [p]
            while p != start:
                p = previous[p]
                path.append(p)
            return path[::-1]
        for q in neighbours(p):
            if states[q[0]][q[1]] in (CellState.BURNING, CellState.NON_BURNABLE):
                continue
            if cost + 1 < costs.get(q, float("inf")):
                costs[q], previous[q] = cost + 1, p
                heapq.heappush(queue, (cost+1+heuristic(q), cost+1, q))
    return None


def build_planner(seed, strategy):
    strategy = Strategy(strategy)

    def plan(state, risk, agents, selected_strategy):
        if Strategy(selected_strategy) != strategy:
            raise ValueError("strategy mismatch")
        cells = state.cell_states
        fires = {(r, c) for r in range(64) for c in range(64) if cells[r][c] == CellState.BURNING}
        reserved = set()
        stocks = {d.position: d.remaining_stock for d in state.refill_depots}
        actions = []
        for agent in sorted(agents, key=lambda a: a.agent_id):
            p = agent.position
            def emit(kind, target, reason):
                actions.append(AgentAction(agent_id=agent.agent_id, action_type=kind,
                    target=target, resource_amount=1 if kind == "suppress" else 0, reason=reason))
            if not agent.available or agent.cooldown_steps_remaining:
                emit("wait", p, "Unavailable or cooling down")
                continue
            if agent.resource_remaining < 1:
                depots = {q for q, stock in stocks.items() if stock > 0}
                path = astar(cells, p, depots) if agent.resource_capacity >= 1 else None
                if path and len(path) == 1:
                    amount = min(2, stocks[p], agent.resource_capacity-agent.resource_remaining)
                    stocks[p] -= amount
                    emit("refill", p, "Refill from finite depot stock")
                elif path:
                    emit("move", path[1], "A* route to stocked depot")
                else:
                    emit("wait", p, "No reachable stocked depot")
                continue
            targets = fires - reserved
            goals = {}
            for target in sorted(targets):
                for q in [target] + neighbours(target):
                    if q == p or cells[q[0]][q[1]] not in (1, 4):
                        goals.setdefault(q, []).append(target)
            if strategy == Strategy.BASELINE:
                path = astar(cells, p, goals)
                target = min(goals[path[-1]]) if path else None
            else:
                # Rank threats by neighbouring ignition risk and fuel, discounted by travel.
                def utility(t):
                    r, c = t
                    threat = sum(risk[a][b] * state.remaining_fuel[a][b]
                                 for a in range(max(0,r-1), min(64,r+2))
                                 for b in range(max(0,c-1), min(64,c+2)))
                    return 0.1 + threat
                candidates = sorted(targets, key=lambda t: (
                    -utility(t)/(1+max(0,abs(p[0]-t[0])+abs(p[1]-t[1])-1)), t))[:12]
                choices = []
                for t in candidates:
                    route = astar(cells, p, [q for q in [t]+neighbours(t) if q in goals and t in goals[q]])
                    if route:
                        choices.append((-utility(t)/len(route), t, route))
                if choices:
                    _, target, path = min(choices)
                else:
                    path = astar(cells, p, goals)
                    target = min(goals[path[-1]]) if path else None
            if path:
                reserved.add(target)
                emit("suppress" if len(path) == 1 else "move",
                     target if len(path) == 1 else path[1],
                     "Nearest reachable fire" if strategy == Strategy.BASELINE else "Risk/fuel benefit per travel step")
            else:
                emit("wait", p, "No reachable active fire; held fires may resume")
        return actions
    return plan
