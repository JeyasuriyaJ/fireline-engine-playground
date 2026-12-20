import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  GitCompareArrows,
  Minus,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type {
  CellCoord,
  ComparisonOutcome,
  MapOverlayToggles,
  MetricDeltaResult,
  SimulationState,
  StrategyComparisonResponse,
} from '../../types/simulation';
import {
  buildSafetyComparisonMetrics,
  buildStrategyComparisonMetrics,
  formatCompassDirection,
  formatDurationMinutes,
  formatNumber,
} from '../../utils/comparison';
import { MapLegend } from '../simulation/MapLegend';
import { SimulationMap } from '../simulation/SimulationMap';

interface StrategyComparisonProps {
  comparison: StrategyComparisonResponse | null;
  loading: boolean;
  error: string | null;
  onRunComparison: () => void;
  overlays: MapOverlayToggles;
}

function containmentOutcome(state: SimulationState | null) {
  if (!state) return 'Unavailable';
  if (state.user_stopped) return 'Stopped';
  if (state.outcome === 'contained') return 'Contained';
  if (state.outcome === 'time_limit') return 'Time limit';
  return 'In progress';
}

const OUTCOME_BADGE: Record<
  ComparisonOutcome,
  { label: string; className: string; icon: React.ComponentType<{ className?: string }> }
> = {
  improved: {
    label: 'Improved',
    className: 'border-fireline-success/40 bg-fireline-success/15 text-fireline-success',
    icon: ArrowDownRight,
  },
  deteriorated: {
    label: 'Regression',
    className: 'border-fireline-critical/40 bg-fireline-critical/15 text-fireline-critical',
    icon: ArrowUpRight,
  },
  unchanged: {
    label: 'Unchanged',
    className: 'border-fireline-border-strong bg-fireline-card text-fireline-muted',
    icon: Minus,
  },
  not_available: {
    label: 'N/A',
    className: 'border-fireline-border bg-fireline-card text-fireline-muted',
    icon: Minus,
  },
};

