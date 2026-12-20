import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FastForward,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Square,
  StepForward,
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
import { SandboxPanel, type SandboxTelemetry } from '../components/simulation/SandboxPanel';
import { MapControls } from '../components/simulation/MapControls';
import { MapLegend } from '../components/simulation/MapLegend';
import { CellInspector } from '../components/simulation/CellInspector';
import { WindIndicator } from '../components/simulation/WindIndicator';
import { EnvironmentSettings } from '../components/controls/EnvironmentSettings';
import { AgentMonitor } from '../components/agents/AgentMonitor';
import { StrategyComparison } from '../components/comparison/StrategyComparison';
import { DataAIPanel } from '../components/ai/DataAIPanel';
import { EmergencyPanel } from '../components/emergency/EmergencyPanel';
import { apiPath } from '../services/api';

const SECTION_HEADERS: Record<ActiveNavSection, { title: string; subtitle: string }> = {
  command: {
    title: 'Command Centre',
    subtitle: 'Autonomous wildfire simulation · 100 m / 10 min resolution',
  },
  comparison: {
    title: 'Strategy Comparison',
    subtitle: 'Paired evaluation under identical scenario conditions and seed',
  },
  emergency: {
    title: 'Emergency Replanning',
    subtitle: 'Live wind-shift disruption response and crew reallocation',
  },
  intelligence: {
    title: 'Predictive Intelligence',
    subtitle: 'Data preparation quality, model benchmark, and active prediction method',
  },
  analytics: {
    title: 'Performance Analytics',
    subtitle: 'Fire progression, containment, resource usage, and crew telemetry',
  },
};

