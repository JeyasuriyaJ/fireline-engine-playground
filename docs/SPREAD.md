# Module 2 wildfire spread

## Run the synthetic fixture

From the repository root, using the environment from STATUS.md:

    .\.venv\Scripts\python.exe -c "from engine.spread import SpreadEngine; from shared.example_state import mock_state; engine = SpreadEngine(mock_state(), 7); print({'data_source':'synthetic_contract_mock','metrics':engine.step().metrics.model_dump(mode='json')})"
    .\.venv\Scripts\python.exe -m pytest tests/test_engine.py tests/test_integration.py -q

The fixture is synthetic. It places a single ignition at [32, 32] and uses uniform fuel and terrain with a westerly wind. Metrics from it describe simulated behavior.

## Equations and tick order

For a source i burning at the start of the tick and an eligible neighbouring target j:

    m = distance(i, j) / 100 m
    g = clip((elevation_j - elevation_i) / distance(i, j),
             -tan(slope_j), tan(slope_j))
    w = projection of the downwind velocity onto the i-to-j direction, in m/s
    D = exp(clip(0.12 * w + 2.0 * g, -3, 3))
    W = exp(clip(0.025 * (temperature_c - 25)
                 - 0.012 * (humidity_pct - 40), -2, 2))
    h_ij = 0.9 * intensity_i * remaining_fuel_j * vegetation_density_j
           * (1 - fuel_moisture_j) * W * D / m
    p_j = 1 - exp(-sum_i h_ij)

Each hazard is dimensionless per 10-minute tick. Elevation and distances are in metres, slope and wind bearings in degrees, humidity in percentage points, and intensity and fuel on unitless 0-to-1 scales. The downwind bearing is the meteorological FROM bearing plus 180 degrees. Directional grade uses elevation for its sign and slope for its local magnitude cap. Diagonal neighbours are farther away. At the grid boundary the source and destination slices overlap only within the map.

The engine computes all ignition probabilities and draws one random number for every cell before changing any cell. A new ignition starts at intensity 0.5 without fuel consumption that tick. Previously burning cells consume up to 0.2 fuel units per tick. Their intensity becomes 0.25 + 0.75 times remaining fuel, or zero when fuel is exhausted. A source that exhausts its fuel during the tick can contribute spread during that tick. Once a cell burns out, it stays BURNED. Non-burnable cells stay inert. A CONTAINED cell is ineligible while held in that state. The intervention module owns the temporary containment timer and release.

The same seed generates the same sequence of full-grid draws independently of how many cells are eligible. This gives future paired policies the same random number for the same cell and step. Snapshots are detached from the engine. Unique burned area counts cells ever ignited, including the initial ignition and any cells still burning. Each cell is one hectare.

## Assumptions and judge explanation

The coefficients set the behavior of a tractable prototype. They have not been fitted to observed fires. Wind and slope bias adjacent-cell spread but the engine has no spotting, continuous flame front, or fuel-class rate model. Weather is static by default. Module 3 can supply a step-indexed weather schedule. Module 4 applies suppression before spread and owns temporary containment timers. The engine's probability output is the cellular automaton's conditional one-tick ignition probability, distinct from the planned Member 2 trained inference.

A concise explanation for judges:

"Each burning neighbour contributes a hazard based on local fuel and weather. Downwind and uphill cells generally receive more exposure. We sum those hazards and turn the result into a probability between zero and one. All cells draw from the same previous tick, so the result does not depend on traversal order. Our paired benchmarks will reuse the same cell-by-cell random draws, so improvements can be attributed to strategy under the simulated conditions."



