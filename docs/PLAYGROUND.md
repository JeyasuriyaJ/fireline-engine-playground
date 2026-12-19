# Fireline standalone engineering playground

The playground is served by the real FastAPI backend and all simulation transitions are performed by SpreadEngine. Its presets are synthetic. The page uses only local HTML, CSS and JavaScript, and it does not require a frontend build or internet connection after dependencies are installed.

## Start

From PowerShell, install Python 3.12 if it is not already available to the Windows Python launcher. From the project directory:

    Set-Location -LiteralPath 'C:\Users\DELL\OneDrive\Documents\ChatGPT\Jeyasuriya'
    py -3.12 -m venv .venv
    .\.venv\Scripts\python.exe -m pip install -r requirements.txt
    .\.venv\Scripts\python.exe -m pytest -q
    .\.venv\Scripts\python.exe -m uvicorn api.main:app --host 127.0.0.1 --port 8000

Keep the server terminal open and visit http://127.0.0.1:8000/playground. Stop the server with Ctrl+C in that terminal. If dependencies are already installed, start with the final command. For a fully offline installation, prepare and verify the wheelhouse described in REVIEW_REMEDIATION.md on the target machine.

## Controls

- Choose Flat forest or Ridge and barrier, set a seed, duration, moisture and weather. Click the grid before creating a run to toggle ignition points. The current selection is shown above the grid. For exact coordinates, set Cell row and Cell column and click Select cell. Clicking an existing ignition toggles it off.
- Create run initializes the engine. Start advances continuously. Pause stops requesting new steps, though a step already in flight may finish. Step advances once. Reset restores the initial seed and scenario and receives a new run ID. New setup returns to ignition selection and creates a new run on the next Create run.
- Change wind speed, meteorological wind-from bearing, temperature or humidity while paused, then click Apply weather now. The change affects the next simulation tick. A reset restores the weather specified at creation. Changing moisture takes effect on the next newly created run.
- For a manual intervention, pause, choose an action, select a target using the grid or row and column, then click Apply action + step. The action is validated and the engine advances one tick even if the action is rejected. The message reports rejections. Move is one orthogonal cell. Suppress targets the unit's current or an orthogonal neighbour and costs at least one resource unit. Refill and wait target the unit's current cell. Refilling requires a depot and stock.
- The grid uses green for unburned, orange for burning, dark grey for burned, blue for temporarily contained and light grey for non-burnable. A white dot is a simulated unit. Live metrics count unique ignited hectares, active burning hectares, elapsed minutes, remaining onboard resources, status, depot stock and active holds. Active fire can be zero while a temporarily suppressed fire is still held; status stays running until fire is extinguished or the time limit is reached.

## Repeatable manual scenarios

Each scenario starts with the default flat preset, seed 7, moisture 0.25, wind 4 m/s from 270 degrees, temperature 28 C, humidity 40%, duration 36, and ignition [32,32], unless stated otherwise. Click New setup between scenarios. When changing presets, wait for the new preview before selecting cells.

1. **Normal propagation.** Create the default run and click Step six times. Burning cells can ignite neighbouring cells, elapsed time reaches 60 minutes and burned-area metrics increase when new cells ignite.
2. **Strong directional wind.** Set wind speed to 20 m/s and wind from 270 degrees before Create run. Step several times. This wind favours eastward spread in the model. Individual stochastic runs may vary; compare several seeds before drawing conclusions.
3. **Changing wind direction.** Create a run with wind 20 m/s from 270 degrees and advance several steps. Pause, set wind-from direction to 90 degrees, and click Apply weather now. Subsequent steps use an easterly wind, favouring westward spread. Existing burned cells remain part of the history.
4. **High fuel moisture.** Set moisture to 1, create a run and step until it ends. Neighbour ignition probability is zero in the current model, so the initial fire burns out without igniting neighbours. Repeat with moisture 0.25 to compare.
5. **Terrain barrier.** Choose Ridge and barrier. Toggle off [32,32] using row 32, column 32 and Select cell. Add ignition [10,27] using row 10, column 27 and Select cell. Create and advance. The light-grey barrier in column 28 is non-burnable except for rows 30 through 33. Fire can travel around the barrier or through the opening.
6. **Resource constraints.** Create the default run, enter row 32 and column 32 and select the cell. Choose Suppress, enter amount 5 and apply. Unit 1 begins with 4 units, so the action is rejected, stock stays non-negative, and the engine still advances one tick.
7. **Fire suppression.** Create the default run, select cell [32,32] as the action target, choose Suppress and amount 1, then apply. The cell becomes blue, the unit has 3 resources, and the hold lists a positive held intensity. Elapsed time becomes 10 minutes.
8. **Temporary containment expiry.** Continue the preceding case. The active fire area is zero while the run remains running and the hold has one remaining step. Click Step once. The held fire returns to burning and the timer disappears. This behaviour is a modelling assumption.
9. **Reproducibility.** Create the default run and click Step six times with no interventions. Note the grid and metrics. Click Reset, then click Step six times again. With the same seed, initial configuration and sequence of actions and weather changes, the grid and metrics should match. Reset returns a new simulation ID internally.

The synthetic presets start with one agent at [31,32], four onboard resource units, and a depot with three units at the same location. They do not demonstrate Member 3's real multi-agent planner or Member 4's dashboard. Predictive risk currently uses the labelled engine fallback when no actual model is configured.

## Verification

    .\.venv\Scripts\python.exe -m pytest -q

The full 98-test suite passed in the development environment. A local browser session exercised creating and stepping a synthetic run, manual suppression and hold expiry, continuous playback, pause, changing wind, reset and New setup. The TestClient emitted a dependency deprecation warning.
