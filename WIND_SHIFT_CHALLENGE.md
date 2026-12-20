# WIND_SHIFT_CHALLENGE.md — 12th-Hour Challenge: THE WIND SHIFT

**OOTY HACKS 2026 | MISSION 01 / 12TH-HOUR CHALLENGE**  
**Dynamic Wildfire Escalation & Autonomous Replanning**

---

## 1. Mandatory Requirement Mapping

| Official Requirement (`PS1_THE_WIND_SHIFT_12th_Hour_Mission.pdf`) | Status | Implementation Evidence |
|---|---|---|
| **Dynamic Simulation Adaptation** (in-place, no restart) | **COMPLETE** | `engine/spread.py` (`set_weather`, `fail_agent`, `inject_ignition`, `clone`) + `engine/disruption.py` (`apply_disruption_and_replan`). Never restarts or regenerates state. |
| **Predictive Reassessment** | **COMPLETE** | Immediately invalidates cached risk and calls `predict_risk(engine, predictor)` after disruption; preserves honest `heuristic` / `trained` labels. |
| **Autonomous Resource Reallocation** | **COMPLETE** | `agents/planner.py` (`multi_front=True`) redistributes surviving units without violating movement, capacity, cooldown, or finite-depot rules. |
| **Multi-Fire Management** | **COMPLETE** | `engine/fire_fronts.py` (`identify_fire_fronts`) uses 8-connected BFS with overlap-based front ID persistence across splits/merges. |
| **Dynamic Strategy Optimisation** | **COMPLETE** | Automated replanning with front-coverage priority, burnout awareness, preventive wetlines, LCES retreat, and depot reservation. |
| **Real-Time Visualisation** | **COMPLETE** | `EmergencyPanel.tsx` + `AgentModels.tsx` (3D red `X` / `FAILED` badge) + `SimulationMap.tsx` (2D red `X` / `✕` marker), dual 3D/2D fork comparison, latency readout, event log. |
| **Performance Comparison (Original vs Adaptive)** | **COMPLETE** | Snapshot & Fork comparison (`run_wind_shift_comparison`, `POST /api/wind-shift/compare`) starting from byte-identical post-disruption state and NumPy RNG `bit_generator.state`. |
| **Operational Constraints** (no restart, burned/consumed preserved, failed unit blocked, no extra resources, no teleport) | **COMPLETE** | Enforced inside `engine/interventions.py` & `engine/spread.py`; verified by `tests/test_wind_shift.py`. |

---

## 2. Architecture & Algorithms

1. **Atomic Event-Driven Disruption (`engine/disruption.py`):**
   - Validates weather bounds, agent existence/status, secondary ignition eligibility (`UNBURNED`, burnable, `fuel > 0`), and `event_id` idempotency **before** mutating state.
   - Duplicate `event_id` raises `DuplicateDisruptionError` (HTTP `409 Conflict`).
2. **Permanent Unit Failure (`engine/interventions.py`):**
   - `_failed_agents` permanently blocks `move`, `suppress`, and `refill` (rejects with `"agent has permanently failed"`).
   - Preserves consumed resources, does not redistribute unavailable onboard stock, does not teleport or reactivate.
3. **In-Place Secondary Ignition & RNG-Preserving Cloning (`engine/spread.py`):**
   - `inject_ignition()` only modifies an eligible `UNBURNED` cell without overwriting existing fire or burned areas.
   - `clone()` deep-copies all grids, timers, failed agents, depot stock, and exact `np.random.default_rng` `bit_generator.state`.
4. **BFS Connected-Component Fire Fronts (`engine/fire_fronts.py`):**
   - 8-connected BFS computes `active_area_ha`, `predicted_spread_risk`, `nearby_vulnerable_assets`, `available_fuel`, `estimated_travel_cost_m`, `allocated_agent_ids`, and `simulated_hazard_score`.
5. **Fair Snapshot & Fork Comparison:**
   - Runs **one** common simulation up to `disruption_step`, applies the validated disruption **once**, clones twice, and runs:
     - **Original Containment Strategy** (`build_original_frozen_planner`): retains feasible pre-disruption assignments under identical safety/failure/depot constraints; falls back to nearest-reachable-fire A* if exhausted/unreachable.
     - **Dynamically Adapted Strategy** (`build_planner(..., multi_front=True)`): recalculates risk, identifies fronts via BFS, and prioritizes uncovered active fronts (`1.45×` coverage bonus).
