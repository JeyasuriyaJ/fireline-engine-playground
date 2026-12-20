"""Deterministic, offline planners. Recommendations never mutate engine state.

Strategies share identical movement, cooldown, availability, and finite-depot
constraints and never route through BURNING or NON_BURNABLE cells.

`Strategy.BASELINE`: fair, safe nearest-reachable-fire A* (retained unchanged).
`Strategy.OPTIMISED` (`astar-adaptive-v4`, evolved from trace-audited v3):
1. Fuel-burnout & mop-up awareness: suppression holds a cell for 2 ticks without
   reducing fuel. Dying fires (`fuel <= FUEL_PER_STEP`) and low-spread mop-up
   fires (expected next-tick ignitions < 0.35 with no nearby vulnerable asset)
   are allowed to burn out naturally instead of being repeatedly frozen.
2. Preventive wetlines on high-risk UNBURNED cells when threat is not already
   eliminated by suppressing an adjacent live fire this tick.
3. No double-coverage standby: do not pre-position a second crew next to a held
   fire that already has a ready/cooling unit adjacent to it.
4. LCES safety retreat: idle or depot-starved units in elevated local heat move
   one orthogonal step toward lower hazard when strictly safer.
5. Target-stickiness hysteresis (1.15x) reduces unnecessary route oscillation.
6. En-route depot stock reservation and optional vulnerability weighting.

All risk/hazard scores are planning heuristics (not calibrated injury or real-world
ignition probabilities). Reference v3 remains preserved in `agents/planner_v3.py`.
"""
import heapq
from math import cos, hypot, radians, sin

from engine.interventions import REFILL_PER_STEP, SUPPRESSION_COST, SUPPRESSION_STEPS
from engine.spread import FUEL_PER_STEP
from shared.contracts import AgentAction, CellState, GRID_SIZE, Strategy

PLANNER_ID = "astar-adaptive-v4"
WETLINE_MIN_RISK = 0.12
LOW_SPREAD_BURNOUT_EXPECTED_IGN = 0.35
SAFETY_COST_WEIGHT = 0.35
RETREAT_HAZARD_THRESHOLD = 0.85
RETREAT_MIN_IMPROVEMENT = 0.25
HYSTERESIS_FACTOR = 1.15
VULNERABILITY_WEIGHT = 3.0
MAX_CANDIDATES_PER_AGENT = 16


def neighbours(p):
    r, c = p
    return [(a, b) for a, b in ((r - 1, c), (r, c - 1), (r, c + 1), (r + 1, c))
            if 0 <= a < GRID_SIZE and 0 <= b < GRID_SIZE]


def neighbours8(p):
    r, c = p
    return [
        (r + dr, c + dc)
        for dr in (-1, 0, 1)
        for dc in (-1, 0, 1)
        if (dr or dc) and 0 <= r + dr < GRID_SIZE and 0 <= c + dc < GRID_SIZE
    ]


def astar(states, start, goals):
    """Shortest orthogonal path to any goal, excluding burning/barrier cells."""
    goals = set(goals)
    if not goals:
        return None

    def heuristic(p):
        return min(abs(p[0] - q[0]) + abs(p[1] - q[1]) for q in goals)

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
                heapq.heappush(queue, (cost + 1 + heuristic(q), cost + 1, q))
    return None


def _wind_downwind_vector(env):
    downwind = radians((env.wind_direction_deg + 180.0) % 360.0)
    return (-cos(downwind), sin(downwind), env.wind_speed_mps)


def cell_hazard_score(cells, intensity, env, pos):
    """Heuristic local heat/downwind-flank exposure for one walkable cell."""
    r, c = pos
    wr, wc, wspeed = _wind_downwind_vector(env)
    wind_scale = max(0.0, wspeed) / 4.0
    heat = 0.0
    ortho_burning = 0
    for dr in range(-2, 3):
        for dc in range(-2, 3):
            if dr == 0 and dc == 0:
                continue
            br, bc = r + dr, c + dc
            if not (0 <= br < GRID_SIZE and 0 <= bc < GRID_SIZE):
                continue
            if cells[br][bc] != CellState.BURNING:
                continue
            dist = hypot(dr, dc)
            bi = intensity[br][bc]
            if max(abs(dr), abs(dc)) == 1:
                heat += bi / dist
                if abs(dr) + abs(dc) == 1:
                    ortho_burning += 1
            align = (wr * (-dr) + wc * (-dc)) / dist
            if align > 0:
                heat += 0.35 * bi * wind_scale * align / dist
    if ortho_burning >= 2:
        heat += 0.75 * (ortho_burning - 1)
    return heat


