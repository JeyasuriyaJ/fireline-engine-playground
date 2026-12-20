import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Flame,
  Gauge,
  GitCompareArrows,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  UserX,
  Wind,
} from 'lucide-react';
import type {
  CellCoord,
  EnvironmentConfig,
  MapOverlayToggles,
  SimulationState,
} from '../../types/simulation';
import { formatCompassDirection, formatDurationMinutes } from '../../utils/comparison';
import { SimulationMap } from '../simulation/SimulationMap';
import { WindIndicator } from '../simulation/WindIndicator';
import { apiPath } from '../../services/api';

interface FireFrontInfo {
  front_id: number;
  active_area_ha: number;
  predicted_spread_risk: number;
  available_fuel: number;
  estimated_travel_cost_m: number;
  allocated_agent_ids: number[];
  nearby_vulnerable_assets: string[];
  simulated_hazard_score: number;
}

interface ReplanningLatencyInfo {
  risk_ms: number;
  fronts_ms: number;
  allocation_ms: number;
  routing_ms: number;
  total_ms: number;
}

interface PostDisruptionMetrics {
  additional_burned_ha: number;
  total_burned_ha: number;
  post_disruption_containment_time_min: number | null;
  containment_success: boolean;
  status: string;
  post_disruption_resource_consumed: number;
  additional_travel_distance_m: number;
  active_fronts_final: number;
  contained_fronts_final: number;
  vulnerable_assets_affected: number;
  assets_total: number;
  simulated_firefighter_hazard_post: number;
}

interface ForkResult {
  scenario_id: string;
  seed: number;
  disruption_step: number;
  horizon_steps: number;
  pre_disruption_burned_ha: number;
  disruption: {
    applied_at_step: number;
    elapsed_minutes: number;
    before_weather: { wind_direction_deg: number; wind_speed_mps: number };
    after_weather: { wind_direction_deg: number; wind_speed_mps: number };
    failed_agent_id: number | null;
    secondary_ignition: CellCoord | null;
    events: string[];
    latency: ReplanningLatencyInfo;
    fronts_after: FireFrontInfo[];
    reassignments: Array<{
      agent_id: number;
      previous_target: CellCoord | null;
      new_target: CellCoord | null;
      action_type: string;
      reason: string;
    }>;
  };
  original_metrics: PostDisruptionMetrics;
  adaptive_metrics: PostDisruptionMetrics;
  additional_burned_improvement_pct: number | null;
  resource_improvement_pct: number | null;
  travel_improvement_pct: number | null;
  hazard_improvement_pct: number | null;
  original_timeline: Array<Record<string, unknown>>;
  adaptive_timeline: Array<Record<string, unknown>>;
}

interface EmergencyPanelProps {
  simulation: SimulationState | null;
  envConfig: EnvironmentConfig;
  seed: number;
  isBusy: boolean;
  isCompleted: boolean;
  overlays: MapOverlayToggles;
  ignitionPoints: CellCoord[];
  selectedCell: CellCoord | null;
  onSelectCell: (coord: CellCoord) => void;
  onRefreshSimulation: (id: string) => Promise<void>;
  onLoadWindShiftScenario: () => Promise<void>;
}

function toViewState(
  raw: Record<string, unknown> | undefined,
  base: SimulationState | null,
  strategy: 'baseline' | 'optimised',
): SimulationState | null {
  if (!raw || !base) return null;
  const m = raw.metrics as Record<string, number | string | null>;
  const agentsRaw = (raw.agents as Array<Record<string, unknown>>) ?? [];
  return {
    ...base,
    id: `${base.id}-${strategy}`,
    strategy,
    step: Number(raw.step ?? 0),
    elapsed_minutes: Number(raw.elapsed_minutes ?? 0),
    cell_states: raw.cell_states as SimulationState['cell_states'],
    fire_intensity: raw.fire_intensity as number[][],
    remaining_fuel: raw.remaining_fuel as number[][],
    environment: raw.environment as SimulationState['environment'],
    refill_depots: (raw.refill_depots as SimulationState['refill_depots']) ?? [],
    metrics: {
      total_burned_area_ha: Number(m.total_unique_burned_ha ?? 0),
      active_fire_area_ha: Number(m.active_fire_ha ?? 0),
      active_fire_cells: Number(m.active_fire_ha ?? 0),
      burned_cells: null,
      contained_cells: null,
      elapsed_minutes: Number(raw.elapsed_minutes ?? 0),
      containment_status: m.status === 'contained' ? 'contained' : 'uncontained',
      containment_pct: null,
      resource_consumption: Number(m.resource_consumed ?? 0),
      remaining_resources: Number(m.remaining_resources ?? 0),
      agent_travel_distance_m: Number(m.agent_travel_distance_m ?? 0),
      containment_time_minutes: m.containment_time_minutes === null ? null : Number(m.containment_time_minutes),
    },
    agents: agentsRaw.map((a) => ({
      agent_id: Number(a.agent_id),
      label: `F${a.agent_id}`,
      position: a.position as CellCoord,
      status: a.available ? 'available' : 'unavailable',
      assignment: null,
      target: null,
      remaining_resources: Number(a.resource_remaining ?? 0),
      max_resources: Number(a.resource_capacity ?? 4),
      cooldown: Number(a.cooldown_steps_remaining ?? 0),
      route: [],
      travel_distance_m: 0,
    })),
  };
}

