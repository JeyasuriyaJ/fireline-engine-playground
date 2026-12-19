import React, { useEffect, useMemo, useRef, useState } from 'react';
import benchmark from '../../../models/synthetic_model_report.json';
import {
  AlertCircle,
  Bot,
  Code2,
  Cpu,
  Radar,
  RefreshCw,
  Server,
  ShieldAlert,
} from 'lucide-react';
import type {
  ActiveNavSection,
  CellCoord,
  MapOverlayToggles,
  RiskMapData,
} from '../types/simulation';
import { buildStrategyComparisonMetrics } from '../utils/comparison';
import { useSimulation } from '../hooks/useSimulation';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { MetricsOverview } from '../components/metrics/MetricsOverview';
import { PerformanceCharts } from '../components/metrics/PerformanceCharts';
import { SimulationMap } from '../components/simulation/SimulationMap';
import { MapControls } from '../components/simulation/MapControls';
import { MapLegend } from '../components/simulation/MapLegend';
import { CellInspector } from '../components/simulation/CellInspector';
import { WindIndicator } from '../components/simulation/WindIndicator';
import { SimulationControls } from '../components/controls/SimulationControls';
import { EnvironmentSettings } from '../components/controls/EnvironmentSettings';
import { AgentMonitor } from '../components/agents/AgentMonitor';
import { StrategyComparison } from '../components/comparison/StrategyComparison';
import { DataAIPanel } from '../components/ai/DataAIPanel';

const SECTION_HEADERS: Record<ActiveNavSection, { title: string; subtitle: string }> = {
  overview: {
    title: 'Simulation overview',
    subtitle: 'Synthetic fire scenarios · 10 minutes per step',
  },
  map: {
    title: 'Fire map',
    subtitle: 'Inspect terrain, active fire and ignition probability',
  },
  agents: {
    title: 'Field units',
    subtitle: 'Positions, resources and cooldowns',
  },
  charts: {
    title: 'Run history',
    subtitle: 'Fire spread and resources over time',
  },
  comparison: {
    title: 'Strategy comparison',
    subtitle: 'Compare both strategies with the same scenario and seed',
  },
  integration: {
    title: 'Data & AI',
    subtitle: 'Dataset provenance, preprocessing audit, predictive model validation and API boundaries',
  },
};

