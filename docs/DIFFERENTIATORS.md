# Competition differentiators

Dynamic wind and multi-scenario paired benchmarks are already supported. Dynamic weather helps demonstrate adaptation at tick boundaries. Its trade-off is dependence on the supplied weather schedule. Paired seeds make strategy comparisons less sensitive to stochastic variation, but they do not establish real-world accuracy.

The new ensemble forecast runs a synthetic scenario repeatedly with distinct seeds and no interventions. For each cell, reach_probability is the fraction of runs in which fire reached it by the configured horizon or earlier containment. The standard_error grid uses sqrt(p * (1 - p) / N), the plug-in Monte Carlo standard error of the estimated proportion. It measures variability due to the sampled simulation random draws. It does not account for uncertain inputs, uncalibrated model coefficients or real-world model error. At probabilities zero and one it is zero even when the finite sample does not establish certainty. Each run stops at containment or its time limit, and terminal counts are included.

The endpoint accepts the same scenario fields as the comparison API:

    $payload = @{
        scenario = @{
            scenario_id = 'synthetic_flat'
            ignition_points = @(,(32, 32))
            duration_steps = 4
        }
        seeds = @(7, 19)
    } | ConvertTo-Json -Depth 10
    Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8000/api/forecast' -ContentType 'application/json' -Body $payload

The JSON response contains the synthetic data source, seeds, horizon in steps, two 64 by 64 grids, per-run burned areas, and contained and time-limited counts. Both grids can be rendered by Member 4. Computation scales with the number of seeds and horizon, and the synchronous endpoint holds the request until it finishes.

A measured local test used the synthetic flat preset, ignition [32,32], four steps and seeds 0 through 19, with no actions. Burned area had mean 7.45 ha and range 1 to 15 ha. Two runs contained naturally and 18 reached the time limit. Thirty-four cells were reached in some but not all runs. The local elapsed time was approximately 2.0 seconds in the temporary Python 3.12 environment. Timing varies by machine. These figures describe this synthetic simulator and are not a benchmark for an intervention strategy.

Predictive containment planning and failure reassignment belong to Member 3's planner. They require actual planner and agent availability scenarios before they can be measured. Reinforcement learning would add training and validation risk without evidence that it improves the existing scenario; it is deferred.

For judges: "We run the same scenario with several random seeds. The resulting map shows how often each cell was reached in our model and how sensitive that estimate is to random sampling. We also compare strategies with paired random draws so each policy faces matching simulated conditions."