export const EmergencyPanel: React.FC<EmergencyPanelProps> = ({
  simulation,
  envConfig,
  seed,
  isBusy,
  isCompleted,
  overlays,
  ignitionPoints,
  selectedCell,
  onSelectCell,
  onRefreshSimulation,
  onLoadWindShiftScenario,
}) => {
  const [triggerStep, setTriggerStep] = useState(5);
  const [windDir, setWindDir] = useState(90);
  const [windSpeed, setWindSpeed] = useState(8.5);
  const [failedAgentId, setFailedAgentId] = useState(2);
  const [secRow, setSecRow] = useState(22);
  const [secCol, setSecCol] = useState(44);
  const [forkResult, setForkResult] = useState<ForkResult | null>(null);
  const [liveDisruption, setLiveDisruption] = useState<ForkResult['disruption'] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [runningFork, setRunningFork] = useState(false);
  const [triggeringLive, setTriggeringLive] = useState(false);
  const [forkIndex, setForkIndex] = useState(0);
  const [forkPlaying, setForkPlaying] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');

  const eventId = useMemo(
    () => `wind-shift-${triggerStep}-${windDir}-${windSpeed}-${failedAgentId}-${secRow}-${secCol}`,
    [triggerStep, windDir, windSpeed, failedAgentId, secRow, secCol],
  );

  React.useEffect(() => {
    if (!forkPlaying || !forkResult) return;
    const maxIdx = Math.max(0, forkResult.original_timeline.length - 1);
    const id = window.setInterval(() => {
      setForkIndex((prev) => {
        if (prev >= maxIdx) {
          setForkPlaying(false);
          return maxIdx;
        }
        return prev + 1;
      });
    }, 550);
    return () => window.clearInterval(id);
  }, [forkPlaying, forkResult]);

  const handleRunFork = async () => {
    setRunningFork(true);
    setError(null);
    setForkPlaying(false);
    try {
      const presetRes = await fetch(apiPath('/api/playground/presets/wind_shift_challenge'));
      if (!presetRes.ok) throw new Error('Unable to load Wind Shift scenario preset.');
      const preset = await presetRes.json();
      const body = {
        scenario: {
          scenario_id: 'wind_shift_challenge',
          processed_dataset: preset.processed_dataset,
          ignition_points: [[32, 32], [35, 35]],
          duration_steps: 20,
          agents: preset.agents,
          refill_depots: preset.refill_depots,
          vulnerability_layer: preset.vulnerability_layer,
          weather_changes: [],
        },
        seed,
        disruption_step: triggerStep,
        event: {
          event_id: eventId,
          trigger_step: triggerStep,
          wind_direction_deg: windDir,
          wind_speed_mps: windSpeed,
          temperature_c: 36,
          humidity_pct: 18,
          failed_agent_id: failedAgentId,
          secondary_ignition: [secRow, secCol],
          reason: '12th-hour Wind Shift atmospheric disturbance',
        },
      };
      const res = await fetch(apiPath('/api/wind-shift/compare'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.detail ?? 'Fork comparison failed.');
      setForkResult(payload as ForkResult);
      setLiveDisruption(payload.disruption);
      setForkIndex(Math.max(0, (payload.original_timeline?.length ?? 1) - 1));
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err));
    } finally {
      setRunningFork(false);
    }
  };

  const handleTriggerLive = async () => {
    if (!simulation || isBusy || isCompleted || triggeringLive) return;
    setTriggeringLive(true);
    setError(null);
    try {
      const res = await fetch(apiPath(`/api/simulations/${simulation.id}/disrupt`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expected_step: simulation.step,
          event: {
            event_id: `${eventId}-live-${simulation.id}`,
            trigger_step: simulation.step,
            wind_direction_deg: windDir,
            wind_speed_mps: windSpeed,
            temperature_c: 36,
            humidity_pct: 18,
            failed_agent_id: failedAgentId,
            secondary_ignition: [secRow, secCol],
          },
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.detail ?? 'Disruption failed.');
      const last = payload.disruptions?.[payload.disruptions.length - 1];
      if (last) setLiveDisruption(last);
      await onRefreshSimulation(simulation.id);
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err));
    } finally {
      setTriggeringLive(false);
    }
  };

  const origView = useMemo(
    () => toViewState(forkResult?.original_timeline[forkIndex], simulation, 'baseline'),
    [forkResult, forkIndex, simulation],
  );
  const adaptView = useMemo(
    () => toViewState(forkResult?.adaptive_timeline[forkIndex], simulation, 'optimised'),
    [forkResult, forkIndex, simulation],
  );

  const latency = forkResult?.disruption.latency ?? liveDisruption?.latency ?? null;

  return (
    <section className="space-y-4" aria-label="Emergency Replanning — The Wind Shift">
      {/* Header Controls */}
      <div className="rounded-xl border border-fireline-border bg-fireline-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-fireline-fire/40 bg-fireline-fire/15 text-fireline-fire">
              <Wind className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-fireline-text">
                Emergency Replanning — The Wind Shift
              </h2>
              <p className="text-xs text-fireline-muted">
                Simultaneous wind reversal, unit failure, and secondary ignition without restarting the simulation.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onLoadWindShiftScenario()}
              disabled={isBusy || runningFork}
              className="inline-flex items-center gap-1.5 rounded-lg border border-fireline-border bg-fireline-card px-3 py-2 text-xs font-medium text-fireline-text hover:border-fireline-risk/40 disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reset Scenario
            </button>
            <button
              type="button"
              onClick={() => void handleTriggerLive()}
              disabled={!simulation || isBusy || isCompleted || triggeringLive}
              className="inline-flex items-center gap-1.5 rounded-lg border border-fireline-warning/50 bg-fireline-warning/15 px-3 py-2 text-xs font-semibold text-fireline-warning hover:bg-fireline-warning/25 disabled:opacity-50"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              {triggeringLive ? 'Injecting…' : 'Trigger Wind Shift'}
            </button>
            <button
              type="button"
              onClick={() => void handleRunFork()}
              disabled={runningFork}
              className="inline-flex items-center gap-2 rounded-lg bg-fireline-fire px-4 py-2 text-xs font-semibold text-white transition hover:bg-fireline-critical disabled:opacity-50"
            >
              <GitCompareArrows className={`h-4 w-4 ${runningFork ? 'animate-spin' : ''}`} />
              {runningFork ? 'Running Fork…' : 'Compare Original vs Adaptive'}
            </button>
          </div>
        </div>

        {/* Configurable disruption parameters */}
        <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-fireline-border pt-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
          <label className="space-y-1">
            <span className="text-[10px] text-fireline-muted">Disruption Step</span>
            <input type="number" min={1} max={18} value={triggerStep} onChange={(e) => setTriggerStep(Math.max(1, Math.min(18, Number(e.target.value))))}
              className="w-full rounded-md border border-fireline-border bg-fireline-card px-2 py-1 font-mono text-fireline-text" />
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-fireline-muted">New Wind Dir (°)</span>
            <input type="number" min={0} max={359} value={windDir} onChange={(e) => setWindDir(((Number(e.target.value) % 360) + 360) % 360)}
              className="w-full rounded-md border border-fireline-border bg-fireline-card px-2 py-1 font-mono text-fireline-text" />
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-fireline-muted">New Wind (m/s)</span>
            <input type="number" min={0} max={30} step={0.5} value={windSpeed} onChange={(e) => setWindSpeed(Math.max(0, Number(e.target.value)))}
              className="w-full rounded-md border border-fireline-border bg-fireline-card px-2 py-1 font-mono text-fireline-text" />
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-fireline-muted">Failed Unit ID</span>
            <input type="number" min={1} max={4} value={failedAgentId} onChange={(e) => setFailedAgentId(Math.max(1, Math.min(4, Number(e.target.value))))}
              className="w-full rounded-md border border-fireline-border bg-fireline-card px-2 py-1 font-mono text-fireline-text" />
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-fireline-muted">2nd Ignition Row</span>
            <input type="number" min={0} max={63} value={secRow} onChange={(e) => setSecRow(Math.max(0, Math.min(63, Number(e.target.value))))}
              className="w-full rounded-md border border-fireline-border bg-fireline-card px-2 py-1 font-mono text-fireline-text" />
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-fireline-muted">2nd Ignition Col</span>
            <input type="number" min={0} max={63} value={secCol} onChange={(e) => setSecCol(Math.max(0, Math.min(63, Number(e.target.value))))}
              className="w-full rounded-md border border-fireline-border bg-fireline-card px-2 py-1 font-mono text-fireline-text" />
          </label>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-fireline-critical/40 bg-fireline-critical/10 px-4 py-2.5 text-xs text-fireline-critical">
          {error}
        </div>
      )}

      {/* Measured latency + before/after wind + status strip */}
      {liveDisruption && (
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
          <div className="rounded-xl border border-fireline-border bg-fireline-panel p-3">
            <div className="flex items-center gap-1.5 text-[10px] text-fireline-muted">
              <Wind className="h-3.5 w-3.5 text-fireline-warning" />
              Before → After Wind
            </div>
            <div className="mt-1 font-mono text-xs font-semibold text-fireline-text">
              {formatCompassDirection(liveDisruption.before_weather.wind_direction_deg)} {liveDisruption.before_weather.wind_speed_mps} →{' '}
              <span className="text-fireline-warning">
                {formatCompassDirection(liveDisruption.after_weather.wind_direction_deg)} {liveDisruption.after_weather.wind_speed_mps} m/s
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-fireline-critical/40 bg-fireline-critical/10 p-3">
            <div className="flex items-center gap-1.5 text-[10px] text-fireline-critical">
              <UserX className="h-3.5 w-3.5" />
              Permanent Unit Failure
            </div>
            <div className="mt-1 font-mono text-sm font-bold text-fireline-text">
              {liveDisruption.failed_agent_id ? `Unit F${liveDisruption.failed_agent_id} Offline` : 'None'}
            </div>
          </div>
          <div className="rounded-xl border border-fireline-fire/40 bg-fireline-fire/10 p-3">
            <div className="flex items-center gap-1.5 text-[10px] text-fireline-fire">
              <Flame className="h-3.5 w-3.5" />
              Secondary Ignition
            </div>
            <div className="mt-1 font-mono text-sm font-bold text-fireline-text">
              {liveDisruption.secondary_ignition ? `[${liveDisruption.secondary_ignition[0]}, ${liveDisruption.secondary_ignition[1]}]` : 'None'}
            </div>
          </div>
          <div className="rounded-xl border border-fireline-border bg-fireline-panel p-3">
            <div className="text-[10px] text-fireline-muted">Active Fire Fronts</div>
            <div className="mt-1 font-mono text-sm font-bold text-fireline-risk">
              {liveDisruption.fronts_after.length} independent fronts
            </div>
          </div>
          <div className="rounded-xl border border-fireline-border bg-fireline-panel p-3">
            <div className="flex items-center gap-1.5 text-[10px] text-fireline-muted">
              <Gauge className="h-3.5 w-3.5 text-fireline-success" />
              Replanning Latency
            </div>
            <div className="mt-1 font-mono text-sm font-bold text-fireline-text tabular-nums">
              {latency ? `${latency.total_ms.toFixed(2)} ms` : '—'}
            </div>
            {latency && (
              <div className="text-[9px] text-fireline-muted tabular-nums">
                Risk {latency.risk_ms.toFixed(1)} · Fronts {latency.fronts_ms.toFixed(1)} · Plan {(latency.allocation_ms + latency.routing_ms).toFixed(1)} ms
              </div>
            )}
          </div>
        </div>
      )}

      {/* Side-by-side Fork Comparison */}
      {forkResult ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-fireline-border bg-fireline-panel px-4 py-2.5 text-xs">
            <div className="flex items-center gap-3 text-fireline-muted">
              <span>Disruption at <strong className="text-fireline-text">Step {forkResult.disruption_step} ({formatDurationMinutes(forkResult.disruption.elapsed_minutes)})</strong></span>
              <span>Pre-disruption burned: <strong className="font-mono text-fireline-text">{forkResult.pre_disruption_burned_ha} ha</strong></span>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex rounded-md border border-fireline-border bg-fireline-bg p-0.5">
                <button type="button" onClick={() => setViewMode('3d')} className={`rounded px-2 py-0.5 ${viewMode === '3d' ? 'bg-fireline-card text-fireline-text' : 'text-fireline-muted'}`}>3D</button>
                <button type="button" onClick={() => setViewMode('2d')} className={`rounded px-2 py-0.5 ${viewMode === '2d' ? 'bg-fireline-card text-fireline-text' : 'text-fireline-muted'}`}>2D</button>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (forkIndex >= forkResult.original_timeline.length - 1) setForkIndex(0);
                  setForkPlaying((v) => !v);
                }}
                className="inline-flex items-center gap-1 rounded-md bg-fireline-fire px-2.5 py-1 font-semibold text-white"
              >
                {forkPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {forkPlaying ? 'Pause' : 'Replay'}
              </button>
              <input
                type="range"
                min={0}
                max={Math.max(0, forkResult.original_timeline.length - 1)}
                value={forkIndex}
                onChange={(e) => { setForkPlaying(false); setForkIndex(Number(e.target.value)); }}
                className="fireline-slider cyan w-32"
              />
              <span className="font-mono text-fireline-text tabular-nums">
                Step {origView?.step ?? forkResult.disruption_step}/{forkResult.horizon_steps}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <SimulationMap
              simulation={origView}
              overlays={{ ...overlays, riskHeatmap: false }}
              selectedCell={selectedCell}
              onSelectCell={onSelectCell}
              ignitionPoints={liveDisruption?.secondary_ignition ? [...ignitionPoints, liveDisruption.secondary_ignition] : ignitionPoints}
              zoom={zoom}
              onZoomChange={setZoom}
              pan={pan}
              onPanChange={setPan}
              title="Original Containment Strategy"
              badge="ORIGINAL"
              heightClass="h-[360px] sm:h-[400px]"
              renderMode={viewMode}
              compact3D
            />
            <SimulationMap
              simulation={adaptView}
              overlays={{ ...overlays, riskHeatmap: true }}
              selectedCell={selectedCell}
              onSelectCell={onSelectCell}
              ignitionPoints={liveDisruption?.secondary_ignition ? [...ignitionPoints, liveDisruption.secondary_ignition] : ignitionPoints}
              zoom={zoom}
              onZoomChange={setZoom}
              pan={pan}
              onPanChange={setPan}
              title="Dynamically Adapted Strategy"
              badge="ADAPTIVE"
              heightClass="h-[360px] sm:h-[400px]"
              renderMode={viewMode}
              compact3D
            />
          </div>

          {/* Post-disruption KPI scorecard (honest green/red) */}
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
            {[
              { label: 'Additional Burned', pct: forkResult.additional_burned_improvement_pct, a: `${forkResult.original_metrics.additional_burned_ha} ha`, b: `${forkResult.adaptive_metrics.additional_burned_ha} ha` },
              { label: 'Post-Disruption Water', pct: forkResult.resource_improvement_pct, a: `${forkResult.original_metrics.post_disruption_resource_consumed}`, b: `${forkResult.adaptive_metrics.post_disruption_resource_consumed}` },
              { label: 'Additional Travel', pct: forkResult.travel_improvement_pct, a: `${forkResult.original_metrics.additional_travel_distance_m} m`, b: `${forkResult.adaptive_metrics.additional_travel_distance_m} m` },
              { label: 'Simulated Crew Hazard', pct: forkResult.hazard_improvement_pct, a: forkResult.original_metrics.simulated_firefighter_hazard_post.toFixed(1), b: forkResult.adaptive_metrics.simulated_firefighter_hazard_post.toFixed(1) },
              { label: 'Containment', pct: null, a: forkResult.original_metrics.containment_success ? 'Contained' : 'Time limit', b: forkResult.adaptive_metrics.containment_success ? 'Contained' : 'Time limit' },
              { label: 'Vulnerable Assets Hit', pct: null, a: `${forkResult.original_metrics.vulnerable_assets_affected}/${forkResult.original_metrics.assets_total}`, b: `${forkResult.adaptive_metrics.vulnerable_assets_affected}/${forkResult.adaptive_metrics.assets_total}` },
            ].map((card) => {
              const tone =
                card.pct === null
                  ? 'border-fireline-border bg-fireline-card text-fireline-text'
                  : card.pct > 0
                    ? 'border-fireline-success/40 bg-fireline-success/10 text-fireline-success'
                    : card.pct < 0
                      ? 'border-fireline-critical/40 bg-fireline-critical/10 text-fireline-critical'
                      : 'border-fireline-border bg-fireline-card text-fireline-muted';
              return (
                <div key={card.label} className={`rounded-xl border p-3 ${tone}`}>
                  <div className="text-[10px] font-medium uppercase leading-tight tracking-wide opacity-85">{card.label}</div>
                  {card.pct !== null && (
                    <div className="mt-1 font-mono text-lg font-bold leading-tight tabular-nums">
                      {card.pct > 0 ? '+' : ''}{card.pct.toFixed(1)}%
                    </div>
                  )}
                  <div className="mt-0.5 whitespace-nowrap font-mono text-[11px] opacity-90 tabular-nums">
                    {card.a} → {card.b}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="xl:col-span-8">
            <SimulationMap
              simulation={simulation}
              overlays={{ ...overlays, riskHeatmap: true, agentRoutes: true }}
              selectedCell={selectedCell}
              onSelectCell={onSelectCell}
              ignitionPoints={ignitionPoints}
              zoom={zoom}
              onZoomChange={setZoom}
              pan={pan}
              onPanChange={setPan}
              title="Ready for Wind Shift Challenge"
              badge="STANDBY"
              heightClass="h-[440px] sm:h-[500px]"
            />
          </div>
          <div className="space-y-3 xl:col-span-4">
            <WindIndicator
              windDirectionDeg={simulation?.environment.wind_direction_deg ?? envConfig.wind_direction_deg}
              windSpeedMps={simulation?.environment.wind_speed_mps ?? envConfig.wind_speed_mps}
            />
            <div className="rounded-xl border border-dashed border-fireline-border bg-fireline-panel px-4 py-10 text-center text-xs text-fireline-muted">
              <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-fireline-warning opacity-80" />
              Click <strong>Compare Original vs Adaptive</strong> to run the fair Snapshot &amp; Fork evaluation from identical post-disruption state and RNG draws.
            </div>
          </div>
        </div>
      )}

      {/* Event Log & Reassignments */}
      {liveDisruption && (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          <div className="rounded-xl border border-fireline-border bg-fireline-panel p-4">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-fireline-text">
              <Activity className="h-3.5 w-3.5 text-fireline-fire" />
              Emergency Event Log (Step {liveDisruption.applied_at_step} · {formatDurationMinutes(liveDisruption.elapsed_minutes)})
            </div>
            <ul className="space-y-1.5 text-xs text-fireline-muted">
              {liveDisruption.events.map((ev) => (
                <li key={ev} className="rounded-md border border-fireline-border bg-fireline-card px-2.5 py-1.5 text-fireline-text/90">
                  {ev}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-fireline-border bg-fireline-panel p-4">
            <div className="mb-2 text-xs font-semibold text-fireline-text">
              Dynamic Crew Reassignments ({liveDisruption.reassignments.length})
            </div>
            <div className="space-y-1.5 text-xs">
              {liveDisruption.reassignments.length === 0 ? (
                <p className="text-fireline-muted">No crew reassignments required.</p>
              ) : (
                liveDisruption.reassignments.map((r) => (
                  <div key={r.agent_id} className="flex items-start justify-between gap-2 rounded-md border border-fireline-border bg-fireline-card px-2.5 py-1.5">
                    <span className={`shrink-0 font-mono font-semibold ${r.action_type === 'failed' ? 'text-fireline-critical' : 'text-fireline-risk'}`}>
                      F{r.agent_id} ({r.action_type})
                    </span>
                    <span className="text-right text-fireline-muted">{r.reason}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