def safe_astar(states, start, goals, hazard_cache):
    """Hazard-aware A* avoiding BURNING and NON_BURNABLE cells."""
    goals = set(goals)
    if not goals:
        return None, float("inf")

    def heuristic(p):
        return min(abs(p[0] - q[0]) + abs(p[1] - q[1]) for q in goals)

    queue = [(heuristic(start), 0.0, 0, start)]
    costs, previous = {start: 0.0}, {}
    while queue:
        _, cost, _, p = heapq.heappop(queue)
        if cost > costs[p] + 1e-12:
            continue
        if p in goals:
            path = [p]
            while p != start:
                p = previous[p]
                path.append(p)
            return path[::-1], cost
        for q in neighbours(p):
            if states[q[0]][q[1]] in (CellState.BURNING, CellState.NON_BURNABLE):
                continue
            nxt = cost + 1.0 + SAFETY_COST_WEIGHT * hazard_cache(q)
            if nxt < costs.get(q, float("inf")) - 1e-12:
                costs[q], previous[q] = nxt, p
                heapq.heappush(queue, (nxt + heuristic(q), nxt, q[0] * GRID_SIZE + q[1], q))
    return None, float("inf")


def _cell_value(fuel, vuln, r, c):
    v = vuln[r][c] if vuln is not None else 0.0
    return fuel[r][c] + VULNERABILITY_WEIGHT * v


def _unburned_spread_potential(cells, fuel, vuln, p):
    total = 0.0
    for r, c in neighbours8(p):
        if cells[r][c] == CellState.UNBURNED and fuel[r][c] > 0:
            total += _cell_value(fuel, vuln, r, c)
    return min(2.0, total / 3.0)


def _service_cells(cells, agent_pos, target):
    result = []
    if target == agent_pos or cells[target[0]][target[1]] not in (CellState.BURNING, CellState.NON_BURNABLE):
        result.append(target)
    for q in neighbours(target):
        if q == agent_pos or cells[q[0]][q[1]] not in (CellState.BURNING, CellState.NON_BURNABLE):
            result.append(q)
    return result


def _build_candidates(state, risk, fires, vuln):
    """Score non-dying, spread-threatening fires and preventive UNBURNED wetlines."""
    cells = state.cell_states
    fuel = state.remaining_fuel
    held = {t.position for t in state.containment_timers}
    active_sources_count = {}
    dying_fires = set()
    mopup_fires = set()
    live_fires = set()
    for b in fires:
        if fuel[b[0]][b[1]] <= FUEL_PER_STEP + 1e-12:
            dying_fires.add(b)
        else:
            live_fires.add(b)
        for n in neighbours8(b):
            if cells[n[0]][n[1]] == CellState.UNBURNED and fuel[n[0]][n[1]] > 0:
                active_sources_count[n] = active_sources_count.get(n, 0) + 1

    candidates = {}
    for b in live_fires:
        r, c = b
        unburned_neighbors = [
            n for n in neighbours8(b)
            if cells[n[0]][n[1]] == CellState.UNBURNED and fuel[n[0]][n[1]] > 0 and n not in held
        ]
        if not unburned_neighbors:
            mopup_fires.add(b)
            continue
        expected_ign = sum(risk[nr][nc] for nr, nc in unburned_neighbors)
        vuln_at_risk = sum(risk[nr][nc] * (vuln[nr][nc] if vuln is not None else 0.0) for nr, nc in unburned_neighbors)
        if expected_ign < LOW_SPREAD_BURNOUT_EXPECTED_IGN and vuln_at_risk < 0.05:
            # Freezing a low-spread fire prevents fuel decay and delays containment.
            mopup_fires.add(b)
            continue
        threat = 0.0
        for n in unburned_neighbors:
            nr, nc = n
            share = 1.0 / max(1, active_sources_count.get(n, 1))
            base = _cell_value(fuel, vuln, nr, nc)
            threat += risk[nr][nc] * base * share * (1.0 + 0.25 * _unburned_spread_potential(cells, fuel, vuln, n))
        if threat > 0:
            burnout_steps = fuel[r][c] / FUEL_PER_STEP
            persistence = 1.0 if burnout_steps > SUPPRESSION_STEPS else 0.85
            candidates[b] = (threat * persistence, "suppress_burning", b)

    for u, source_count in active_sources_count.items():
        if u in held:
            continue
        ur, uc = u
        p_ign = risk[ur][uc]
        u_vuln = vuln[ur][uc] if vuln is not None else 0.0
        has_dying_or_mopup = any((n in dying_fires or n in mopup_fires) for n in neighbours8(u))
        if p_ign < WETLINE_MIN_RISK and not (u_vuln > 0 and p_ign > 0.02):
            continue
        base = _cell_value(fuel, vuln, ur, uc)
        val = p_ign * base * (1.0 + 0.25 * _unburned_spread_potential(cells, fuel, vuln, u))
        if source_count >= 2 or has_dying_or_mopup:
            val *= 1.25
        threat_sources = tuple(sorted(n for n in neighbours8(u) if n in fires))
        if val > 0:
            candidates[u] = (val, "wetline", threat_sources)
    return candidates, live_fires, dying_fires | mopup_fires