export const StrategyComparison: React.FC<StrategyComparisonProps> = ({
  comparison,
  loading,
  error,
  onRunComparison,
  overlays,
}) => {
  const [syncIndex, setSyncIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedCell, setSelectedCell] = useState<CellCoord | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [showDetails, setShowDetails] = useState(false);

  const hasTimelines =
    Boolean(comparison?.baseline_timeline?.length) &&
    Boolean(comparison?.optimised_timeline?.length);

  const maxFrameIndex = useMemo(() => {
    if (!comparison || !hasTimelines) return 0;
    return Math.max(
      (comparison.baseline_timeline?.length ?? 1) - 1,
      (comparison.optimised_timeline?.length ?? 1) - 1,
    );
  }, [comparison, hasTimelines]);

  useEffect(() => {
    setIsPlaying(false);
    setSyncIndex(maxFrameIndex);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [comparison?.comparison_id, maxFrameIndex]);

  useEffect(() => {
    if (!isPlaying || !hasTimelines) return;
    const timer = window.setInterval(() => {
      setSyncIndex((prev) => {
        if (prev >= maxFrameIndex) {
          setIsPlaying(false);
          return maxFrameIndex;
        }
        return prev + 1;
      });
    }, 550);
    return () => window.clearInterval(timer);
  }, [isPlaying, hasTimelines, maxFrameIndex]);

  const activeBaseline = hasTimelines
    ? comparison!.baseline_timeline![Math.min(syncIndex, comparison!.baseline_timeline!.length - 1)]
    : comparison?.baseline ?? null;
  const activeOptimised = hasTimelines
    ? comparison!.optimised_timeline![Math.min(syncIndex, comparison!.optimised_timeline!.length - 1)]
    : comparison?.optimised ?? null;

  const isWindShift = comparison?.scenario_id === 'synthetic_settlement';
  const leftTitle = isWindShift ? 'Original Strategy' : 'Conventional Strategy';
  const rightTitle = isWindShift ? 'Dynamically Adapted Strategy' : 'FIRELINE Adaptive Strategy';

  const metricRows: MetricDeltaResult[] = useMemo(
    () => buildStrategyComparisonMetrics(activeBaseline?.metrics, activeOptimised?.metrics),
    [activeBaseline?.metrics, activeOptimised?.metrics],
  );

  const safetyRows: MetricDeltaResult[] = useMemo(
    () => buildSafetyComparisonMetrics(activeBaseline?.safety_metrics, activeOptimised?.safety_metrics),
    [activeBaseline?.safety_metrics, activeOptimised?.safety_metrics],
  );

  const primaryCards = [
    {
      label: 'Burned Area',
      row: metricRows.find((r) => r.key === 'burned_area'),
    },
    {
      label: 'Containment',
      custom: `${containmentOutcome(activeBaseline)} → ${containmentOutcome(activeOptimised)}`,
      row: metricRows.find((r) => r.key === 'containment_time'),
    },
    {
      label: 'Resource Consumption',
      row: metricRows.find((r) => r.key === 'resource_consumption'),
    },
    {
      label: 'Travel Distance',
      row: metricRows.find((r) => r.key === 'travel_distance'),
    },
    {
      label: 'Vulnerable Area Impacted',
      row: safetyRows.find((r) => r.key === 'vulnerable_area_impacted'),
    },
    {
      label: 'Simulated Crew Hazard',
      row: safetyRows.find((r) => r.key === 'firefighter_hazard_exposure'),
    },
  ];

  return (
    <section className="space-y-4" aria-label="Strategy Comparison">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-fireline-border bg-fireline-panel p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-fireline-risk/30 bg-fireline-card text-fireline-risk">
            <GitCompareArrows className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-fireline-text">
              {leftTitle} vs {rightTitle}
            </h2>
            <p className="text-xs text-fireline-muted">
              Paired simulation using identical terrain, weather schedule, resources, and random seed.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-fireline-border bg-fireline-bg p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`rounded-md px-2.5 py-1 font-medium ${viewMode === '3d' ? 'bg-fireline-card text-fireline-text' : 'text-fireline-muted hover:text-fireline-text'}`}
            >
              3D View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className={`rounded-md px-2.5 py-1 font-medium ${viewMode === '2d' ? 'bg-fireline-card text-fireline-text' : 'text-fireline-muted hover:text-fireline-text'}`}
            >
              2D View
            </button>
          </div>
          <button
            type="button"
            onClick={onRunComparison}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-fireline-fire px-4 py-2 text-xs font-semibold text-white transition hover:bg-fireline-critical disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Running…' : 'Run Comparison'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-fireline-critical/40 bg-fireline-critical/10 px-4 py-3 text-xs text-fireline-critical">
          {error}
        </div>
      )}

      {!comparison ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-fireline-border bg-fireline-panel px-6 py-16 text-center">
          <GitCompareArrows className="mb-3 h-8 w-8 text-fireline-muted/70" />
          <h3 className="text-sm font-semibold text-fireline-text">No Comparison Loaded</h3>
          <p className="mt-1 max-w-md text-xs text-fireline-muted">
            Click <strong>Run Comparison</strong> to simulate both strategies side by side under identical initial conditions.
          </p>
        </div>
      ) : (
        <>
          {/* Synchronized playback bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-fireline-border bg-fireline-panel px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fireline-muted">
              <span>
                Temp: <strong className="font-mono text-fireline-text">{comparison.environment.temperature_c}°C</strong>
              </span>
              <span>
                Humidity: <strong className="font-mono text-fireline-text">{comparison.environment.humidity_pct}%</strong>
              </span>
              <span>
                Wind:{' '}
                <strong className="font-mono text-fireline-risk">
                  {comparison.environment.wind_speed_mps} m/s from {formatCompassDirection(comparison.environment.wind_direction_deg)}
                </strong>
              </span>
              <span>
                Seed: <strong className="font-mono text-fireline-text">{comparison.seed}</strong>
              </span>
            </div>

            {hasTimelines && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (syncIndex >= maxFrameIndex) setSyncIndex(0);
                    setIsPlaying((p) => !p);
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-fireline-fire px-2.5 py-1 text-xs font-semibold text-white hover:bg-fireline-critical"
                >
                  {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {isPlaying ? 'Pause' : 'Play Sync'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setSyncIndex(0);
                  }}
                  title="Restart replay"
                  className="rounded-md border border-fireline-border bg-fireline-card p-1 text-fireline-muted hover:text-fireline-text"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <input
                  type="range"
                  min={0}
                  max={maxFrameIndex}
                  value={syncIndex}
                  onChange={(e) => {
                    setIsPlaying(false);
                    setSyncIndex(Number(e.target.value));
                  }}
                  aria-label="Synchronized comparison step slider"
                  className="fireline-slider cyan w-32 sm:w-44"
                />
                <span className="min-w-[96px] text-right font-mono text-[11px] text-fireline-text tabular-nums">
                  Step {Math.max(activeBaseline?.step ?? 0, activeOptimised?.step ?? 0)}/{Math.max(comparison.baseline.step, comparison.optimised.step)} · {formatDurationMinutes(Math.max(activeBaseline?.elapsed_minutes ?? 0, activeOptimised?.elapsed_minutes ?? 0))}
                </span>
              </div>
            )}
          </div>

          {/* Side-by-side 3D/2D maps */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <SimulationMap
              simulation={activeBaseline}
              overlays={overlays}
              selectedCell={selectedCell}
              onSelectCell={setSelectedCell}
              zoom={zoom}
              onZoomChange={setZoom}
              pan={pan}
              onPanChange={setPan}
              title={leftTitle}
              badge="BASE"
              heightClass="h-[360px] sm:h-[420px]"
              renderMode={viewMode}
              compact3D
            />
            <SimulationMap
              simulation={activeOptimised}
              overlays={overlays}
              selectedCell={selectedCell}
              onSelectCell={setSelectedCell}
              zoom={zoom}
              onZoomChange={setZoom}
              pan={pan}
              onPanChange={setPan}
              title={rightTitle}
              badge="ADAPTIVE"
              heightClass="h-[360px] sm:h-[420px]"
              renderMode={viewMode}
              compact3D
            />
          </div>

          <MapLegend
            showFireIntensity={overlays.fireIntensity}
            showRiskHeatmap={overlays.riskHeatmap}
            showAgents={overlays.agentMarkers}
            compact
          />

          {/* 6 primary outcome cards */}
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
            {primaryCards.map(({ label, row, custom }) => {
              const outcome = row?.outcome ?? 'unchanged';
              const tone =
                outcome === 'improved'
                  ? 'border-fireline-success/40 bg-fireline-success/10 text-fireline-success'
                  : outcome === 'deteriorated'
                    ? 'border-fireline-critical/40 bg-fireline-critical/10 text-fireline-critical'
                    : 'border-fireline-border bg-fireline-card text-fireline-text';
              const dec = row?.unit === 'idx' ? 1 : 0;
              return (
                <div key={label} className={`rounded-xl border p-3 ${tone}`}>
                  <div className="text-[10px] font-medium uppercase leading-tight tracking-wide opacity-85">
                    {label}
                  </div>
                  {custom ? (
                    <div className="mt-1.5 text-xs font-semibold leading-snug text-fireline-text">
                      {custom}
                    </div>
                  ) : (
                    <div className="mt-1 font-mono tabular-nums">
                      <div className="text-lg font-bold leading-tight">
                        {row?.improvement_pct === null || row?.improvement_pct === undefined
                          ? '—'
                          : `${row.improvement_pct > 0 ? '+' : ''}${row.improvement_pct.toFixed(1)}%`}
                      </div>
                      <div className="mt-0.5 whitespace-nowrap text-[11px] opacity-90">
                        {formatNumber(row?.baseline, dec, '—')} → {formatNumber(row?.optimised, dec, '—')} {row?.unit}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Expandable detailed benchmark tables */}
          <div className="rounded-xl border border-fireline-border bg-fireline-panel px-4 py-3">
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-fireline-risk hover:underline"
            >
              {showDetails ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              Detailed benchmark &amp; crew decisions
            </button>

            {showDetails && (
              <div className="mt-4 space-y-4">
                <p className="text-[11px] text-fireline-muted">
                  Synthetic scenario using the active prediction method. Vulnerability and crew hazard figures are simulated exposure indices — not actual casualties or lives saved. Unfavourable results and regressions are shown honestly.
                </p>

                {/* Crew decision callouts */}
                <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                  {[
                    { heading: leftTitle, sim: activeBaseline },
                    { heading: rightTitle, sim: activeOptimised },
                  ].map(({ heading, sim }) => (
                    <div key={heading} className="rounded-lg border border-fireline-border bg-fireline-card p-3">
                      <div className="mb-2 flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-fireline-text">{heading}</span>
                        {sim?.safety_metrics && (
                          <span className="font-mono text-fireline-muted">
                            Wetlines: {sim.safety_metrics.preventive_wetlines_applied} · Direct: {sim.safety_metrics.reactive_suppressions_applied}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1.5 text-[11px]">
                        {(sim?.agents ?? []).map((agent) => (
                          <div key={agent.agent_id} className="flex items-start justify-between gap-2 rounded border border-fireline-border/60 bg-fireline-bg/60 px-2.5 py-1.5">
                            <span className="shrink-0 font-mono font-semibold text-fireline-risk">
                              F{agent.agent_id}
                            </span>
                            <span className="text-right text-fireline-muted">
                              {agent.last_action?.reason ?? 'Standby'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Combined detailed metrics table */}
                <div className="overflow-x-auto rounded-lg border border-fireline-border">
                  <table className="w-full min-w-[600px] text-left text-xs">
                    <thead className="bg-fireline-bg text-[10px] uppercase tracking-wider text-fireline-muted">
                      <tr>
                        <th className="px-3 py-2">Metric</th>
                        <th className="px-3 py-2 text-right">{leftTitle}</th>
                        <th className="px-3 py-2 text-right">{rightTitle}</th>
                        <th className="px-3 py-2 text-right">Change %</th>
                        <th className="px-3 py-2 text-right">Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-fireline-border font-mono tabular-nums">
                      {[...metricRows, ...safetyRows].map((row) => {
                        const badge = OUTCOME_BADGE[row.outcome];
                        const Icon = badge.icon;
                        const dec = row.unit === 'idx' ? 2 : 0;
                        return (
                          <tr key={row.key}>
                            <td className="px-3 py-2 font-sans text-fireline-text">
                              {row.label} <span className="text-[10px] text-fireline-muted">({row.unit})</span>
                            </td>
                            <td className="px-3 py-2 text-right">{formatNumber(row.baseline, dec, '—')}</td>
                            <td className="px-3 py-2 text-right">{formatNumber(row.optimised, dec, '—')}</td>
                            <td
                              className={`px-3 py-2 text-right font-semibold ${
                                row.outcome === 'improved'
                                  ? 'text-fireline-success'
                                  : row.outcome === 'deteriorated'
                                    ? 'text-fireline-critical'
                                    : 'text-fireline-muted'
                              }`}
                            >
                              {row.improvement_pct === null
                                ? '—'
                                : `${row.improvement_pct > 0 ? '+' : ''}${row.improvement_pct.toFixed(1)}%`}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-sans text-[10px] font-semibold ${badge.className}`}>
                                <Icon className="h-3 w-3" />
                                {badge.label}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};