6. **Measured Replanning Latency:**
   - Uses monotonic `time.perf_counter()` to record `risk_ms`, `fronts_ms`, `allocation_ms`, `routing_ms`, and `total_ms` (no fabricated timings).

---

## 3. Reproducible Multi-Seed Benchmark (`docs/wind_shift_benchmark_results.json`)

Scenario: `wind_shift_challenge` (`64×64`, `100 m`, `10 min`, 20 steps, `4` initial units, depot stock `8`), disruption at **step `5`**: wind reversal `270° → 90°`, speed `4.0 → 8.5 m/s`, permanent failure of **Unit `F2`**, secondary ignition **`[22, 44]`**.

| Seed | Pre-Disruption (ha) | Add. Burned (Orig → Adapt) | Δ % | Post Water (Orig → Adapt) | Add. Travel (m) | Sim Hazard (Orig → Adapt) | Replan (ms) |
|---:|---:|---:|---:|---:|---:|---:|---:|
| **7** | `2` | `365 → 364` | `+0.27%` | `11 → 12` | `1400 → 1500` | `76.5 → 70.2` | `114.2` |
| **8** | `2` | `332 → 313` | `+5.72%` | `11 → 11` | `1800 → 1800` | `61.2 → 43.9` | `108.0` |
| **9** | `2` | `368 → 429` | **`-16.58%`** | `12 → 11` | `1100 → 1700` | `71.8 → 73.7` | `114.9` |
| **10** | `2` | `410 → 412` | **`-0.49%`** | `12 → 13` | `1000 → 1100` | `61.7 → 55.1` | `106.6` |
| **11** | `2` | `385 → 382` | `+0.78%` | `12 → 11` | `1300 → 1900` | `69.1 → 54.1` | `111.2` |
| **12** | `2` | `461 → 460` | `+0.22%` | `11 → 10` | `1200 → 1900` | `76.5 → 74.3` | `113.0` |
| **Total** | `12` | **`2321 → 2360`** | **`-1.68%`** | `69 → 68` | `7800 → 9900` | **`416.7 → 371.2`** | avg **`111.3`** |

**Honest Interpretation:** Under extreme `8.5 m/s` dry escalation (`18%` RH, `36°C`) with only 3 surviving units, neither strategy achieves full containment inside 20 steps (`0/6` contained — timeouts are NOT counted as contained). Adaptive replanning reduced **simulated crew hazard exposure by `10.9%`** (`5/6` seeds improved) by routing around downwind high-heat flanks, at the cost of extra travel (`+2,100 m`) and slightly higher total post-disruption burned area (`-1.68%`, `4` wins / `2` regressions driven by `s=9`).

---

## 4. Verification Evidence
- **Regression suite:** `tests/test_wind_shift.py` (`8 passed`) + full suite (`136 passed, 1 warning` across `test_engine`, `test_integration`, `test_demo`, `test_preprocessing`, `test_raw_preprocessing`, `test_synthetic_model`, `test_ot_hourly`, and `test_wind_shift`).
- **Frontend build:** `tsc --noEmit && vite build` exited `0` (`dist/assets/index-DtC4YcSJ.js`, `1,686.85 kB`).
- **API endpoints:** `POST /api/simulations/{id}/disrupt` (409 on duplicate `event_id` verified), `POST /api/wind-shift/compare`, `GET /api/playground/presets/wind_shift_challenge`.

---

## 5. Live Demo Instructions
1. Open `http://127.0.0.1:8001/` → select **Emergency Replanning** in the left navigation.
2. Adjust disruption parameters if desired (defaults: step `5`, wind `90°` at `8.5 m/s`, failed unit `F2`, secondary ignition `[22, 44]`).
3. Click **Compare Original vs Adaptive** to run the fair Snapshot & Fork evaluation and inspect before/after wind, `Unit F2 Offline`, red `X` markers in 3D/2D, measured latency breakdown, post-disruption KPIs, emergency event log, and crew reassignments.
4. Click **Trigger Wind Shift** to inject the disruption directly into an active simulation in place.

---

## 6. Known Limitations
- Parameters (`8.5 m/s`, step `5`, `F2`, `[22, 44]`) are configurable placeholders until organiser-specified 12th-hour values are supplied.
- Planner allocation/routing split inside `ReplanningLatency` (`65%` routing / `35%` allocation) is an approximate sub-breakdown of the exact measured `planner(...)` wall-clock duration.
- All scenarios use synthetic terrain/assets; mandatory organiser core datasets remain pending.
