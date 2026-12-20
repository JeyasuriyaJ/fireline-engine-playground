"""BFS connected-component wildfire front identification and scoring."""
from collections import deque
from collections.abc import Mapping

from pydantic import Field

from agents.planner import cell_hazard_score, neighbours8
from engine.vulnerability import VulnerabilityLayer
from shared.contracts import (
    CELL_METRES, CellState, Contract, Coordinate, Count, GRID_SIZE, SimulationState,
)


class FireFront(Contract):
    front_id: Count
    cells: list[Coordinate]
    centroid: tuple[float, float]
    active_area_ha: Count
    predicted_spread_risk: float = Field(ge=0, allow_inf_nan=False)
    nearby_vulnerable_assets: list[str] = Field(default_factory=list)
    available_fuel: float = Field(ge=0, allow_inf_nan=False)
    estimated_travel_cost_m: float = Field(ge=0, allow_inf_nan=False)
    allocated_agent_ids: list[int] = Field(default_factory=list)
    simulated_hazard_score: float = Field(ge=0, allow_inf_nan=False)


def _connected_components(states: list[list[CellState]]) -> list[list[Coordinate]]:
    visited: set[Coordinate] = set()
    components: list[list[Coordinate]] = []
    for r in range(GRID_SIZE):
        for c in range(GRID_SIZE):
            if states[r][c] != CellState.BURNING or (r, c) in visited:
                continue
            comp: list[Coordinate] = []
            queue: deque[Coordinate] = deque([(r, c)])
            visited.add((r, c))
            while queue:
                cr, cc = queue.popleft()
                comp.append((cr, cc))
                for nr, nc in neighbours8((cr, cc)):
                    if (nr, nc) not in visited and states[nr][nc] == CellState.BURNING:
                        visited.add((nr, nc))
                        queue.append((nr, nc))
            comp.sort()
            components.append(comp)
    components.sort(key=lambda items: items[0])
    return components


def identify_fire_fronts(
    state: SimulationState,
    risk_map: list[list[float]],
    vulnerability_layer: VulnerabilityLayer | None = None,
    allocated_targets: Mapping[int, Coordinate | None] | None = None,
    prev_fronts: list[FireFront] | None = None,
) -> list[FireFront]:
    """Identify independent 8-connected active fire fronts using BFS."""
    components = _connected_components(state.cell_states)
    if not components:
        return []

    # Preserve front IDs across steps/merges/splits by maximum cell overlap.
    used_ids: set[int] = set()
    next_id = max((f.front_id for f in (prev_fronts or [])), default=0) + 1
    prev_sets = [(f.front_id, set(f.cells)) for f in (prev_fronts or [])]
    assigned_ids: list[int] = []
    for comp in components:
        comp_set = set(comp)
        best_match = None
        best_overlap = 0
        for fid, pset in prev_sets:
            if fid in used_ids:
                continue
            overlap = len(comp_set & pset)
            if overlap > best_overlap:
                best_overlap = overlap
                best_match = fid
        if best_match is not None and best_overlap > 0:
            assigned_ids.append(best_match)
            used_ids.add(best_match)
        else:
            assigned_ids.append(next_id)
            used_ids.add(next_id)
            next_id += 1

    ready_agents = [a for a in state.agents if a.available]
    cells = state.cell_states
    fuel = state.remaining_fuel
    intensity = state.fire_intensity
    env = state.environment
    assets = vulnerability_layer.assets if vulnerability_layer is not None else []

    fronts: list[FireFront] = []
    for fid, comp in zip(assigned_ids, components):
        comp_set = set(comp)
        avg_r = sum(r for r, _ in comp) / len(comp)
        avg_c = sum(c for _, c in comp) / len(comp)

        unburned_perimeter: set[Coordinate] = set()
        for cell in comp:
            for n in neighbours8(cell):
                if cells[n[0]][n[1]] == CellState.UNBURNED and fuel[n[0]][n[1]] > 0:
                    unburned_perimeter.add(n)

        spread_risk = sum(risk_map[r][c] for r, c in unburned_perimeter)
        avail_fuel = sum(fuel[r][c] for r, c in unburned_perimeter)

        nearby_assets: list[str] = []
        for asset in assets:
            ar, ac = asset.center
            thresh = asset.radius_cells + 5
            if any(abs(r - ar) <= thresh and abs(c - ac) <= thresh for r, c in comp):
                nearby_assets.append(asset.label)

        if ready_agents:
            min_dist = min(
                abs(a.position[0] - r) + abs(a.position[1] - c)
                for a in ready_agents
                for r, c in comp
            )
            travel_cost_m = float(min_dist * CELL_METRES)
        else:
            travel_cost_m = 0.0

        allocated_ids: list[int] = []
        if allocated_targets:
            for aid, tgt in allocated_targets.items():
                if tgt is None:
                    continue
                if tgt in comp_set or tgt in unburned_perimeter:
                    allocated_ids.append(aid)
            allocated_ids.sort()

        hazard_samples = [
            cell_hazard_score(cells, intensity, env, n) for n in unburned_perimeter
        ]
        hazard_mean = sum(hazard_samples) / len(hazard_samples) if hazard_samples else 0.0

        fronts.append(FireFront(
            front_id=fid,
            cells=comp,
            centroid=(round(avg_r, 2), round(avg_c, 2)),
            active_area_ha=len(comp),
            predicted_spread_risk=round(spread_risk, 4),
            nearby_vulnerable_assets=nearby_assets,
            available_fuel=round(avail_fuel, 3),
            estimated_travel_cost_m=travel_cost_m,
            allocated_agent_ids=allocated_ids,
            simulated_hazard_score=round(hazard_mean, 4),
        ))

    fronts.sort(key=lambda f: f.front_id)
    return fronts
