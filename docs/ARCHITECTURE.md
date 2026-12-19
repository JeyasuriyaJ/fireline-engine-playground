# Fireline architecture and interface review

## Official requirements

| Requirement | Member 1 design and acceptance check |
|---|---|
| Preprocess multi-source data | Member 2 inspects organiser schemas and supplies aligned, validated rasters and weather. Preserve provenance and record missing, duplicate and inconsistent values. Engine loads the resulting data offline. |
| Predict ignition, propagation and risk | Member 2 provides a next-step per-cell prediction through the shared interface. Evaluation and calibration depend on available labels. A separately labelled heuristic will provide a fallback. |
| Simulate terrain, vegetation and weather | Member 1 advances a synchronous stochastic cellular automaton on a 64 by 64 grid at 100 m and 10 min per step. Test directional responses and immutable non-burnable cells. |
| Coordinate limited units | Member 3 proposes one action per unit. The engine validates movement, availability, cooldown, resource balance and targets before applying accepted actions. |
| Optimise resources | Member 3 provides baseline and optimised policies. Both receive equivalent inputs and operate under the same engine rules. |
| Provide interactive visualisation | Member 4 renders authoritative snapshots, risk, units, containment and comparisons from the API. |
| Evaluate performance | Member 1 runs each scenario and seed under both strategies and reports every pair, including regressions and time limits. |

## Spread model proposed for the engine

Rothermel estimates surface spread rate using fuel-bed, wind and slope inputs. FARSITE extends spread-rate modelling to perimeter growth using elliptical wavelets. Both require more assumptions and implementation effort than a local grid model if the organiser inputs do not include calibrated fuel models. A stochastic cellular automaton fits the required grid directly and makes its individual transition rules testable. The numerical coefficients remain simulation assumptions pending calibration.

For each burning source i and its eight adjacent targets j, propose an ignition hazard per 10-minute step:

    h_ij = b * intensity_i * fuel_j * vegetation_j * (1 - moisture_j)
           * weather_factor * directional_factor * (100 m / distance_ij)

    directional_factor = exp(clamp(a_w * projected_wind + a_s * directional_grade, -L, L))
    P(ignite_j) = 1 - exp(-sum_i h_ij)

The projected wind is the wind speed in m/s times the cosine of the difference between the downwind bearing and the source-to-target bearing. Add 180 degrees to the meteorological FROM bearing. Rows grow southward and columns eastward. Directional grade is elevation gain divided by horizontal distance. Use slope_deg to bound the magnitude of directional grade, with the exact cap checked against organiser terrain conventions. Weather modifies hazard monotonically with temperature and humidity. Keep the scaling coefficients explicit, bounded and unit-aware. The neighbourhood gives 100 m orthogonal and about 141 m diagonal distances.

Apply valid interventions to a working state before spread, then compute all ignition and fuel updates from one frozen snapshot. Draw a full grid of uniforms at every simulated step so shared seeds retain aligned draws when strategies produce different fire footprints. Newly ignited cells propagate from the next tick. Active fire consumes fuel each step and becomes BURNED on depletion. Effective suppression can set BURNING or UNBURNED cells to CONTAINED for a finite interval. After expiry, a cell with remaining fuel is eligible for ignition again. Track ever-ignited area separately from current state.

The largest modelling risks are coarse-grid direction bias, parameter sensitivity, and missing fuel metadata. This approximation models adjacent spread and omits ember spotting and coupled atmosphere dynamics. Model outputs are for simulated decision support.

Research references

- https://research.fs.usda.gov/treesearch/32533
- https://research.fs.usda.gov/firelab/products/dataandtools/farsite
- https://nhess.copernicus.org/articles/19/169/2019/index.html

## Proposed integration contract

- Python boundary models live in shared/contracts.py. API-specific schemas live in api/schemas.py. Engine internals can use NumPy but plugins receive detached snapshots. Python coordinates are tuples and JSON coordinates are two-element arrays. Snapshot grid values are JSON numbers, booleans or integer cell states as applicable.
- Member 2 exports predict_risk(environment_data, simulation_state) returning a 64 by 64 float grid. Agree on risk semantics before training. Proposed trained target is next-step ignition probability for currently eligible cells, with zero elsewhere. A heuristic must declare its score meaning separately. API metadata identifies source, meaning and forecast horizon.
- Member 3 exports plan_actions(simulation_state, risk_map, agents, strategy) returning a list of AgentAction. Propose a one-cell orthogonal move, suppression of the current or an orthogonal neighbouring cell, and refill at an assigned depot. Refill and wait use the current position as target. Suppression uses a positive amount and all other actions use zero. Share depot locations and exact limits when agreeing the scenario input format.
- Member 4 consumes SimulationResponse for create, get, step and reset, MetricsResponse for metrics, and CompareResponse for compare. POST step uses expected_step for stale request protection. An omitted or null actions field delegates to the planner and an empty list advances with no actions. Reset restores the creation configuration and seed and returns a new simulation ID. Bad payloads return validation errors. An unknown run returns 404. A stale or terminal step returns 409. Semantically invalid actions appear in rejected_actions while valid actions in that tick can proceed.
- Resource units are abstract in the synthetic mock. Remaining resources sum units' onboard balances. Benchmarks use the same initial stock, depot limits, schedules and ignition points. A cell counts as one hectare from first ignition. Containment time records the first step at which active fire reaches zero. A time-limit run retains a null containment time. Percentage improvements are signed, computed as 100 * (baseline - optimised) / baseline, and null when the baseline is zero or the metric is unavailable. Containment takes precedence over time limit if both occur on the last step.

## API example payloads

Create a synthetic scenario (proposed preset identifier):

    {"scenario_id":"synthetic_flat","ignition_points":[[32,32]],
     "duration_steps":36,"seed":7,"strategy":"baseline"}

Step with the planner:

    {"expected_step":0}

Step with an explicit intervention:

    {"expected_step":0,"actions":[{"agent_id":1,"action_type":"suppress",
       "target":[32,32],"resource_amount":1,"reason":"Adjacent active cell"}]}

Compare both strategies on two paired seeds:

    {"scenarios":[{"scenario_id":"synthetic_flat","ignition_points":[[32,32]],
      "duration_steps":36}],"seeds":[7,19]}

GET state, GET metrics and POST reset use the run ID from the creation response. An API sample snapshot can be inspected with the synthetic mock command in STATUS.md.
