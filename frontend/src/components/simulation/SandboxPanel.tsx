import { useCallback, useEffect, useRef, useState } from 'react';
import { AgentMonitor } from '../agents/AgentMonitor';
import { SimulationMap } from './SimulationMap';
import { changeMission, previewSandbox, startSandbox, type Deployment, type Mission } from '../../services/sandbox';
import { CellState, type AgentState, type CellCoord, type SimulationLifecycleStatus } from '../../types/simulation';

const DEFAULTS: Deployment = { crew_count: 5, crew_capacity: 2, depot_count: 2, depot_capacity: 7, duration_steps: 100, seed: 7 };
const TOOLS = ['Select / Inspect', 'Place Firefighter', 'Place Depot', 'Ignite Fire', 'Pan / Rotate'] as const;
type Tool = typeof TOOLS[number];
const BUTTON = 'rounded-md border border-fireline-border bg-fireline-card px-3 py-1.5 text-xs font-medium text-fireline-text disabled:opacity-40 aria-pressed:border-fireline-risk aria-pressed:bg-fireline-risk/20';
const sameCell = (a: CellCoord, b: CellCoord) => a[0] === b[0] && a[1] === b[1];
const returning = (agent: AgentState) => agent.last_action?.action_type === 'move' && /depot/i.test(agent.last_action.reason);

export interface SandboxTelemetry {
  lifecycle: SimulationLifecycleStatus;
  step: number | null;
  maxSteps?: number;
  minutes: number | null;
  activeCells: number | null;
}