def _team_assignments(state, risk, ready_agents, fires, vuln, last_targets, multi_front=False):
    cells = state.cell_states
    intensity = state.fire_intensity
    env = state.environment
    hazard_memo = {}

    def hazard(pos):
        if pos not in hazard_memo:
            hazard_memo[pos] = cell_hazard_score(cells, intensity, env, pos)
        return hazard_memo[pos]

    candidates, _, burnout_fires = _build_candidates(state, risk, fires, vuln)
    if not candidates or not ready_agents:
        return {}, burnout_fires

    target_front = {}
    front_count = 0
    if multi_front and fires:
        visited = set()
        for fcell in sorted(fires):
            if fcell in visited:
                continue
            front_count += 1
            stack = [fcell]
            visited.add(fcell)
            comp = []
            while stack:
                cur = stack.pop()
                comp.append(cur)
                for n in neighbours8(cur):
                    if n in fires and n not in visited:
                        visited.add(n)
                        stack.append(n)
            for cur in comp:
                target_front[cur] = front_count
                for n in neighbours8(cur):
                    target_front.setdefault(n, front_count)

    pairs = []
    for agent in ready_agents:
        row, col = agent.position
        prev = last_targets.get(agent.agent_id)
        ranked = sorted(
            candidates.items(),
            key=lambda item: (
                -item[1][0] / max(1, abs(item[0][0] - row) + abs(item[0][1] - col)),
                item[0],
            ),
        )[:MAX_CANDIDATES_PER_AGENT]
        if prev in candidates and all(k != prev for k, _ in ranked):
            ranked.append((prev, candidates[prev]))
        for target, (val, kind, meta) in ranked:
            goals = _service_cells(cells, agent.position, target)
            path, cost = safe_astar(cells, agent.position, goals, hazard)
            if path:
                # Final-stage containment: when <= 6 active fire cells remain, boost direct
                # suppression and target stickiness so crews eliminate isolated pockets cleanly.
                final_stage = len(fires) <= 6
                stickiness = (1.35 if final_stage else HYSTERESIS_FACTOR) if target == prev else 1.0
                stage_bonus = 1.3 if (final_stage and kind == "suppress_burning") else 1.0
                eff_cost = max(1.0, cost + 1.0 + 0.12 * hazard(path[-1]))
                pairs.append((-(val * stickiness * stage_bonus) / eff_cost, len(path), target, agent.agent_id, path, kind, meta, hazard(path[-1])))

    assignments = {}
    claimed_targets = set()
    held_immediately = set()
    covered_fronts = set()
    remaining = sorted(pairs)
    while remaining:
        # In multi-front mode, give uncovered active fronts priority once the first front is covered.
        best_idx = 0
        if multi_front and front_count >= 2 and covered_fronts and len(assignments) < len(ready_agents):
            best_score = float("inf")
            for idx, item in enumerate(remaining):
                score, _, target, agent_id, _, kind, meta, _ = item
                if agent_id in assignments or target in claimed_targets:
                    continue
                if kind == "wetline" and all(src in held_immediately for src in meta):
                    continue
                fid = target_front.get(target)
                adj_score = score * 1.45 if (fid is not None and fid not in covered_fronts) else score
                if adj_score < best_score:
                    best_score = adj_score
                    best_idx = idx
            if best_score == float("inf"):
                break
        item = remaining.pop(best_idx)
        _, _, target, agent_id, path, kind, meta, end_hazard = item
        if agent_id in assignments or target in claimed_targets:
            continue
        if kind == "wetline" and all(src in held_immediately for src in meta):
            continue
        assignments[agent_id] = (target, path, kind, end_hazard)
        claimed_targets.add(target)
        fid = target_front.get(target)
        if fid is not None:
            covered_fronts.add(fid)
        if kind == "suppress_burning" and len(path) == 1:
            held_immediately.add(target)
    return assignments, burnout_fires