export const Dashboard: React.FC = () => {
  const sim = useSimulation();
  const [riskSource, setRiskSource] = useState<'active' | 'heuristic' | 'synthetic'>('active');
  const [riskResult, setRiskResult] = useState<{ key: string; map?: RiskMapData; error?: string }>();
  const snapshot = sim.simulation;
  const snapshotKey = snapshot ? `${snapshot.id}/${snapshot.step}` : '';
  const weatherKey = snapshot ? [
    snapshot.environment.temperature_c, snapshot.environment.humidity_pct,
    snapshot.environment.wind_speed_mps, snapshot.environment.wind_direction_deg,
  ].join('/') : '';
  const riskKey = `${snapshotKey}/${weatherKey}/${riskSource}`;
  const needsComparison = riskSource === 'synthetic' || (riskSource === 'heuristic' && snapshot?.risk_map?.model_name === 'trained');
  const active = Boolean(snapshot && snapshot.status !== 'completed');
  useEffect(() => {
    if (!active || !needsComparison || !snapshotKey) return;
    const controller = new AbortController();
    const [id, step] = snapshotKey.split('/');
    void (async () => {
      try {
        const response = await fetch(`/api/simulations/${id}/risk-comparison?expected_step=${step}`, { signal: controller.signal });
        if (!response.ok) throw new Error(`Risk comparison unavailable (HTTP ${response.status})`);
        const maps = await response.json();
        if (!controller.signal.aborted) setRiskResult({ key: riskKey, map: maps[riskSource] });
      } catch (error) {
        if (!controller.signal.aborted) setRiskResult({ key: riskKey, error: String(error) });
      }
    })();
    return () => controller.abort();
  }, [active, needsComparison, riskSource, snapshotKey, riskKey]);
  const matchingRisk = riskResult?.key === riskKey ? riskResult : undefined;
  const mapSnapshot = snapshot && needsComparison
    ? { ...snapshot, risk_map: active && matchingRisk?.map ? matchingRisk.map : null }
    : snapshot;
  const scores = benchmark.evaluation.test;
  const [activeSection, setActiveSection] = useState<ActiveNavSection>('overview');
  const viewport = useRef<HTMLDivElement>(null);
  const [forestMode, setForestMode] = useState(true);
  const [fullscreenError, setFullscreenError] = useState('');
  const [events, setEvents] = useState<{run: string; step: number; lines: string[]}[]>([]);
  useEffect(() => {
    if (!snapshot?.step) return;
    const lines = snapshot.agents.flatMap(agent => {
      const action = agent.last_action;
      if (!action || action.action_type === 'wait') return [];
      return [`F${agent.agent_id} · ${action.action_type} [${action.target.join(', ')}] · ${action.reason}`];
    });
    if (!lines.length) return;
    setEvents(history => [...history.filter(event => event.run === snapshot.id && event.step !== snapshot.step),
      {run:snapshot.id, step:snapshot.step, lines}].slice(-8));
  }, [snapshot]);

  async function toggleFullscreen() {
    try {
      setFullscreenError('');
      if (document.fullscreenElement) await document.exitFullscreen();
      else await viewport.current?.requestFullscreen();
    } catch {
      setFullscreenError('Fullscreen is unavailable in this window.');
    }
  }
  const [focusedAgent, setFocusedAgent] = useState<number>();
  const [selectedCell, setSelectedCell] = useState<CellCoord | null>([34, 24]);
  const [ignitionSelectMode, setIgnitionSelectMode] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [overlays, setOverlays] = useState<MapOverlayToggles>({
    fireIntensity: true,
    riskHeatmap: false,
    agentMarkers: true,
    agentRoutes: true,
    gridLines: false,
  });

  const comparisonRows = useMemo(
    () =>
      buildStrategyComparisonMetrics(
        sim.comparison?.baseline.metrics,
        sim.comparison?.optimised.metrics
      ),
    [sim.comparison]
  );

  const handleToggleOverlay = (key: keyof MapOverlayToggles) => {
    setOverlays((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleZoomIn = () => setZoom((z) => Math.min(6, Number((z * 1.25).toFixed(2))));
  const handleZoomOut = () => setZoom((z) => Math.max(0.85, Number((z * 0.8).toFixed(2))));
  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleFocusAgent = (coord: CellCoord, id: number) => {
    setFocusedAgent(id);
    setSelectedCell(coord);
    if (activeSection === 'agents') {
      setActiveSection('map');
    }
  };

  const header = SECTION_HEADERS[activeSection];
  const isMock = sim.mode === 'mock';

  const errorBanner = sim.error && (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-fireline-critical/50 bg-fireline-critical/10 px-4 py-3 text-xs text-fireline-critical">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <div className="font-semibold">
            {sim.mode === 'backend' ? 'Backend API Error' : 'Simulation Error'}
          </div>
          <p className="mt-0.5 text-fireline-text/90">{sim.error}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {sim.mode === 'backend' && (
          <button
            type="button"
            onClick={() => sim.changeMode('mock')}
            className="rounded-md border border-fireline-warning/40 bg-fireline-warning/15 px-2.5 py-1 text-[11px] font-medium text-fireline-warning hover:bg-fireline-warning/25"
          >
            Switch to Mock Mode
          </button>
        )}
        <button
          type="button"
          onClick={() => void sim.initializeSimulation()}
          className="inline-flex items-center gap-1 rounded-md border border-fireline-critical/40 bg-fireline-bg px-2.5 py-1 text-[11px] font-medium text-fireline-text hover:bg-fireline-panel"
        >
          <RefreshCw className="h-3 w-3" />
          Retry
        </button>
      </div>
    </div>
  );

  const renderMapWorkspace = (mapHeightClass: string) => (
    <div ref={viewport} className="grid grid-cols-1 gap-4 bg-fireline-bg xl:grid-cols-12 fullscreen:overflow-auto fullscreen:p-4">
      {/* Main Interactive Canvas Column */}
      <div className="space-y-2.5 xl:col-span-9">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {(['Forest', 'Technical grid', 'Risk heatmap'] as const).map(mode => {
            const activeView = overlays.riskHeatmap ? 'Risk heatmap' : forestMode ? 'Forest' : 'Technical grid';
            return <button key={mode} type="button" aria-pressed={mode === activeView}
              className="rounded border border-fireline-border px-3 py-2 aria-pressed:border-fireline-risk"
              onClick={() => {
                setForestMode(mode === 'Forest');
                setOverlays(value => ({...value, riskHeatmap: mode === 'Risk heatmap', gridLines: mode === 'Technical grid'}));
              }}>{mode}</button>;
          })}
          <button type="button" className="ml-auto rounded border border-fireline-border px-3 py-2"
            onClick={() => void toggleFullscreen()}>Toggle fullscreen</button>
          {fullscreenError && <p role="status">{fullscreenError}</p>}
        </div>
        <fieldset className="rounded-lg border border-fireline-border px-3 py-2 text-xs">
          <legend className="px-1">Risk heatmap source</legend>
          <label className="mb-2 block"><input type="checkbox" checked={overlays.agentRoutes} onChange={() => handleToggleOverlay("agentRoutes")} /> Firefighter routes</label>
          {focusedAgent !== undefined && <button type="button" className="underline" onClick={() => setFocusedAgent(undefined)}>Show all routes</button>}
          <div className="flex flex-wrap gap-4">
            <label><input type="radio" name="risk-source" checked={riskSource === 'active'}
              onChange={() => { setRiskResult(undefined); setRiskSource('active'); setOverlays(o => ({ ...o, riskHeatmap: true })); }} /> Active predictor</label>
            <label><input type="radio" name="risk-source" checked={riskSource === 'heuristic'}
              onChange={() => { setRiskResult(undefined); setRiskSource('heuristic'); setOverlays(o => ({ ...o, riskHeatmap: true })); }} /> Engine heuristic</label>
            <label><input type="radio" name="risk-source" checked={riskSource === 'synthetic'}
              onChange={() => { setRiskResult(undefined); setRiskSource('synthetic'); setOverlays(o => ({ ...o, riskHeatmap: true })); }} /> Random Forest trained on synthetic data</label>
          </div>
          <p className="mt-2 text-fireline-muted">Held-out synthetic runs · average precision {scores.engine_heuristic.average_precision.toFixed(3)} heuristic / {scores.forest.average_precision.toFixed(3)} forest. Display selection only. Real-world accuracy is unverified.</p>
          {active && needsComparison && !mapSnapshot?.risk_map && <p role="status">{matchingRisk?.error ?? 'Loading risk map…'}</p>}
        </fieldset>
        <MapControls
          overlays={overlays}
          onToggleOverlay={handleToggleOverlay}
          zoom={zoom}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onResetView={handleResetView}
          ignitionSelectMode={ignitionSelectMode}
          onToggleIgnitionSelect={() => setIgnitionSelectMode((v) => !v)}
          hasRiskMap={Boolean(mapSnapshot?.risk_map)}
        />
        <SimulationMap
          simulation={mapSnapshot}
          focusedAgent={focusedAgent}
          forestMode={forestMode && !overlays.riskHeatmap}
          onSelectAgent={(position, id) => { setSelectedCell(position); setFocusedAgent(id); }}
          overlays={overlays}
          selectedCell={selectedCell}
          onSelectCell={setSelectedCell}
          ignitionPoints={sim.ignitionPoints}
          ignitionSelectMode={ignitionSelectMode}
          onAddOrToggleIgnition={sim.toggleIgnitionPoint}
          zoom={zoom}
          onZoomChange={setZoom}
          pan={pan}
          onPanChange={setPan}
          title={sim.simulation?.scenario_name ?? 'Awaiting Snapshot'}
          badge={isMock ? 'MOCK FIXTURE' : 'LIVE API'}
          heightClass={mapHeightClass}
        />
        <MapLegend
          showFireIntensity={overlays.fireIntensity}
          showRiskHeatmap={overlays.riskHeatmap}
          showAgents={overlays.agentMarkers}
        />
      </div>

      {/* Right Tactical Inspector & Wind */}
      <div className="space-y-4 xl:col-span-3">
        <div className="space-y-2 rounded-lg border border-fireline-border bg-fireline-panel p-3 text-xs">
          <h2 className="font-semibold">Operations</h2>
          <p>{snapshot?.agents.filter(agent => agent.status !== 'unavailable').length ?? 0} available or deployed · {snapshot?.metrics.contained_cells ?? 0} ha protected</p>
          <p>Planner risk · {snapshot?.risk_map?.model_name === 'trained' ? 'Random Forest trained on synthetic data' : 'Engine heuristic'}</p>
          {snapshot?.refill_depots?.map(depot => <p key={depot.position.join(',')}>Refill [{depot.position.join(', ')}] · {depot.remaining_stock} units</p>)}
          <details open><summary className="cursor-pointer font-medium">Recent actions</summary>
            <ol className="mt-2 space-y-2">
              {events.filter(event => event.run === snapshot?.id).slice().reverse().map(event =>
                <li key={event.step}><strong>{event.step * 10} min</strong>{event.lines.map(line => <p key={line}>{line}</p>)}</li>)}
            </ol>
          </details>
        </div>
        {focusedAgent !== undefined && <AgentMonitor
          agents={snapshot?.agents.filter(agent => agent.agent_id === focusedAgent) ?? []}
          isMock={isMock}
        />}
        <details className="rounded-lg border border-fireline-border p-2"><summary className="cursor-pointer text-xs">Cell details</summary>
          <CellInspector simulation={mapSnapshot} selectedCell={selectedCell} />
        </details>
        <WindIndicator
          windDirectionDeg={sim.simulation?.environment.wind_direction_deg ?? sim.envConfig.wind_direction_deg}
          windSpeedMps={sim.simulation?.environment.wind_speed_mps ?? sim.envConfig.wind_speed_mps}
        />
        {sim.simulation?.risk_map?.vulnerable_regions &&
          sim.simulation.risk_map.vulnerable_regions.length > 0 && (
            <div className="rounded-xl border border-fireline-border bg-fireline-panel p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-fireline-text">
                  <Radar className="h-3.5 w-3.5 text-fireline-risk" />
                  Vulnerable Regions (Member 2 Slot)
                </span>
                {isMock && (
                  <span className="rounded bg-fireline-warning/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-fireline-warning">
                    Fixture
                  </span>
                )}
              </div>
              <div className="space-y-2">
                {sim.simulation.risk_map.vulnerable_regions.map((zone) => (
                  <button
                    key={zone.id}
                    type="button"
                    onClick={() => setSelectedCell(zone.center)}
                    className="flex w-full items-center justify-between rounded-lg border border-fireline-border bg-fireline-bg/75 px-3 py-2 text-left transition hover:border-fireline-risk/50"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-fireline-text">
                        {zone.label}
                      </div>
                      <div className="font-mono text-[10px] text-fireline-muted tabular-nums">
                        Center [{zone.center[0]}, {zone.center[1]}] · r={zone.radius_cells} cells
                      </div>
                    </div>
                    <span className="rounded bg-fireline-risk/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-fireline-risk tabular-nums">
                      {zone.peak_risk.toFixed(2)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
      </div>
    </div>
  );

  const renderControlsRow = () => (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      <div className="xl:col-span-7">
        <SimulationControls
          scenarios={sim.scenarios}
          selectedScenarioId={sim.selectedScenarioId}
          onSelectScenario={sim.handleSelectScenario}
          strategy={sim.strategy}
          onSelectStrategy={sim.handleChangeStrategy}
          lifecycleStatus={sim.lifecycleStatus}
          isPlaying={sim.isPlaying}
          isBusy={sim.isBusy}
          playbackSpeedMs={sim.playbackSpeedMs}
          onChangeSpeed={sim.setPlaybackSpeedMs}
          onStart={sim.start}
          onPause={sim.pause}
          onStepOnce={() => void sim.stepOnce()}
          onReset={() => void sim.reset()}
          onInitializeNew={() => void sim.initializeSimulation()}
          hasUnsavedConfig={sim.hasUnsavedConfig}
        />
      </div>
      <details className="rounded-lg border border-fireline-border bg-fireline-panel p-4 xl:col-span-5">
        <summary className="cursor-pointer text-sm font-medium">Weather and ignition setup</summary>
        <div className="my-3 flex flex-wrap gap-4 text-xs">
          <label>Firefighters <input type="number" min={1} max={8} disabled={sim.isPlaying}
            className="ml-2 w-16 rounded border bg-fireline-bg p-1"
            value={sim.envConfig.unit_count ?? 3}
            onChange={event => sim.handleChangeEnvConfig({...sim.envConfig, unit_count: Math.max(1, Math.min(8, Number(event.target.value)))})} /></label>
          <label>Fuel moisture (optional) <input type="number" min={0} max={100}
            className="ml-2 w-16 rounded border bg-fireline-bg p-1"
            disabled={sim.isPlaying}
            placeholder="Preset"
            value={sim.envConfig.moisture_override === undefined ? '' : Math.round(sim.envConfig.moisture_override * 100)}
            onChange={event => sim.handleChangeEnvConfig({...sim.envConfig,
              moisture_override: event.target.value === '' ? undefined : Math.max(0, Math.min(100, Number(event.target.value))) / 100})} /> %</label>
          <label>Initial water per firefighter <input type="number" min={1} max={20} disabled={sim.isPlaying}
            className="ml-2 w-16 rounded border bg-fireline-bg p-1"
            value={sim.envConfig.unit_capacity ?? 4}
            onChange={event => sim.handleChangeEnvConfig({...sim.envConfig, unit_capacity: Math.max(1, Math.min(20, Number(event.target.value)))})} /></label>
        </div>
        <EnvironmentSettings
          config={sim.envConfig}
          onChangeConfig={sim.handleChangeEnvConfig}
          ignitionPoints={sim.ignitionPoints}
          onRemoveIgnition={sim.removeIgnitionPoint}
          ignitionSelectMode={ignitionSelectMode}
          onToggleIgnitionSelect={() => setIgnitionSelectMode((v) => !v)}
          seed={sim.seed}
          onChangeSeed={sim.handleChangeSeed}
          disabled={sim.isPlaying}
          hasUnsavedConfig={sim.hasUnsavedConfig}
        />
        <button type="button" className="mt-3 rounded border border-fireline-border px-3 py-2 text-xs disabled:opacity-40"
          disabled={!sim.simulation || sim.isPlaying || sim.isBusy || sim.lifecycleStatus === 'completed'}
          onClick={() => void sim.applyWeather()}>Apply weather to current run</button>
      </details>
    </div>
  );

  const renderIntegrationPanel = () => (
    <section className="space-y-4">
      <DataAIPanel />
      <div className="rounded-xl border border-fireline-border bg-fireline-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-fireline-border pb-3">
          <div>
            <h2 className="text-base font-semibold text-fireline-text">
              Member 4 Integration Architecture
            </h2>
            <p className="text-xs text-fireline-muted">
              The frontend enforces strict separation: zero fire-propagation physics, zero predictive ML, and zero agent pathfinding or optimisation logic live inside `frontend/`.
            </p>
          </div>
          <span className="rounded-md border border-fireline-forest bg-fireline-bg px-2.5 py-1 font-mono text-[11px] text-fireline-risk">
            VITE_API_BASE_URL={sim.connection.baseUrl}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="rounded-lg border border-fireline-border bg-fireline-bg/80 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-fireline-fire">
              <Server className="h-4 w-4" />
              Member 1 — Simulation Engine
            </div>
            <p className="mt-1.5 text-xs text-fireline-muted">
              Single source of truth for fire spread, state arrays, environmental matrices, step lifecycle, and backend metrics.
            </p>
            <ul className="mt-3 space-y-1 font-mono text-[11px] text-fireline-text/90">
              <li>POST /api/simulations</li>
              <li>GET /api/simulations/{'{id}'}</li>
              <li>POST /api/simulations/{'{id}'}/step</li>
              <li>POST /api/simulations/{'{id}'}/reset</li>
              <li>GET /api/simulations/{'{id}'}/metrics</li>
              <li>POST /api/compare</li>
            </ul>
          </div>

          <div className="rounded-lg border border-fireline-border bg-fireline-bg/80 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-fireline-risk">
              <Cpu className="h-4 w-4" />
              Member 2 — Predictive AI & Risk
            </div>
            <p className="mt-1.5 text-xs text-fireline-muted">
              Frontend consumes risk maps and metadata through `RiskMapData` inside `src/types/simulation.ts` and renders them as a toggleable heatmap overlay.
            </p>
            <ul className="mt-3 space-y-1 font-mono text-[11px] text-fireline-text/90">
              <li>risk_map.scores: 64×64 [0..1]</li>
              <li>risk_map.definition</li>
              <li>risk_map.ignition_probability_mean</li>
              <li>risk_map.vulnerable_regions[]</li>
            </ul>
          </div>

          <div className="rounded-lg border border-fireline-border bg-fireline-bg/80 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-fireline-contain">
              <Bot className="h-4 w-4" />
              Member 3 — Autonomous Agents
            </div>
            <p className="mt-1.5 text-xs text-fireline-muted">
              Frontend renders agent markers, vectors, assignments, resource tanks, and natural-language decision explanations only.
            </p>
            <ul className="mt-3 space-y-1 font-mono text-[11px] text-fireline-text/90">
              <li>agent_id, position [r, c]</li>
              <li>status, assignment, target</li>
              <li>remaining_resources / max_resources</li>
              <li>last_action: move|suppress|refill|wait</li>
              <li>last_action.reason</li>
            </ul>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-fireline-border bg-fireline-panel p-5">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-fireline-text">
          <Code2 className="h-4 w-4 text-fireline-success" />
          Connection Diagnostics
        </div>
        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div className="rounded-lg border border-fireline-border bg-fireline-bg p-3">
            <div className="text-[11px] text-fireline-muted">Active Mode</div>
            <div className="mt-1 font-mono font-semibold text-fireline-text">
              {sim.mode.toUpperCase()}
            </div>
          </div>
          <div className="rounded-lg border border-fireline-border bg-fireline-bg p-3">
            <div className="text-[11px] text-fireline-muted">Connection State</div>
            <div className="mt-1 font-mono font-semibold text-fireline-text">
              {sim.connection.state.toUpperCase()}
            </div>
          </div>
          <div className="rounded-lg border border-fireline-border bg-fireline-bg p-3">
            <div className="text-[11px] text-fireline-muted">Last Checked</div>
            <div className="mt-1 font-mono font-semibold text-fireline-text">
              {sim.connection.lastCheckedAt
                ? new Date(sim.connection.lastCheckedAt).toLocaleTimeString()
                : 'Not checked'}
            </div>
          </div>
        </div>
        <p className="mt-3 flex items-center gap-2 text-xs text-fireline-muted">
          <ShieldAlert className="h-4 w-4 shrink-0 text-fireline-warning" />
          {sim.connection.message}
        </p>
      </div>
    </section>
  );

  return (
    <DashboardLayout
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      title={header.title}
      subtitle={header.subtitle}
      lifecycleStatus={sim.lifecycleStatus}
      elapsedMinutes={sim.simulation?.elapsed_minutes ?? null}
      step={sim.simulation?.step ?? null}
      maxSteps={sim.simulation?.max_steps}
      activeFireCells={sim.simulation?.metrics.active_fire_cells ?? null}
      agentCount={sim.simulation?.agents.length ?? 0}
      connection={sim.connection}
      mode={sim.mode}
      onChangeMode={sim.changeMode}
      onRetryConnection={() => void sim.checkConnection()}
      runControls={<div aria-label="Run controls" className="flex flex-wrap items-center gap-2 border-b border-fireline-border bg-fireline-secondary px-4 py-2 text-xs">
        <span className="mr-2 text-fireline-muted">{snapshot?.strategy === 'optimised' ? 'Optimised' : 'Baseline'} strategy</span>
        <button type="button" className="rounded border px-2 py-1" disabled={sim.isBusy || sim.lifecycleStatus === 'completed'}
          onClick={sim.isPlaying ? sim.pause : sim.start}>{sim.isPlaying ? 'Pause' : 'Play'}</button>
        <button type="button" className="rounded border px-2 py-1" disabled={!snapshot || sim.isPlaying || sim.isBusy || sim.lifecycleStatus === 'completed'}
          onClick={() => void sim.stepOnce()}>Step</button>
        <button type="button" className="rounded border px-2 py-1" disabled={!snapshot || sim.isBusy}
          onClick={() => void sim.reset()}>Reset</button>
        <label>Speed <select value={sim.playbackSpeedMs} className="rounded border bg-fireline-bg px-2 py-1"
          onChange={event => sim.setPlaybackSpeedMs(Number(event.target.value))}>
          <option value={1700}>0.5×</option><option value={850}>1×</option>
          <option value={425}>2×</option><option value={212}>4×</option>
        </select></label>
        {['overview', 'map'].includes(activeSection) && <button type="button" className="ml-auto rounded border px-2 py-1"
          onClick={() => void toggleFullscreen()}>Fullscreen map</button>}
      </div>}
    >
      {errorBanner}

      {activeSection === 'overview' && (
        <>
          <MetricsOverview
            metrics={sim.simulation?.metrics ?? null}
            loading={sim.isBusy && !sim.simulation}
            isMock={isMock}
          />
          {renderControlsRow()}
          {renderMapWorkspace('h-[470px] sm:h-[520px] xl:h-[540px]')}
          <AgentMonitor
            agents={sim.simulation?.agents ?? []}
            onFocusAgent={handleFocusAgent}
            isMock={isMock}
          />
          <PerformanceCharts
            history={sim.simulation?.history ?? []}
            comparisonRows={comparisonRows}
            isMock={isMock}
          />
        </>
      )}

      {activeSection === 'map' && (
        <>
          {renderControlsRow()}
          {renderMapWorkspace('h-[560px] sm:h-[640px] xl:h-[700px]')}
        </>
      )}

      {activeSection === 'agents' && (
        <>
          <MetricsOverview
            metrics={sim.simulation?.metrics ?? null}
            loading={sim.isBusy && !sim.simulation}
            isMock={isMock}
          />
          <AgentMonitor
            agents={sim.simulation?.agents ?? []}
            onFocusAgent={handleFocusAgent}
            isMock={isMock}
          />
        </>
      )}

      {activeSection === 'charts' && (
        <>
          <MetricsOverview
            metrics={sim.simulation?.metrics ?? null}
            loading={sim.isBusy && !sim.simulation}
            isMock={isMock}
          />
          <PerformanceCharts
            history={sim.simulation?.history ?? []}
            comparisonRows={comparisonRows}
            isMock={isMock}
          />
        </>
      )}

      {activeSection === 'comparison' && (
        <StrategyComparison
          comparison={sim.comparison}
          loading={sim.isComparing}
          error={sim.comparisonError}
          onRunComparison={() => void sim.runComparison()}
          overlays={overlays}
          isMock={isMock}
        />
      )}

      {activeSection === 'integration' && renderIntegrationPanel()}
    </DashboardLayout>
  );
};
