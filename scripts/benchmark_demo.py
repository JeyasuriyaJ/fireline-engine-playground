"""Reproduce measured synthetic comparisons; no training or accuracy claims."""
import json
import time
from pathlib import Path
from agents.planner import PLANNER_ID, build_planner
from api.schemas import CompareRequest, ScenarioRequest
from engine.benchmark import compare
from engine.datasets import synthetic_processed_fixture
from shared.contracts import Agent, RefillDepot, Weather


def main():
    records = []
    started = time.perf_counter()
    for name in ('flat', 'ridge', 'wind_shift', 'wet'):
        fixture = synthetic_processed_fixture()
        env = fixture.environment
        if name == 'ridge':
            for row in range(64):
                for col in range(64):
                    env.elevation_m[row][col] = col*10
                env.burnable_mask[row][28] = 30 <= row <= 33
        if name == 'wet':
            env.fuel_moisture = [[.8]*64 for _ in range(64)]
        fixture.provenance.dataset_id = 'demo-benchmark-'+name
        fixture.provenance.description = 'Synthetic demonstration benchmark: '+name
        scenario = ScenarioRequest(scenario_id='demo-'+name, processed_dataset=fixture,
            ignition_points=[(32,32),(35,35)], duration_steps=20,
            agents=[Agent(agent_id=i+1,position=p,resource_remaining=4,resource_capacity=4,
                cooldown_steps_remaining=0,available=True) for i,p in enumerate([(31,32),(34,35),(32,34)])],
            refill_depots=[RefillDepot(position=(30,32),remaining_stock=8)],
            weather_changes=[{'step':5,'weather':Weather(temperature_c=35,humidity_pct=20,
                wind_speed_mps=8,wind_direction_deg=90)}] if name=='wind_shift' else [])
        result = compare(CompareRequest(scenarios=[scenario],seeds=[7,8,9,10]),
            lambda s,seed,strategy: build_planner(seed,strategy),planner_config_id=PLANNER_ID)
        for pair in result.pairs:
            row = pair.model_dump(mode='json')
            records.append(row)
            print(name,pair.seed,pair.baseline.total_unique_burned_ha,pair.optimised.total_unique_burned_ha,
                  round(pair.burned_area_improvement_pct or 0,2),flush=True)
    output={'label':'Synthetic, uncalibrated demonstration; no real-world performance claim',
            'elapsed_seconds':time.perf_counter()-started,'pairs':records}
    Path('docs/team_planner_benchmark_results.json').write_text(json.dumps(output),encoding='utf-8')
    print('Seconds:',round(output['elapsed_seconds'],2))

if __name__ == '__main__':
    main()