def _reignition_targets(state, vuln, agents):
    """Held fires needing standby, excluding those already covered by a nearby unit."""
    fuel = state.remaining_fuel
    cells = state.cell_states
    targets = []
    for timer in state.containment_timers:
        if timer.held_fire_intensity <= 0 or timer.remaining_steps > 2:
            continue
        if fuel[timer.position[0]][timer.position[1]] <= FUEL_PER_STEP + 1e-12:
            continue
        # Only pre-position if no capable/cooling crew is already adjacent.
        already_covered = any(
            (a.available and a.resource_remaining >= SUPPRESSION_COST
             and abs(a.position[0] - timer.position[0]) + abs(a.position[1] - timer.position[1]) <= 1)
            for a in agents
        )
        if already_covered:
            continue
        unburned_risk = sum(
            _cell_value(fuel, vuln, nr, nc)
            for nr, nc in neighbours8(timer.position)
            if cells[nr][nc] == CellState.UNBURNED and fuel[nr][nc] > 0
        )
        if unburned_risk <= 0:
            continue
        score = timer.held_fire_intensity + 0.5 * unburned_risk
        targets.append((timer.remaining_steps, -score, timer.position))
    targets.sort()
    return [pos for _, _, pos in targets]


def _reserve_depots(state, agents, topping_up=()):
    cells = state.cell_states
    stocks = {d.position: d.remaining_stock for d in state.refill_depots}
    needing = [
        a for a in agents
        if a.available and not a.cooldown_steps_remaining
        and a.resource_capacity >= SUPPRESSION_COST
        and (a.resource_remaining < SUPPRESSION_COST or (
            a.agent_id in topping_up and a.position in stocks and stocks[a.position] >= SUPPRESSION_COST
            and a.resource_capacity - a.resource_remaining >= SUPPRESSION_COST
        ))
    ]
    candidates = []
    for agent in needing:
        depots = {q for q, s in stocks.items() if s > 0}
        path = astar(cells, agent.position, depots) if depots else None
        dist = len(path) - 1 if path else GRID_SIZE * GRID_SIZE
        candidates.append((dist, agent.agent_id, agent))
    candidates.sort(key=lambda x: (x[0], x[1]))

    plan = {}
    for _, agent_id, agent in candidates:
        depots = {q for q, s in stocks.items() if s > 0}
        path = astar(cells, agent.position, depots) if depots else None
        if path and len(path) == 1:
            amount = min(REFILL_PER_STEP, stocks[agent.position], agent.resource_capacity - agent.resource_remaining)
            stocks[agent.position] -= amount
            plan[agent_id] = ("refill", agent.position, path, agent.position, "Refill from finite depot stock")
        elif path:
            depot = path[-1]
            reserve = min(stocks[depot], agent.resource_capacity - agent.resource_remaining)
            stocks[depot] -= reserve
            plan[agent_id] = ("move", path[1], path, depot, f"A* route to depot (reserved {reserve:.1f} stock)")
        else:
            plan[agent_id] = ("wait", agent.position, (), None, "No stocked depot with unreserved stock")
    return plan