export const Dashboard: React.FC = () => {
  const sim = useSimulation();
  const [activeSection, setActiveSection] = useState<ActiveNavSection>('command');
  const [presentationMode, setPresentationMode] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [sandboxOpen, setSandboxOpen] = useState(false);
  const [sandboxVisited, setSandboxVisited] = useState(false);
  const [sandboxTelemetry, setSandboxTelemetry] = useState<SandboxTelemetry>();
  const [riskSource, setRiskSource] = useState<'active' | 'heuristic' | 'synthetic'>('active');
  const [riskResult, setRiskResult] = useState<{ key: string; map?: RiskMapData; error?: string }>();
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
  const [events, setEvents] = useState<{ run: string; step: number; lines: string[] }[]>([]);
  const viewport = useRef<HTMLDivElement>(null);

  const snapshot = sim.simulation;
  const snapshotKey = snapshot ? `${snapshot.id}/${snapshot.step}` : '';
  const weatherKey = snapshot
    ? [
        snapshot.environment.temperature_c,
        snapshot.environment.humidity_pct,
        snapshot.environment.wind_speed_mps,
        snapshot.environment.wind_direction_deg,
      ].join('/')
    : '';
  const riskKey = `${snapshotKey}/${weatherKey}/${riskSource}`;
  const needsComparison =
    riskSource === 'synthetic' ||
    (riskSource === 'heuristic' && snapshot?.risk_map?.model_name === 'trained');
  const active = Boolean(snapshot && snapshot.status !== 'completed');

  useEffect(() => {
    if (!active || !needsComparison || !snapshotKey) return;
    const controller = new AbortController();
    const [id, step] = snapshotKey.split('/');
    void (async () => {
      try {
        const response = await fetch(apiPath(`/api/simulations/${id}/risk-comparison?expected_step=${step}`), {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Risk layer unavailable');
        const maps = await response.json();
        if (!controller.signal.aborted) setRiskResult({ key: riskKey, map: maps[riskSource] });
      } catch (error) {
        if (!controller.signal.aborted) setRiskResult({ key: riskKey, error: String(error) });
      }
    })();
    return () => controller.abort();
  }, [active, needsComparison, riskSource, snapshotKey, riskKey]);

  const matchingRisk = riskResult?.key === riskKey ? riskResult : undefined;
  const mapSnapshot =
    snapshot && needsComparison
      ? { ...snapshot, risk_map: active && matchingRisk?.map ? matchingRisk.map : null }
      : snapshot;

  useEffect(() => {
    if (!snapshot?.step) return;
    const lines = snapshot.agents.flatMap((agent) => {
      const action = agent.last_action;
      if (!action || action.action_type === 'wait') return [];
      return [`F${agent.agent_id} · ${action.action_type} · ${action.reason}`];
    });
    if (!lines.length) return;
    setEvents((history) =>
      [...history.filter((ev) => ev.run === snapshot.id && ev.step !== snapshot.step), { run: snapshot.id, step: snapshot.step, lines }].slice(-6),
    );
  }, [snapshot]);

  const comparisonRows = useMemo(
    () =>
      buildStrategyComparisonMetrics(
        sim.comparison?.baseline.metrics,
        sim.comparison?.optimised.metrics,
      ),
    [sim.comparison],
  );

  const activeFirefighters = snapshot?.agents.filter((a) => a.status !== 'unavailable').length ?? 0;

  const handleToggleOverlay = (key: keyof MapOverlayToggles) => {
    setOverlays((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleFocusAgent = (coord: CellCoord, id: number) => {
    setFocusedAgent(id);
    setSelectedCell(coord);
    setActiveSection('command');
  };

  const handleLoadWindShiftScenario = async () => {
    const preset = sim.scenarios.find((s) => s.id === 'synthetic_settlement');
    if (!preset) return;
    sim.handleSelectScenario(preset.id);
    sim.handleChangeStrategy('optimised');
    await sim.initializeSimulation({
      scenarioId: preset.id,
      strategy: 'optimised',
      seed: preset.default_seed,
      environment: preset.default_environment,
      ignitions: preset.default_ignitions,
    });
  };

  const header = SECTION_HEADERS[activeSection];

  const errorBanner = sim.error && (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-fireline-critical/40 bg-fireline-critical/10 px-4 py-2.5 text-xs text-fireline-critical">
      <div className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span className="text-fireline-text">{sim.error}</span>
      </div>
      <button
        type="button"
        onClick={() => void sim.initializeSimulation()}
        className="inline-flex items-center gap-1 rounded-md border border-fireline-critical/40 bg-fireline-bg px-2.5 py-1 text-[11px] font-medium text-fireline-text hover:bg-fireline-card"
      >
        <RefreshCw className="h-3 w-3" />
        Retry
      </button>
    </div>
  );

  const compactPlaybackBar = (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-fireline-border bg-fireline-panel px-3.5 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={sim.isPlaying ? sim.pause : sim.start}
          disabled={sim.isBusy || sim.lifecycleStatus === 'completed'}
          className="inline-flex items-center gap-1.5 rounded-lg bg-fireline-fire px-3 py-1.5 font-semibold text-white transition hover:bg-fireline-critical disabled:opacity-45"
        >
          {sim.isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {sim.isPlaying ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          onClick={() => void sim.stepOnce()}
          disabled={!snapshot || sim.isPlaying || sim.isBusy || sim.lifecycleStatus === 'completed'}
          className="inline-flex items-center gap-1 rounded-lg border border-fireline-border bg-fireline-card px-2.5 py-1.5 font-medium text-fireline-text hover:border-fireline-risk/40 disabled:opacity-45"
        >
          <StepForward className="h-3.5 w-3.5" />
          Step
        </button>
        <button
          type="button"
          onClick={() => void sim.stop()}
          disabled={!snapshot || sim.isBusy || sim.lifecycleStatus === 'completed'}
          className="inline-flex items-center gap-1 rounded-lg border border-fireline-critical/40 bg-fireline-card px-2.5 py-1.5 font-medium text-fireline-critical hover:bg-fireline-critical/10 disabled:opacity-45"
        >
          <Square className="h-3.5 w-3.5" />
          Stop
        </button>
        <button
          type="button"
          onClick={() => void sim.reset()}
          disabled={!snapshot || sim.isBusy}
          className="inline-flex items-center gap-1 rounded-lg border border-fireline-border bg-fireline-card px-2.5 py-1.5 font-medium text-fireline-text hover:border-fireline-risk/40 disabled:opacity-45"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
        <button
          type="button"
          onClick={sim.runUntilContained}
          disabled={!snapshot || sim.isBusy || sim.lifecycleStatus === 'completed'}
          className="inline-flex items-center gap-1 rounded-lg border border-fireline-success/40 bg-fireline-success/10 px-2.5 py-1.5 font-medium text-fireline-success hover:bg-fireline-success/20 disabled:opacity-45"
        >
          <FastForward className="h-3.5 w-3.5" />
          Run Until Contained
        </button>
        <select
          aria-label="Duration mode"
          value={sim.durationMode}
          disabled={sim.isPlaying}
          onChange={(e) => sim.setDurationMode(e.target.value as 'preset' | 'quick' | 'extended' | 'continuous')}
          className="rounded-lg border border-fireline-border bg-fireline-card px-2 py-1.5 text-fireline-text"
        >
          <option value="preset">Scenario duration</option>
          <option value="quick">Quick (20 steps)</option>
          <option value="extended">Extended (100 steps)</option>
          <option value="continuous">Until Contained (max 500)</option>
        </select>
        <select
          aria-label="Playback speed"
          value={sim.playbackSpeedMs}
          onChange={(e) => sim.setPlaybackSpeedMs(Number(e.target.value))}
          className="rounded-lg border border-fireline-border bg-fireline-card px-2 py-1.5 text-fireline-text"
        >
          <option value={1700}>0.5×</option>
          <option value={850}>1×</option>
          <option value={425}>2×</option>
          <option value={170}>5×</option>
          <option value={85}>10×</option>
          <option value={42}>20×</option>
          <option value={0}>Fast Forward</option>
        </select>

        {!presentationMode && (
          <>
            <span className="hidden h-5 w-px bg-fireline-border sm:inline-block" />
            <select
              aria-label="Scenario preset"
              value={sim.selectedScenarioId}
              disabled={sim.isPlaying}
              onChange={(e) => sim.handleSelectScenario(e.target.value)}
              className="rounded-lg border border-fireline-border bg-fireline-card px-2.5 py-1.5 text-fireline-text"
            >
              {sim.scenarios.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Strategy"
              value={sim.strategy}
              disabled={sim.isPlaying}
              onChange={(e) => sim.handleChangeStrategy(e.target.value as 'baseline' | 'optimised')}
              className="rounded-lg border border-fireline-border bg-fireline-card px-2.5 py-1.5 text-fireline-text"
            >
              <option value="baseline">Conventional Strategy</option>
              <option value="optimised">FIRELINE Adaptive</option>
            </select>
            <button
              type="button"
              onClick={() => void sim.initializeSimulation()}
              disabled={sim.isBusy}
              className={`rounded-lg border px-2.5 py-1.5 font-medium transition ${
                sim.hasUnsavedConfig
                  ? 'border-fireline-risk/60 bg-fireline-risk/15 text-fireline-risk'
                  : 'border-fireline-border bg-fireline-card text-fireline-text hover:border-fireline-risk/40'
              }`}
            >
              Apply
            </button>
          </>
        )}
      </div>

      <div className="flex items-center gap-2">
        <span className="hidden rounded-full border border-fireline-border bg-fireline-bg px-2.5 py-1 text-[10px] font-medium text-fireline-muted 2xl:inline-flex">
          Synthetic simulation · Physics-based predictor
        </span>
        {!presentationMode && (
          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition ${
              showSettings
                ? 'border-fireline-risk/50 bg-fireline-risk/15 text-fireline-risk'
                : 'border-fireline-border bg-fireline-card text-fireline-text hover:border-fireline-risk/40'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Settings
          </button>
        )}
      </div>
    </div>
  );

  const sandboxActive = activeSection === 'command' && sandboxOpen;
  return (
    <DashboardLayout
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      title={header.title}
      subtitle={header.subtitle}
      lifecycleStatus={sandboxActive ? sandboxTelemetry?.lifecycle ?? 'configured' : sim.lifecycleStatus}
      elapsedMinutes={sandboxActive ? sandboxTelemetry?.minutes ?? null : sim.simulation?.elapsed_minutes ?? null}
      step={sandboxActive ? sandboxTelemetry?.step ?? null : sim.simulation?.step ?? null}
      maxSteps={sandboxActive ? sandboxTelemetry?.maxSteps : sim.simulation?.max_steps}
      activeFireCells={sandboxActive ? sandboxTelemetry?.activeCells ?? null : sim.simulation?.metrics.active_fire_cells ?? null}
      connection={sim.connection}
      onRetryConnection={() => void sim.checkConnection()}
      presentationMode={presentationMode}
      onTogglePresentation={() => {
        setPresentationMode((v) => !v);
        setShowSettings(false);
      }}
    >
      {errorBanner}

      {activeSection === 'command' && <div className="mb-3 flex gap-2">
        <button aria-pressed={!sandboxOpen} className="rounded-md border border-fireline-border px-3 py-1.5 text-xs aria-pressed:border-fireline-risk" onClick={() => setSandboxOpen(false)}>Scenario Runs</button>
        <button aria-pressed={sandboxOpen} className="rounded-md border border-fireline-border px-3 py-1.5 text-xs aria-pressed:border-fireline-risk" onClick={() => { sim.pause(); setSandboxVisited(true); setSandboxOpen(true); }}>Interactive Sandbox</button>
      </div>}
      {sandboxVisited && <div hidden={activeSection !== 'command' || !sandboxOpen}>
        <SandboxPanel active={sandboxActive} onTelemetry={setSandboxTelemetry} />
      </div>}
      {activeSection === 'command' && !sandboxOpen && (
        <div className="space-y-3" ref={viewport}>
          <MetricsOverview
            metrics={sim.simulation?.metrics ?? null}
            activeFirefighters={activeFirefighters}
            loading={sim.isBusy && !sim.simulation}
          />

          {compactPlaybackBar}

          {/* Live Lifecycle Status & Final Simulation Results */}
          {snapshot && (() => {
            const depotStock = (snapshot.refill_depots ?? []).reduce((a, d) => a + d.remaining_stock, 0);
            const reason = snapshot.termination_reason;
            const statusText =
              reason === 'fire_inactive_after_intervention'
                ? 'Contained · no active or temporarily suppressed fire'
                : reason === 'natural_burnout'
                  ? 'Fire extinguished via natural burnout (no active suppression)'
                  : reason === 'safety_limit_reached'
                    ? `Safety limit reached (${snapshot.max_steps ?? 500} steps) — containment not reached`
                    : reason === 'user_stopped'
                      ? 'Simulation stopped by user'
                      : snapshot.resource_status === 'exhausted'
                        ? 'Firefighting resources exhausted — passive fire evolution continues.'
                        : snapshot.resource_status === 'depleted_refilling'
                          ? 'Resources being replenished at depot'
                          : (snapshot.metrics.active_fire_cells ?? 0) > 0 && (snapshot.metrics.active_fire_cells ?? 0) <= 6
                            ? 'Remaining isolated fire fronts being controlled'
                            : snapshot.metrics.resource_consumption && snapshot.metrics.resource_consumption > 0
                              ? 'Autonomous containment in progress'
                              : 'Wildfire spreading';
            const isTerminal = sim.lifecycleStatus === 'completed';
            const bannerTone =
              reason === 'fire_inactive_after_intervention'
                ? 'border-fireline-success/50 bg-fireline-success/10 text-fireline-success'
                : reason === 'safety_limit_reached' || snapshot.resource_status === 'exhausted'
                  ? 'border-fireline-critical/40 bg-fireline-critical/10 text-fireline-critical'
                  : 'border-fireline-border bg-fireline-panel text-fireline-muted';
            return (
              <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2 text-xs ${bannerTone}`}>
                <div className="flex items-center gap-2 font-medium">
                  {reason === 'fire_inactive_after_intervention' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                  <span className={isTerminal ? 'font-semibold' : 'text-fireline-text'}>{statusText}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] tabular-nums">
                  <span>Fronts: <strong className="text-fireline-text">{snapshot.fire_front_count ?? 0}</strong></span>
                  <span>Depot: <strong className="text-fireline-text">{depotStock.toFixed(0)}</strong></span>
                  <span>Used: <strong className="text-fireline-text">{snapshot.metrics.resource_consumption ?? 0}</strong></span>
                  <span>Travel: <strong className="text-fireline-text">{Math.round(snapshot.metrics.agent_travel_distance_m ?? 0)} m</strong></span>
                </div>
              </div>
            );
          })()}

          {/* Collapsible Settings Drawer */}
          {showSettings && !presentationMode && (
            <div className="rounded-xl border border-fireline-border bg-fireline-panel p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-fireline-border pb-2.5 text-xs">
                <span className="font-semibold text-fireline-text">Scenario &amp; Environment Configuration</span>
                <div className="flex flex-wrap items-center gap-3 text-fireline-muted">
                  <label className="flex items-center gap-1.5">
                    Risk Overlay Source
                    <select
                      value={riskSource}
                      onChange={(e) => {
                        setRiskResult(undefined);
                        setRiskSource(e.target.value as 'active' | 'heuristic' | 'synthetic');
                        setOverlays((o) => ({ ...o, riskHeatmap: true }));
                      }}
                      className="rounded border border-fireline-border bg-fireline-card px-2 py-1 text-fireline-text"
                    >
                      <option value="active">Active Predictor</option>
                      <option value="heuristic">Physics-Based Heuristic</option>
                      <option value="synthetic">Synthetic Random Forest</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5">
                    Units
                    <input
                      type="number"
                      min={1}
                      max={8}
                      disabled={sim.isPlaying}
                      className="w-14 rounded border border-fireline-border bg-fireline-card px-2 py-1 text-fireline-text"
                      value={sim.envConfig.unit_count ?? 3}
                      onChange={(e) =>
                        sim.handleChangeEnvConfig({
                          ...sim.envConfig,
                          unit_count: Math.max(1, Math.min(8, Number(e.target.value))),
                        })
                      }
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    Moisture %
                    <input
                      type="number"
                      min={0}
                      max={100}
                      disabled={sim.isPlaying}
                      placeholder="Preset"
                      className="w-16 rounded border border-fireline-border bg-fireline-card px-2 py-1 text-fireline-text"
                      value={sim.envConfig.moisture_override === undefined ? '' : Math.round(sim.envConfig.moisture_override * 100)}
                      onChange={(e) =>
                        sim.handleChangeEnvConfig({
                          ...sim.envConfig,
                          moisture_override:
                            e.target.value === ''
                              ? undefined
                              : Math.max(0, Math.min(100, Number(e.target.value))) / 100,
                        })
                      }
                    />
                  </label>
                  <label className="flex items-center gap-1.5">
                    Capacity
                    <input
                      type="number"
                      min={1}
                      max={20}
                      disabled={sim.isPlaying}
                      className="w-14 rounded border border-fireline-border bg-fireline-card px-2 py-1 text-fireline-text"
                      value={sim.envConfig.unit_capacity ?? 4}
                      onChange={(e) =>
                        sim.handleChangeEnvConfig({
                          ...sim.envConfig,
                          unit_capacity: Math.max(1, Math.min(20, Number(e.target.value))),
                        })
                      }
                    />
                  </label>
                </div>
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
            </div>
          )}

          {/* Primary 3D Forest Viewport (~75% width / main focus) */}
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
            <div className={presentationMode ? 'xl:col-span-12 space-y-2' : 'xl:col-span-9 space-y-2'}>
              <SimulationMap
                simulation={mapSnapshot}
                focusedAgent={focusedAgent}
                onSelectAgent={(pos, id) => {
                  setSelectedCell(pos);
                  setFocusedAgent(id);
                }}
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
                title={sim.scenarios.find((s) => s.id === sim.selectedScenarioId)?.name ?? 'Wildfire Simulation'}
                badge={sim.strategy === 'optimised' ? 'ADAPTIVE' : 'CONVENTIONAL'}
                heightClass={
                  presentationMode
                    ? 'h-[calc(100vh-200px)] min-h-[480px]'
                    : 'h-[calc(100vh-265px)] min-h-[430px] max-h-[720px]'
                }
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <MapLegend
                  showFireIntensity={overlays.fireIntensity}
                  showRiskHeatmap={overlays.riskHeatmap}
                  showAgents={overlays.agentMarkers}
                  compact
                />
                <MapControls
                  overlays={overlays}
                  onToggleOverlay={handleToggleOverlay}
                  zoom={zoom}
                  onZoomIn={() => setZoom((z) => Math.min(6, Number((z * 1.25).toFixed(2))))}
                  onZoomOut={() => setZoom((z) => Math.max(0.85, Number((z * 0.8).toFixed(2))))}
                  onResetView={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  ignitionSelectMode={ignitionSelectMode}
                  onToggleIgnitionSelect={() => setIgnitionSelectMode((v) => !v)}
                  hasRiskMap={Boolean(mapSnapshot?.risk_map)}
                />
              </div>
            </div>

            {/* Slim Tactical Side Rail */}
            {!presentationMode && (
              <div className="space-y-3 xl:col-span-3">
                <WindIndicator
                  windDirectionDeg={sim.simulation?.environment.wind_direction_deg ?? sim.envConfig.wind_direction_deg}
                  windSpeedMps={sim.simulation?.environment.wind_speed_mps ?? sim.envConfig.wind_speed_mps}
                />

                <div className="rounded-xl border border-fireline-border bg-fireline-panel p-3.5 text-xs">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-semibold text-fireline-text">Field Units</span>
                    <span className="font-mono text-[10px] text-fireline-muted">
                      {activeFirefighters} active
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {(snapshot?.agents ?? []).map((agent) => (
                      <button
                        key={agent.agent_id}
                        type="button"
                        onClick={() => handleFocusAgent(agent.position, agent.agent_id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition ${
                          focusedAgent === agent.agent_id
                            ? 'border-fireline-risk/50 bg-fireline-risk/10'
                            : 'border-fireline-border bg-fireline-card hover:border-fireline-border-strong'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-medium text-fireline-text">
                            <span className="font-mono text-fireline-risk">{agent.label ?? `F${agent.agent_id}`}</span>
                            <span className="text-[10px] capitalize text-fireline-muted">
                              {agent.status.replace('_', ' ')}
                            </span>
                          </div>
                          <div className="truncate text-[10px] text-fireline-muted">
                            {agent.last_action?.reason ?? 'Standing by'}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] font-semibold text-fireline-text tabular-nums">
                          {agent.remaining_resources}/{agent.max_resources}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <details className="rounded-xl border border-fireline-border bg-fireline-panel p-3 text-xs">
                  <summary className="cursor-pointer font-semibold text-fireline-text">Recent Actions</summary>
                  <ol className="mt-2 max-h-[180px] space-y-1.5 overflow-y-auto text-[11px] text-fireline-muted">
                    {events.filter((e) => e.run === snapshot?.id).length === 0 ? (
                      <li>Step or play the simulation to view crew actions.</li>
                    ) : (
                      events
                        .filter((e) => e.run === snapshot?.id)
                        .slice()
                        .reverse()
                        .map((ev) => (
                          <li key={ev.step}>
                            <strong className="text-fireline-text">{ev.step * 10} min</strong>
                            {ev.lines.map((line) => (
                              <p key={line}>{line}</p>
                            ))}
                          </li>
                        ))
                    )}
                  </ol>
                </details>

                <details className="rounded-xl border border-fireline-border bg-fireline-panel p-3 text-xs">
                  <summary className="cursor-pointer font-semibold text-fireline-text">Sector Details</summary>
                  <div className="mt-2">
                    <CellInspector simulation={mapSnapshot} selectedCell={selectedCell} />
                  </div>
                </details>
              </div>
            )}
          </div>
        </div>
      )}

      {activeSection === 'comparison' && (
        <StrategyComparison
          comparison={sim.comparison}
          loading={sim.isComparing}
          error={sim.comparisonError}
          onRunComparison={() => void sim.runComparison()}
          overlays={overlays}
        />
      )}

      {activeSection === 'emergency' && (
        <EmergencyPanel
          simulation={mapSnapshot}
          envConfig={sim.envConfig}
          seed={sim.seed}
          isBusy={sim.isBusy}
          isCompleted={sim.lifecycleStatus === 'completed'}
          overlays={overlays}
          ignitionPoints={sim.ignitionPoints}
          selectedCell={selectedCell}
          onSelectCell={setSelectedCell}
          onRefreshSimulation={sim.refreshSimulation}
          onLoadWindShiftScenario={handleLoadWindShiftScenario}
        />
      )}

      {activeSection === 'intelligence' && <DataAIPanel />}

      {activeSection === 'analytics' && (
        <div className="space-y-4">
          <MetricsOverview
            metrics={sim.simulation?.metrics ?? null}
            activeFirefighters={activeFirefighters}
            loading={sim.isBusy && !sim.simulation}
          />
          <PerformanceCharts
            history={sim.simulation?.history ?? []}
            comparisonRows={comparisonRows}
          />
          <AgentMonitor
            agents={sim.simulation?.agents ?? []}
            onFocusAgent={handleFocusAgent}
          />
        </div>
      )}
    </DashboardLayout>
  );
};
