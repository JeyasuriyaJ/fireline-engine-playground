import type {CreateSimulationRequest,CompareRequest,SimulationState,SimulationMetrics,StrategyComparisonResponse,ScenarioPreset} from '../types/simulation';
import {validateSimulationPayload} from '../utils/validation';
export class ApiError extends Error {details?:string[];}
export const getApiBaseUrl=()=>window.location.origin;
export const apiPath = (path: string) => `${window.location.pathname.startsWith('/model-preview/') ? '/model-preview' : ''}${path}`;
const sessions=new Map<string,{request:CreateSimulationRequest,state:SimulationState}>();
async function call(path:string,body?:unknown):Promise<any>{const r=await fetch(apiPath('/api'+path),{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw new ApiError(JSON.stringify(d.detail??d));return d;}
export const requestSandbox = call;
export const scenarios: ScenarioPreset[] = [
  {
    id: 'synthetic_controlled', name: 'Controlled Wildfire (Synthetic)',
    description: 'Three ignition cells, five crews and two finite depots under moderate conditions',
    terrain_label: 'Synthetic forest', default_seed: 7,
    default_environment: {temperature_c: 32, humidity_pct: 55, wind_speed_mps: 3,
      wind_direction_deg: 270, moisture_override: .55, unit_count: 5, unit_capacity: 2},
    default_ignitions: [[32, 32], [35, 35], [34, 33]], max_steps: 36,
  },
  {
    id: 'synthetic_escalating', name: 'Escalating Wildfire (Synthetic)',
    description: 'Three crews with 15 total suppressant units under dry, windy conditions',
    terrain_label: 'Synthetic forest', default_seed: 7,
    default_environment: {temperature_c: 36, humidity_pct: 18, wind_speed_mps: 8.5,
      wind_direction_deg: 270, unit_count: 3, unit_capacity: 4},
    default_ignitions: [[32, 32], [35, 35]], max_steps: 60,
  },
  {
    id: 'wind_shift_challenge', name: 'Wind Shift Emergency (Synthetic)',
    description: 'Four crews. Trigger the disruption at step five in Emergency Replanning.',
    terrain_label: 'Synthetic ridge', default_seed: 7,
    default_environment: {temperature_c: 32, humidity_pct: 30, wind_speed_mps: 4,
      wind_direction_deg: 270, unit_count: 4, unit_capacity: 4},
    default_ignitions: [[32, 32], [35, 35]], max_steps: 20,
  },
  {
    id: 'synthetic_flat',
    name: 'Synthetic flat forest',
    description: 'Actual seeded simulation; synthetic environmental data',
    terrain_label: 'Synthetic',
    default_seed: 7,
    default_environment: { temperature_c: 32, humidity_pct: 30, wind_speed_mps: 4, wind_direction_deg: 270 },
    default_ignitions: [[32, 32]],
    max_steps: 20,
    is_mock_fixture: false,
  },
  {
    id: 'synthetic_ridge',
    name: 'Synthetic ridge & barrier',
    description: 'Actual seeded simulation with slope and barrier; synthetic data',
    terrain_label: 'Synthetic',
    default_seed: 7,
    default_environment: { temperature_c: 32, humidity_pct: 30, wind_speed_mps: 4, wind_direction_deg: 270 },
    default_ignitions: [[32, 32]],
    max_steps: 20,
    is_mock_fixture: false,
  },
  {
    id: 'synthetic_settlement',
    name: 'Wind-shift settlement (Synthetic)',
    description: 'Ridge pass + step-5 wind reversal toward synthetic asset overlay (no real casualty data)',
    terrain_label: 'Synthetic Assets',
    default_seed: 7,
    default_environment: {
      temperature_c: 31, humidity_pct: 32, wind_speed_mps: 4, wind_direction_deg: 270,
      unit_count: 3, unit_capacity: 4,
    },
    default_ignitions: [[32, 32], [35, 35]],
    max_steps: 20,
    is_mock_fixture: false,
  },
];
function convert(d:any,req:CreateSimulationRequest,previous?:SimulationState):SimulationState{
 const s=d.state,m=s.metrics,flat=s.cell_states.flat();
 const metrics:SimulationMetrics={total_burned_area_ha:m.total_unique_burned_ha,active_fire_area_ha:m.active_fire_ha,active_fire_cells:m.active_fire_ha,burned_cells:flat.filter((x:number)=>x===2).length,contained_cells:flat.filter((x:number)=>x===3).length,elapsed_minutes:s.elapsed_minutes,containment_status:m.status==='contained'?'contained':'uncontained',containment_pct:null,resource_consumption:m.resource_consumed,remaining_resources:m.remaining_resources,agent_travel_distance_m:m.agent_travel_distance_m,containment_time_minutes:m.containment_time_minutes};
 const history=[...(previous?.history??[]).filter(x=>x.step<s.step),{step:s.step,elapsed_minutes:s.elapsed_minutes,burned_area_ha:m.total_unique_burned_ha,active_fire_cells:m.active_fire_ha,contained_cells:metrics.contained_cells,resource_consumption:m.resource_consumed}].slice(-250);
 const state:SimulationState={id:d.simulation_id,status:d.user_stopped||m.status!=='running'?'completed':'configured',scenario_id:req.scenario_id,scenario_name:req.scenario_id,strategy:req.strategy??'baseline',seed:req.seed??7,step:s.step,max_steps:req.max_steps??500,elapsed_minutes:s.elapsed_minutes,outcome:m.status,termination_reason:d.termination_reason??null,resource_status:d.resource_status??'active',user_stopped:Boolean(d.user_stopped),fire_front_count:Array.isArray(d.fire_fronts)?d.fire_fronts.length:0,refill_depots:s.refill_depots,cell_states:s.cell_states,fire_intensity:s.fire_intensity,remaining_fuel:s.remaining_fuel,environment:s.environment,risk_map:{scores:d.risk_map,model_name:d.risk_metadata.source,definition:d.risk_metadata.meaning},agents:s.agents.map((agent: any) => {
   const action = d.applied_actions?.find((item: any) => item.agent_id === agent.agent_id);
   const activity = {move:'moving', suppress:'suppressing', refill:'refilling'}[action?.action_type as 'move'|'suppress'|'refill'];
   const route = action?.route ?? [];
   const remainingSteps = Math.max(0, route.length - (action?.action_type === 'move' ? 2 : 1));
   return {
     agent_id: agent.agent_id, label: 'F' + agent.agent_id, position: agent.position,
     status: !agent.available ? 'unavailable' : activity ?? (agent.cooldown_steps_remaining ? 'cooling_down' : 'available'),
     assignment: action?.action_type === 'wait' ? 'Waiting' : action?.assigned_target ? action.reason : null,
     target: action?.assigned_target ?? null, last_action: action,
     remaining_resources: agent.resource_remaining, max_resources: agent.resource_capacity,
     cooldown: agent.cooldown_steps_remaining, route,
     eta_minutes: route.length ? remainingSteps * 10 : null,
     travel_distance_m: d.agent_distance_m?.[agent.agent_id] ?? 0,
   };
 }),metrics,history,vulnerability_layer:d.vulnerability_layer??null,safety_metrics:d.safety_metrics??null,data_source:'backend',notice:`Synthetic environment · ${d.risk_metadata.source === 'trained' ? 'synthetic-trained model risk (not real-world validated)' : 'untrained heuristic forecast (not validated probability)'} · actual engine and A* planners. Protection is temporary.`};
 return validateSimulationPayload(state);
}
export function readSandboxState(raw: any, config: { seed: number; duration_steps: number }, previous?: SimulationState) {
  const { environment } = raw.state;
  const state = convert(raw, {
    scenario_id: 'interactive_sandbox', strategy: 'optimised', seed: config.seed,
    environment, ignition_points: [], max_steps: config.duration_steps,
  }, previous);
  return { state, ignitions: Number(raw.sandbox_ignitions), pending: raw.state.containment_timers.length as number };
}
async function config(req: CreateSimulationRequest | CompareRequest) {
  const fixture = await call('/playground/presets/' + req.scenario_id);
  const {unit_count = 3, unit_capacity = 4, moisture_override, ...weather} = req.environment;
  const env = fixture.processed_dataset.environment;
  Object.assign(env, weather);
  if (moisture_override !== undefined) env.fuel_moisture = env.fuel_moisture.map((row: number[]) => row.map(() => moisture_override));
  const keepPresetAgents =
    fixture.agents.length === unit_count &&
    fixture.agents.length > 1 &&
    fixture.agents.every((a: any) => a.resource_capacity === unit_capacity);
  if (!keepPresetAgents) {
    const [row, col] = fixture.agents[0].position;
    const positions: [number, number][] = [];
    for (let r = 0; r < 64; r++) {
      for (let c = 0; c < 64; c++) {
        if (env.burnable_mask[r][c] && !req.ignition_points.some(([ir, ic]) => ir === r && ic === c)) {
          positions.push([r, c]);
        }
      }
    }
    positions.sort(([ar, ac], [br, bc]) => Math.abs(ar-row)+Math.abs(ac-col)-Math.abs(br-row)-Math.abs(bc-col));
    const deployment: [number, number][] = [];
    for (const position of positions) {
      if (deployment.every(([r, c]) => Math.max(Math.abs(position[0] - r), Math.abs(position[1] - c)) >= 3)) {
        deployment.push(position);
        if (deployment.length >= unit_count) break;
      }
    }
    for (const position of positions) {
      if (deployment.length >= unit_count) break;
      if (!deployment.includes(position)) deployment.push(position);
    }
    fixture.agents = deployment.map((position, index) => ({
      agent_id: index + 1, position, resource_remaining: unit_capacity,
      resource_capacity: unit_capacity, cooldown_steps_remaining: 0, available: true,
    }));
  }
  const weather_changes = Array.isArray(fixture.weather_changes)
    ? fixture.weather_changes.filter((change: any) => change.step < (req.max_steps ?? 20))
    : [];
  const payload: Record<string, unknown> = {
    ...fixture,
    scenario_id: req.scenario_id,
    ignition_points: req.ignition_points,
    duration_steps: req.max_steps ?? 20,
    weather_changes,
  };
  if (fixture.vulnerability_layer) {
    payload.vulnerability_layer = fixture.vulnerability_layer;
  }
  return payload;
}

export async function checkBackendHealth(){try{await call('/playground/presets/synthetic_flat');return {ok:true,message:'Connected to actual FIRELINE backend; synthetic data, heuristic risk'};}catch(e){return {ok:false,message:String(e)};}}
export async function createSimulation(req:CreateSimulationRequest){const d=await call('/simulations',{...await config(req),seed:req.seed??7,strategy:req.strategy??'baseline'});const state=convert(d,req);sessions.set(state.id,{request:req,state});return state;}
function session(id:string){const s=sessions.get(id);if(!s)throw new ApiError('Unknown local session; initialise again');return s;}
export async function getSimulation(id:string){const s=session(id);s.state=convert(await call('/simulations/'+id),s.request,s.state);return s.state;}
export async function stepSimulation(id:string){const s=session(id);s.state=convert(await call('/simulations/'+id+'/step',{expected_step:s.state.step}),s.request,s.state);return s.state;}
export async function fastForwardSimulation(id:string,steps=10){const s=session(id);s.state=convert(await call('/simulations/'+id+'/fast-forward',{expected_step:s.state.step,steps}),s.request,s.state);return s.state;}
export async function stopSimulation(id:string){const s=session(id);s.state=convert(await call('/simulations/'+id+'/stop',{}),s.request,s.state);return s.state;}
export async function resetSimulation(id:string){const s=session(id);const next=convert(await call('/simulations/'+id+'/reset',{}),s.request);sessions.delete(id);sessions.set(next.id,{request:s.request,state:next});return next;}
export async function setWeather(id: string, environment: CreateSimulationRequest['environment']) {
  const run = session(id);
  const {temperature_c, humidity_pct, wind_speed_mps, wind_direction_deg} = environment;
  const weather = {temperature_c, humidity_pct, wind_speed_mps, wind_direction_deg};
  const response = await call('/simulations/' + id + '/weather', {expected_step: run.state.step, weather});
  run.state = convert(response, run.request, run.state);
  return run.state;
}
export async function getSimulationMetrics(id:string){return (await getSimulation(id)).metrics;}
export async function compareStrategies(req:CompareRequest):Promise<StrategyComparisonResponse>{
 // Actual engine timelines; bounded at 40 run-steps, with identical initial inputs/seed.
 const initial=await config(req),seed=req.seed;const timelines:SimulationState[][]=[];
 for(const strategy of ['baseline','optimised'] as const){const request={...req,strategy};let d=await call('/simulations',{...initial,seed,strategy});let state=convert(d,request);const frames=[state];const batchSize=(req.max_steps??20)>40?10:1;while(state.status!=='completed'){if(batchSize>1){d=await call('/simulations/'+state.id+'/fast-forward',{expected_step:state.step,steps:batchSize});}else{d=await call('/simulations/'+state.id+'/step',{expected_step:state.step});}state=convert(d,request,state);if(frames.length<120||state.status==='completed')frames.push(state);}timelines.push(frames);}
 const [baseline,optimised]=timelines;return {comparison_id:crypto.randomUUID(),scenario_id:req.scenario_id,seed,environment:req.environment,ignition_points:req.ignition_points,total_steps:Math.max(baseline.length,optimised.length)-1,baseline:baseline[baseline.length-1],optimised:optimised[optimised.length-1],baseline_timeline:baseline,optimised_timeline:optimised,data_source:'backend',notice:'Actual paired engine runs; same seed/configuration/weather schedule. Synthetic asset metrics are simulated exposure indices, not real casualties.'};
}