def _retreat_step(cells, pos, hazard_fn):
    """If standing in elevated heat, return one strictly safer orthogonal step."""
    current = hazard_fn(pos)
    if current < RETREAT_HAZARD_THRESHOLD:
        return None
    best = None
    for q in neighbours(pos):
        if cells[q[0]][q[1]] in (CellState.BURNING, CellState.NON_BURNABLE):
            continue
        hq = hazard_fn(q)
        if hq + RETREAT_MIN_IMPROVEMENT < current:
            if best is None or (hq, q) < (best[0], best[1]):
                best = (hq, q)
    return best[1] if best is not None else None


def build_planner(seed, strategy, vulnerability_map=None, multi_front=False, dispatch_quiet_fires=False, distant_response=False):
    strategy = Strategy(strategy)
    last_targets = {}
    quiet_fires_treated = set()
    topping_up = set()
    lead_agent = None
    distant_approach = False

    def plan(state, risk, agents, selected_strategy):
        nonlocal lead_agent, distant_approach
        if Strategy(selected_strategy) != strategy:
            raise ValueError("strategy mismatch")
        cells = state.cell_states
        fires = {(r, c) for r in range(GRID_SIZE) for c in range(GRID_SIZE) if cells[r][c] == CellState.BURNING}
        vuln = vulnerability_map if vulnerability_map is not None else getattr(state, "vulnerability_map", None)

        if strategy == Strategy.BASELINE:
            reserved = set()
            stocks = {d.position: d.remaining_stock for d in state.refill_depots}
            actions = []
            for agent in sorted(agents, key=lambda a: a.agent_id):
                p = agent.position

                def emit(kind, target, reason, route=(), assigned_target=None):
                    actions.append(AgentAction(
                        agent_id=agent.agent_id, action_type=kind,
                        target=target, resource_amount=SUPPRESSION_COST if kind == "suppress" else 0,
                        reason=reason, route=list(route), assigned_target=assigned_target,
                    ))

                if not agent.available or agent.cooldown_steps_remaining:
                    emit("wait", p, "Unavailable or cooling down")
                    continue
                if agent.resource_remaining < SUPPRESSION_COST:
                    depots = {q for q, stock in stocks.items() if stock > 0}
                    path = astar(cells, p, depots) if agent.resource_capacity >= SUPPRESSION_COST else None
                    if path and len(path) == 1:
                        amount = min(REFILL_PER_STEP, stocks[p], agent.resource_capacity - agent.resource_remaining)
                        stocks[p] -= amount
                        emit("refill", p, "Refill from finite depot stock", path, p)
                    elif path:
                        emit("move", path[1], "A* route to stocked depot", path, path[-1])
                    else:
                        emit("wait", p, "No reachable stocked depot")
                    continue
                targets = fires - reserved
                goals = {}
                for target in sorted(targets):
                    for q in _service_cells(cells, p, target):
                        goals.setdefault(q, []).append(target)
                path = astar(cells, p, goals)
                target = min(goals[path[-1]]) if path else None
                if path:
                    reserved.add(target)
                    emit(
                        "suppress" if len(path) == 1 else "move",
                        target if len(path) == 1 else path[1],
                        "Nearest reachable fire",
                        path, target,
                    )
                else:
                    emit("wait", p, "No reachable active fire; held fires may resume")
            return actions

        refill_plan = _reserve_depots(state, agents, topping_up)
        topping_up.clear()
        if distant_response:
            topping_up.update(agent_id for agent_id, plan in refill_plan.items() if plan[0] == "refill")
        booked_depots = {entry[3] for entry in refill_plan.values() if entry[3] is not None}
        depot_stock = {depot.position: depot.remaining_stock for depot in state.refill_depots}
        ready = [
            a for a in sorted(agents, key=lambda a: a.agent_id)
            if a.available and not a.cooldown_steps_remaining and a.resource_remaining >= SUPPRESSION_COST
            and a.agent_id not in refill_plan
        ]
        assignments, burnout_fires = _team_assignments(state, risk, ready, fires, vuln, last_targets, multi_front=multi_front)
        reignitions = _reignition_targets(state, vuln, agents)
        reserved_reignitions = set()
        hazard_memo = {}

        def hazard(pos):
            if pos not in hazard_memo:
                hazard_memo[pos] = cell_hazard_score(cells, state.fire_intensity, state.environment, pos)
            return hazard_memo[pos]

        if distant_response and fires and ready:
            separation = min(abs(a.position[0] - r) + abs(a.position[1] - c) for a in ready for r, c in fires)
            distant_approach = distant_approach or separation >= 8
            if distant_approach:
                approaches = []
                for agent in ready:
                    goals = {}
                    for fire in sorted(fires):
                        for cell in _service_cells(cells, agent.position, fire):
                            goals.setdefault(cell, fire)
                    path, cost = safe_astar(cells, agent.position, goals, hazard)
                    if path:
                        approaches.append((agent.agent_id != lead_agent, cost, agent.agent_id, path, goals[path[-1]]))
                if approaches:
                    _, _, lead_agent, path, target = min(approaches)
                    if not any(assigned[0] == target and len(assigned[1]) == 1 and other != lead_agent
                               for other, assigned in assignments.items()):
                        assignments = {other: assigned for other, assigned in assignments.items() if assigned[0] != target}
                        assignments[lead_agent] = (target, path, "suppress_burning", hazard(path[-1]))
                    if len(path) == 1:
                        distant_approach = False
                        lead_agent = None
        elif not fires:
            distant_approach = False
            lead_agent = None

        quiet_assignment = None
        if dispatch_quiet_fires and not assignments:
            # Send one crew from a safe flank when the normal risk policy would hold the whole team.
            options = []
            for agent in ready:
                goals = {}
                for fire in sorted(fires & burnout_fires - quiet_fires_treated):
                    for cell in _service_cells(cells, agent.position, fire):
                        goals.setdefault(cell, fire)
                if goals:
                    path, cost = safe_astar(cells, agent.position, goals, hazard)
                    if path:
                        options.append((cost, agent.agent_id, path, goals[path[-1]]))
            if options:
                quiet_assignment = min(options)

        actions = []
        new_targets = {}
        for agent in sorted(agents, key=lambda a: a.agent_id):
            p = agent.position

            def emit(kind, target, reason, route=(), assigned_target=None):
                actions.append(AgentAction(
                    agent_id=agent.agent_id, action_type=kind,
                    target=target, resource_amount=SUPPRESSION_COST if kind == "suppress" else 0,
                    reason=reason, route=list(route), assigned_target=assigned_target,
                ))

            if not agent.available or agent.cooldown_steps_remaining:
                emit("wait", p, "Unavailable or cooling down")
                continue
            if agent.agent_id in refill_plan:
                kind, target, path, assigned, reason = refill_plan[agent.agent_id]
                if kind == "wait":
                    retreat = _retreat_step(cells, p, hazard)
                    if retreat is not None:
                        emit("move", retreat, "Safety retreat (no depot stock) to lower-heat cell", [p, retreat], retreat)
                        continue
                emit(kind, target, reason, path, assigned)
                continue
            if agent.agent_id in assignments:
                target, path, kind, end_hazard = assignments[agent.agent_id]
                new_targets[agent.agent_id] = target
                if kind == "wetline":
                    risk_pct = int(round(100 * risk[target[0]][target[1]]))
                    reason = (
                        f"Preventive wetline blocking {risk_pct}% risk-score cell"
                        if end_hazard < 0.8
                        else f"Safe-flank wetline blocking {risk_pct}% risk-score cell"
                    )
                else:
                    reason = (
                        "Coordinated suppression on high-risk fuel-bearing fire"
                        if end_hazard < 0.8
                        else "Coordinated flank suppression limiting heat exposure"
                    )
                emit(
                    "suppress" if len(path) == 1 else "move",
                    target if len(path) == 1 else path[1],
                    reason, path, target,
                )
                continue

            if quiet_assignment is not None and agent.agent_id == quiet_assignment[1]:
                _, _, path, target = quiet_assignment
                new_targets[agent.agent_id] = target
                if len(path) == 1:
                    quiet_fires_treated.add(target)
                    emit("suppress", target, "Suppress isolated fire from a safe flank", path, target)
                else:
                    emit("move", path[1], "Dispatch to isolated fire from a safe flank", path, target)
                continue

            moved_for_timer = False
            for rpos in reignitions:
                if rpos in reserved_reignitions:
                    continue
                goals = _service_cells(cells, p, rpos)
                path, _ = safe_astar(cells, p, goals, hazard)
                if path:
                    reserved_reignitions.add(rpos)
                    new_targets[agent.agent_id] = rpos
                    if len(path) == 1:
                        emit("wait", p, "Standing by for held fire reignition", path, rpos)
                    else:
                        emit("move", path[1], "Pre-positioning for held fire reignition", path, rpos)
                    moved_for_timer = True
                    break
            if moved_for_timer:
                continue

            retreat = _retreat_step(cells, p, hazard)
            if retreat is not None:
                emit("move", retreat, "Safety retreat to lower-heat cell", [p, retreat], retreat)
                continue

            # Top up an idle crew already at a depot before it runs dry.
            # Crews with assignments and reservations for empty units take priority.
            if (fires and p not in booked_depots and depot_stock.get(p, 0) >= SUPPRESSION_COST
                    and agent.resource_remaining <= agent.resource_capacity / 2
                    and agent.resource_capacity - agent.resource_remaining >= SUPPRESSION_COST):
                booked_depots.add(p)
                emit("refill", p, "Proactive top-up while no front is assigned", [p], p)
                continue

            if burnout_fires:
                emit("wait", p, "Holding water; low-spread/dying fires burn out naturally")
            else:
                emit("wait", p, "No reachable high-value fire or wetline target")
        last_targets.clear()
        last_targets.update(new_targets)
        return actions

    return plan