export function SandboxPanel({ active, onTelemetry }: { active: boolean; onTelemetry: (view: SandboxTelemetry) => void }) {
  const [deployment, setDeployment] = useState(DEFAULTS);
  const [manual, setManual] = useState(false);
  const [manualDepots, setManualDepots] = useState(false);
  const [crews, setCrews] = useState<CellCoord[]>([]);
  const [depots, setDepots] = useState<CellCoord[]>([]);
  const [preview, setPreview] = useState<Mission>();
  const [mission, setMission] = useState<Mission>();
  const [tool, setTool] = useState<Tool>('Select / Inspect');
  const [cell, setCell] = useState<CellCoord | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [risk, setRisk] = useState(false);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [events, setEvents] = useState<string[]>([]);
  const pending = useRef(false);
  const checkReallocation = useRef(false);

  useEffect(() => {
    let live = true;
    previewSandbox().then(result => { if (live) setPreview(result); })
      .catch((err: Error) => { if (live) setError(err.message); });
    return () => { live = false; };
  }, []);

  const perform = useCallback(async (operation: () => Promise<void>, pauseOnFailure = false) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try { await operation(); }
    catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      if (pauseOnFailure) setPaused(true);
    }
    finally { pending.current = false; setBusy(false); }
  }, []);

  const addEvents = useCallback((lines: string[]) => setEvents(previous => [...lines, ...previous].slice(0, 7)), []);
  const advance = useCallback((run: Mission) => perform(async () => {
    const next = await changeMission(run, 'step');
    setMission(next);
    const { state } = next;
    const actions = state.agents.flatMap(agent => agent.last_action ? [agent.last_action] : []);
    const label = `${state.elapsed_minutes} min · `;
    const lines: string[] = [];
    if (actions.some(action => action.action_type === 'suppress')) lines.push('Suppression in progress');
    if (actions.some(action => action.action_type === 'refill')) lines.push('Firefighter refilling from finite depot stock');
    if (actions.some(action => action.action_type === 'move' && /depot/i.test(action.reason))) lines.push('Firefighter returning to depot');
    if (actions.some(action => action.action_type === 'move' && !/depot/i.test(action.reason))) lines.push('Firefighters dispatched');
    if (checkReallocation.current && state.agents.some((agent, index) => {
      const oldTarget = run.state.agents[index]?.target;
      return oldTarget && agent.target && !sameCell(oldTarget, agent.target);
    })) lines.push('Resources reallocated · crew assignments updated');
    checkReallocation.current = false;
    if (state.outcome === 'contained') lines.unshift(state.termination_reason === 'natural_burnout' ? 'Natural burnout' : 'Fire contained');
    if (run.state.resource_status !== 'exhausted' && state.resource_status === 'exhausted') lines.unshift('Resources exhausted');
    if (lines.length) addEvents(lines.map(line => label + line));
  }, true), [addEvents, perform]);

  const running = mission?.state.outcome === 'running' && !mission.state.user_stopped;
  useEffect(() => {
    const state = mission?.state;
    onTelemetry({
      lifecycle: !mission || !mission.ignitions ? 'configured' : !running ? 'completed' : paused ? 'paused' : 'running',
      step: state?.step ?? null, maxSteps: state?.max_steps,
      minutes: state?.elapsed_minutes ?? null, activeCells: state?.metrics.active_fire_cells ?? null,
    });
  }, [mission, onTelemetry, paused, running]);
  useEffect(() => {
    if (!active || !mission || !running || paused || busy) return;
    const timer = window.setTimeout(() => void advance(mission), 1050);
    return () => window.clearTimeout(timer);
  }, [active, advance, busy, mission, paused, running]);

  const base = mission?.state ?? preview?.state;
  const draftAgents: AgentState[] = crews.map((position, index) => ({
    agent_id: index + 1, label: `F${index + 1}`, position, status: 'available', assignment: null,
    target: null, remaining_resources: deployment.crew_capacity, max_resources: deployment.crew_capacity,
    travel_distance_m: 0,
  }));
  const stock = base?.refill_depots?.reduce((total, depot) => total + depot.remaining_stock, 0) ?? 0;
  const showDefaultDeployment = !manual && deployment.crew_count === 5 && deployment.depot_count === 2;
  const map = base && !mission ? {
    ...base,
    agents: manual ? draftAgents : showDefaultDeployment ? base.agents.map(agent => ({
      ...agent, remaining_resources: deployment.crew_capacity, max_resources: deployment.crew_capacity,
    })) : [],
    refill_depots: manualDepots ? depots.map(position => ({ position, remaining_stock: deployment.depot_capacity })) :
      showDefaultDeployment ? base.refill_depots?.map(depot => ({ ...depot, remaining_stock: deployment.depot_capacity })) : [],
  } : base;

  const canIgnite = Boolean(mission && !mission.state.user_stopped && mission.state.step < deployment.duration_steps);
  const confirm = () => {
    if (!cell || !base) return;
    const [row, col] = cell;
    setError('');
    if (tool === 'Ignite Fire' && mission && canIgnite) {
      void perform(async () => {
        const next = await changeMission(mission, 'ignitions', cell);
        setMission(next);
        setCell(null);
        checkReallocation.current = running === true;
        addEvents([`${next.state.elapsed_minutes} min · ${running ? 'Secondary ignition detected · risk recomputed' : 'New ignition detected'} [${row}, ${col}]`]);
      });
      return;
    }
    const isCrew = tool === 'Place Firefighter';
    if (mission || (isCrew ? !manual : !manualDepots)) return;
    const positions = isCrew ? crews : depots;
    const limit = isCrew ? deployment.crew_count : deployment.depot_count;
    const update = isCrew ? setCrews : setDepots;
    if (positions.some(position => sameCell(position, cell))) {
      update(positions.filter(position => !sameCell(position, cell)));
    } else if (base.cell_states[row][col] !== CellState.UNBURNED || positions.length >= limit) {
      setError('Choose a traversable cell and stay within the configured deployment count.');
    } else {
      update([...positions, cell]);
    }
    setCell(null);
  };

  function start() {
    void perform(async () => {
      const next = await startSandbox({ ...deployment, crew_positions: manual ? crews : undefined, depot_positions: manualDepots ? depots : undefined });
      setMission(next);
      checkReallocation.current = false;
      setPaused(false);
      setCell(null);
      setTool('Ignite Fire');
      setEvents(['0 min · Mission started. Select a forest cell to ignite.']);
    });
  }

  function reset() {
    void perform(async () => {
      if (mission && !mission.state.user_stopped) await changeMission(mission, 'stop');
      setMission(undefined);
      checkReallocation.current = false;
      setCell(null);
      setEvents([]);
      setPaused(false);
      setTool('Select / Inspect');
    });
  }

  const status = !mission ? 'Deployment' : base?.user_stopped ? 'Stopped by user' : !mission.ignitions ? 'Awaiting ignition' :
    base?.outcome === 'contained' ? (base.termination_reason === 'natural_burnout' ? 'Natural burnout' : 'Contained · no pending reignition') :
    base?.outcome === 'time_limit' ? 'Safety limit reached · containment not reached' : base?.resource_status === 'exhausted' ?
      'Firefighting resources exhausted — passive fire evolution continues.' : paused ? 'Paused' : 'Autonomous response';
  const confirmLabel = tool === 'Ignite Fire' ? 'Confirm Ignition' : 'Confirm Placement';
  const needsConfirm = tool === 'Ignite Fire' || tool === 'Place Firefighter' || tool === 'Place Depot';
  const activeResponse = base?.agents.some(agent => agent.status === 'moving' || agent.status === 'suppressing' || agent.status === 'refilling');
  const holding = base?.agents.find(agent => agent.last_action?.action_type === 'wait' && /Holding water|No reachable/.test(agent.last_action.reason));
  const fields = [
    ['crew_count', 'Firefighters', 1, 20], ['crew_capacity', 'Capacity per firefighter', 1, 20],
    ['depot_count', 'Depots', 0, 10], ['depot_capacity', 'Stock per depot', 1, 100],
    ['duration_steps', 'Safety limit (steps)', 1, 500], ['seed', 'Seed', 0, 2147483647],
  ] as const;
  return (
    <section aria-label="Interactive Sandbox" className="space-y-3">
      <div className="space-y-3 rounded-xl border border-fireline-border bg-fireline-panel p-4">
        <h2 className="text-base font-semibold text-fireline-text">Interactive Sandbox <span className="text-xs font-normal text-fireline-muted">· Synthetic</span></h2>
        {!mission && <div className="flex flex-wrap gap-3">
          {fields.map(([key, label, min, max]) => <label key={key} className="flex flex-col gap-1 text-xs text-fireline-muted">
            {label}
            <input aria-label={label} type="number" min={min} max={max} value={deployment[key]} onChange={event => {
              const value = event.currentTarget.valueAsNumber;
              if (Number.isInteger(value)) setDeployment(current => ({ ...current, [key]: value }));
            }} className="w-28 rounded-md border border-fireline-border bg-fireline-bg px-2 py-1.5 text-fireline-text" />
          </label>)}
        </div>}
        <div className="flex flex-wrap items-center gap-2">
          {!mission ? <>
            <button className={BUTTON} aria-pressed={!manual} onClick={() => { setManual(false); setManualDepots(false); setTool('Select / Inspect'); setCell(null); }}>Automatic Deployment</button>
            <button className={BUTTON} aria-pressed={manual} onClick={() => { setManual(true); setManualDepots(true); setTool('Place Firefighter'); setCell(null); }}>Manual Deployment</button>
            {!manual && <button className={BUTTON} aria-pressed={manualDepots} onClick={() => {
              setManualDepots(!manualDepots);
              setTool(manualDepots ? 'Select / Inspect' : 'Place Depot');
              setCell(null);
            }}>Custom Depots</button>}
            <button className={BUTTON} disabled={!preview || busy || (manual && crews.length !== deployment.crew_count) || (manualDepots && depots.length !== deployment.depot_count)} onClick={start}>Start Mission</button>
            {(manual || manualDepots) && <span className="text-xs text-fireline-muted">{manual ? `Placed ${crews.length}/${deployment.crew_count} firefighters · ` : ''}{depots.length}/{deployment.depot_count} depots placed</span>}
          </> : <>
            <button className={BUTTON} disabled={!canIgnite} onClick={() => setPaused(value => !value)}>{paused ? 'Resume Mission' : 'Pause Mission'}</button>
            <button className={BUTTON} disabled={!running || !paused || busy} onClick={() => void advance(mission)}>Step Mission</button>
            <button className={BUTTON} disabled={busy || base?.user_stopped} onClick={() => void perform(async () => setMission(await changeMission(mission, 'stop')))}>Stop Mission</button>
          </>}
          <button className={BUTTON} disabled={busy} onClick={reset}>Reset Mission</button>
        </div>
        <div className="flex flex-wrap items-center gap-2" aria-label="Sandbox map tools">
          {TOOLS.map(item => <button key={item} className={BUTTON} aria-pressed={tool === item}
            disabled={item === 'Ignite Fire' ? !canIgnite : item === 'Place Firefighter' ? !manual || Boolean(mission) : item === 'Place Depot' ? !manualDepots || Boolean(mission) : false}
            onClick={() => { setTool(item); setCell(null); }}>{item}</button>)}
          <button className={BUTTON} aria-pressed={risk} onClick={() => setRisk(value => !value)}>Predicted Spread</button>
          {needsConfirm && <button className={BUTTON} disabled={!cell || busy || (tool === 'Ignite Fire' && !canIgnite)} onClick={confirm}>
            {confirmLabel}{cell ? ` [${cell.join(', ')}]` : ''}
          </button>}
        </div>
        {error && <p role="alert" className="text-sm text-fireline-critical">{error}</p>}
        <p className="text-sm font-medium text-fireline-text" role="status">{status}</p>
        {running && paused && <p className="text-xs text-fireline-muted">Resume Mission to send crews, or Step Mission to advance once.</p>}
        {running && !paused && !activeResponse && holding && base?.resource_status !== 'exhausted' &&
          <p className="text-xs text-fireline-muted">Crews on standby · {holding.last_action?.reason}</p>}
      </div>
      {active && <SimulationMap simulation={map ?? null} overlays={{ fireIntensity: true, riskHeatmap: risk, agentMarkers: true, agentRoutes: true, gridLines: true }}
        selectedCell={cell} onSelectCell={position => { if (tool !== 'Pan / Rotate') setCell(position); }}
        zoom={zoom} onZoomChange={setZoom} pan={pan} onPanChange={setPan} />}
      {mission && base && <div className="space-y-3">
        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-fireline-border bg-fireline-panel p-4 text-sm sm:grid-cols-4">
          {[
            ['Firefighters', base.agents.length], ['Available', base.agents.filter(agent => agent.status !== 'unavailable' && !agent.cooldown).length],
            ['Responding', running ? base.agents.filter(agent => (agent.status === 'moving' && !returning(agent)) || agent.status === 'suppressing').length : 0],
            ['Refilling', running ? base.agents.filter(agent => agent.status === 'refilling').length : 0],
            ['Returning to depot', running ? base.agents.filter(returning).length : 0],
            ['Active fronts', base.fire_front_count ?? 0], ['Active area', `${base.metrics.active_fire_area_ha} ha`],
            ['Fire-affected area', `${base.metrics.total_burned_area_ha} ha`], ['Burned out', `${base.metrics.burned_cells} ha`],
            ['Onboard suppressant', `${base.metrics.remaining_resources} units`], ['Depot stock', `${stock} units`],
            ['Used suppressant', `${base.metrics.resource_consumption} units`], ['Agent travel', `${base.metrics.agent_travel_distance_m} m`],
            ['Elapsed simulation', `${base.elapsed_minutes} min`], ['Temporary protection timers', mission.pending],
          ].map(([label, value]) => <div key={label}><dt className="text-xs text-fireline-muted">{label}</dt><dd className="font-mono text-fireline-text">{value}</dd></div>)}
        </dl>
        <ul aria-label="Mission events" className="space-y-1 rounded-xl border border-fireline-border bg-fireline-panel p-4 text-xs text-fireline-muted">
          {events.map((event, index) => <li key={`${event}-${index}`}>{event}</li>)}
        </ul>
        <AgentMonitor agents={base.agents} onFocusAgent={setCell} />
      </div>}
    </section>
  );
}
