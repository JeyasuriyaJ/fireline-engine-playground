from fastapi.testclient import TestClient
from api.demo import app
from engine.scenario_loader import build_scenario
from api.schemas import ScenarioRequest
from agents.planner import build_planner
from engine.planning import advance_with_planner
from collections import Counter
import json
from pathlib import Path
from shared.contracts import Strategy
with TestClient(app) as c:
 f=c.get('/api/playground/presets/synthetic_controlled').json()
 e=f['processed_dataset']['environment']; e.update(temperature_c=32,humidity_pct=55,wind_speed_mps=3,wind_direction_deg=270,fuel_moisture=[[.55]*64 for _ in range(64)])
 s=dict(f,scenario_id='synthetic_controlled',ignition_points=[[32,32],[35,35],[34,33]],duration_steps=36)
 rows=[]
 for seed in [7,8,9,10,11,12]:
  r=c.post('/api/compare',json=dict(scenarios=[s],seeds=[seed]));r.raise_for_status()
  row=r.json()['pairs'][0];rows.append(row)
  print(seed,[(row[k]['total_unique_burned_ha'],row[k]['status']) for k in ('baseline','optimised')],flush=True)
 scenario=ScenarioRequest.model_validate(s)
 passive=build_scenario(scenario,7).engine
 while passive.status=='running':passive.step([])
 e=build_scenario(scenario,7).engine
 planner=build_planner(7,Strategy.OPTIMISED)
 actions=Counter();refilled=set();resumed=set()
 while e.status=='running':
  before=e.snapshot()
  r=advance_with_planner(e,planner,Strategy.OPTIMISED)
  assert not r.rejected_actions
  for a in r.recommendations:
   kind=a.action_type.value
   if kind=='suppress' and before.cell_states[a.target[0]][a.target[1]]==0:kind='wetline'
   actions[kind]+=1
   if kind=='refill':refilled.add(a.agent_id)
   if kind in ('suppress','wetline') and a.agent_id in refilled:resumed.add(a.agent_id)
 final=e.snapshot()
 print('trace',actions,resumed,'pending',len(final.containment_timers),'passive',passive.snapshot().metrics,flush=True)
 scenario_config = rows[0]['scenario_config']
 for row in rows:
  row.pop('scenario_config')
 scenario_config.pop('processed_dataset')  # Each pair records the dataset provenance and digest.
 Path('docs/controlled_containment_benchmark.json').write_text(json.dumps(dict(scenario_config=scenario_config,pairs=rows,seed7_actions=actions,seed7_resumed=sorted(resumed),seed7_passive=passive.snapshot().metrics.model_dump(mode='json')),indent=2) + '\n')