def build_original_frozen_planner(pre_targets):
    """Fair post-disruption original strategy: retains feasible pre-disruption targets.

    Follows identical safety, failed-agent, cooldown, capacity, and finite-depot
    constraints. When a pre-disruption target is no longer burning or unreachable,
    falls back cleanly to nearest-reachable-fire A*. Never weakens the baseline.
    """
    sticky = dict(pre_targets or {})

    def plan(state, risk, agents, selected_strategy):
        cells = state.cell_states
        fires = {(r, c) for r in range(GRID_SIZE) for c in range(GRID_SIZE) if cells[r][c] == CellState.BURNING}
        reserved = set()
        stocks = {d.position: d.remaining_stock for d in state.refill_depots}
        actions = []
        for agent in sorted(agents, key=lambda a: a.agent_id):
            p = agent.position

            def emit(kind, target, reason, route=(), assigned_target=None):
                actions.append(AgentAction(
                    agent_id=agent.agent_id, action_type=kind,
                    target=target, resource_amount=SUPPRESSION_COST if kind == "suppress" else 0,
                    reason=reason, route=list(route), assigned_target=assigned_target,
                ))

            if not agent.available or agent.cooldown_steps_remaining:
                emit("wait", p, "Unavailable or cooling down")
                continue
            if agent.resource_remaining < SUPPRESSION_COST:
                depots = {q for q, stock in stocks.items() if stock > 0}
                path = astar(cells, p, depots) if agent.resource_capacity >= SUPPRESSION_COST else None
                if path and len(path) == 1:
                    amount = min(REFILL_PER_STEP, stocks[p], agent.resource_capacity - agent.resource_remaining)
                    stocks[p] -= amount
                    emit("refill", p, "Refill from finite depot stock", path, p)
                elif path:
                    emit("move", path[1], "A* route to stocked depot", path, path[-1])
                else:
                    emit("wait", p, "No reachable stocked depot")
                continue

            # Keep pre-disruption target if still actively burning and reachable.
            preferred = sticky.get(agent.agent_id)
            if preferred in fires and preferred not in reserved:
                pref_goals = _service_cells(cells, p, preferred)
                pref_path = astar(cells, p, pref_goals)
                if pref_path:
                    reserved.add(preferred)
                    emit(
                        "suppress" if len(pref_path) == 1 else "move",
                        preferred if len(pref_path) == 1 else pref_path[1],
                        "Retaining pre-disruption assignment",
                        pref_path, preferred,
                    )
                    continue

            targets = fires - reserved
            goals = {}
            for target in sorted(targets):
                for q in _service_cells(cells, p, target):
                    goals.setdefault(q, []).append(target)
            path = astar(cells, p, goals)
            target = min(goals[path[-1]]) if path else None
            if path:
                reserved.add(target)
                emit(
                    "suppress" if len(path) == 1 else "move",
                    target if len(path) == 1 else path[1],
                    "Nearest reachable fire (original policy fallback)",
                    path, target,
                )
            else:
                emit("wait", p, "No reachable active fire; held fires may resume")
        return actions

    return plan
