# Module 4 interventions

The simulation engine owns unit positions, resource balances, cooldowns, depot stock and the temporary containment grid. Member 3 passes a sequence of the existing AgentAction models into SpreadEngine.step(actions). A completed tick returns a simulation snapshot. Read engine.rejected_actions for that tick's rejected agent IDs and reasons, and engine.depot_stocks() for a detached copy of depot balances.

| Action | Eligibility and simulated effect |
|---|---|
| Move | Available unit outside cooldown. Exactly one orthogonal cell. Burning and non-burnable destinations block movement. Adds 100 metres to travel. |
| Suppress | Available unit outside cooldown. Target is the unit position or an orthogonal neighbour with fuel and an unburned or burning state. Charge the requested amount, at least one unit and no more than the onboard balance. Set cell intensity to zero and protect for two spread ticks. Extra units do not extend protection. |
| Refill | Available unit outside cooldown at the requested depot, with spare onboard capacity. Transfer up to two units per action, limited by actual stock and capacity. The action amount is zero because the engine calculates the transfer. |
| Wait | Same position as the current unit. No state change. Available during cooldown or when the unit is unavailable. |

The engine rejects all actions from a unit that submits more than one action in a tick. It also rejects malformed or infeasible actions and can still execute other units' valid actions. Units resolve in ascending ID order, including contention for finite stock. The spread phase still computes cell transitions synchronously after actions finish. The model allows multiple units on a passable cell.

Suppression and refill each impose a cooldown of one full subsequent tick. Cooldown advances even without an action. Protection applies during the application tick and the following tick. When protection expires, a previously burning cell resumes burning with its held intensity. A protected unburned cell returns to unburned and may ignite later. Unique burned area counts a formerly burning cell even after suppression and counts a reignition only once. The run is contained only when no burning or temporarily suppressed fire remains.

Both synthetic presets start the unit with four resource units and place a depot with three additional units at [31, 32]. In a run without external deliveries, onboard balance plus depot stock plus cumulative consumption is constant. The public remaining resources metric counts onboard resources. Refills move resources from depot stock to onboard stock without affecting cumulative consumption.

From the workspace with the project environment installed:

    .\.venv\Scripts\python.exe -m pytest tests/test_engine.py tests/test_integration.py -q

For a judge demo, start the flat preset with seed 7 and ignitions at [32, 32] and [32, 33]. Send a suppress action for unit 1 at [32, 32] with amount 1. The cell becomes contained, the unit drops from four to three units of onboard resource, and the second ignition stays active. Advance another tick and show the first cell resume burning while preserving its fuel and prior burned-area contribution.
