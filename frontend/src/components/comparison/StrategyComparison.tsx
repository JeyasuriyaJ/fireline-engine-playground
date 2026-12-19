import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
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
  isMock: boolean;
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
    label: 'Deteriorated',
    className: 'border-fireline-critical/40 bg-fireline-critical/15 text-fireline-critical',
    icon: ArrowUpRight,
  },
  unchanged: {
    label: 'Unchanged',
    className: 'border-fireline-border-strong bg-fireline-bg text-fireline-muted',
    icon: Minus,
  },
  not_available: {
    label: 'Not available',
    className: 'border-fireline-border bg-fireline-bg text-fireline-muted',
    icon: Minus,
  },
};

export const StrategyComparison: React.FC<StrategyComparisonProps> = ({
  comparison,
  loading,
  error,
  onRunComparison,
  overlays,
  isMock,
}) => {
  const [syncIndex, setSyncIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedCell, setSelectedCell] = useState<CellCoord | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');

  const hasTimelines =
    Boolean(comparison?.baseline_timeline?.length) &&
    Boolean(comparison?.optimised_timeline?.length);

  const maxFrameIndex = useMemo(() => {
    if (!comparison || !hasTimelines) return 0;
    return Math.min(
      (comparison.baseline_timeline?.length ?? 1) - 1,
      (comparison.optimised_timeline?.length ?? 1) - 1
    );
  }, [comparison, hasTimelines]);

  // Reset synchronized playback when a new comparison arrives
  useEffect(() => {
    setIsPlaying(false);
    setSyncIndex(maxFrameIndex);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [comparison?.comparison_id, maxFrameIndex]);

  // Synchronized frame playback timer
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
    ? comparison!.baseline_timeline![Math.min(syncIndex, maxFrameIndex)]
    : comparison?.baseline ?? null;
  const activeOptimised = hasTimelines
    ? comparison!.optimised_timeline![Math.min(syncIndex, maxFrameIndex)]
    : comparison?.optimised ?? null;

  const metricRows: MetricDeltaResult[] = useMemo(
    () => buildStrategyComparisonMetrics(activeBaseline?.metrics, activeOptimised?.metrics),
    [activeBaseline?.metrics, activeOptimised?.metrics]
  );

  const safetyRows: MetricDeltaResult[] = useMemo(
    () => buildSafetyComparisonMetrics(activeBaseline?.safety_metrics, activeOptimised?.safety_metrics),
    [activeBaseline?.safety_metrics, activeOptimised?.safety_metrics]
  );

  return (
    <section className="space-y-4" aria-label="Baseline vs Optimised Strategy Comparison">
      {/* Header panel */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-fireline-border bg-fireline-panel p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-fireline-forest bg-fireline-bg text-fireline-risk">
            <GitCompareArrows className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-fireline-text">
              Baseline vs Optimised Comparison
            </h2>
            <p className="text-xs text-fireline-muted">
              Side-by-side paired run with identical scenario, weather, ignition coordinates, and random seed.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-fireline-border bg-fireline-bg p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`rounded-md px-2.5 py-1 font-semibold ${viewMode === '3d' ? 'bg-fireline-forest text-white' : 'text-fireline-muted hover:text-fireline-text'}`}
            >
              3D Forest
            </button>
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className={`rounded-md px-2.5 py-1 font-semibold ${viewMode === '2d' ? 'bg-fireline-forest text-white' : 'text-fireline-muted hover:text-fireline-text'}`}
            >
              2D Map
            </button>
          </div>
          <button
            type="button"
            onClick={onRunComparison}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-fireline-forest px-4 py-2 text-xs font-semibold text-fireline-text transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Running Paired Comparison…' : 'Run Comparison'}
          </button>
        </div>
      </div>

      {isMock && (
        <div className="flex items-start gap-2 rounded-lg border border-fireline-warning/35 bg-fireline-warning/10 px-3.5 py-2.5 text-xs text-fireline-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <strong>Mock Fixture Comparison:</strong> Values shown below are computed strictly from synthetic UI fixture frames — NOT actual benchmark improvements from Members 1, 2, or 3. Try the &ldquo;Buffer Trade-off Check&rdquo; preset to verify deteriorated/trade-off indicators.
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-fireline-critical/40 bg-fireline-critical/10 px-4 py-3 text-xs text-fireline-critical">
          <strong>Comparison Error:</strong> {error}
        </div>
      )}

      {!comparison ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-fireline-border bg-fireline-panel/60 px-6 py-16 text-center">
          <GitCompareArrows className="mb-3 h-8 w-8 text-fireline-muted/70" />
          <h3 className="text-sm font-semibold text-fireline-text">No Paired Comparison Loaded</h3>
          <p className="mt-1 max-w-md text-xs text-fireline-muted">
            Click &ldquo;Run Comparison&rdquo; to request paired Baseline and Optimised results using your currently configured scenario, weather, ignition coordinates, and seed.
          </p>
        </div>
      ) : (
        <>
          {/* Paired condition metadata + synchronized playback bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-fireline-border bg-fireline-panel p-3.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fireline-muted">
              <span>
                Seed:{' '}
                <strong className="font-mono text-fireline-text tabular-nums">
                  {comparison.seed}
                </strong>
              </span>
              <span>
                Temp:{' '}
                <strong className="font-mono text-fireline-text tabular-nums">
                  {comparison.environment.temperature_c}°C
                </strong>
              </span>
              <span>
                Humidity:{' '}
                <strong className="font-mono text-fireline-text tabular-nums">
                  {comparison.environment.humidity_pct}%
                </strong>
              </span>
              <span>
                Wind:{' '}
                <strong className="font-mono text-fireline-risk tabular-nums">
                  {comparison.environment.wind_speed_mps} m/s from{' '}
                  {formatCompassDirection(comparison.environment.wind_direction_deg)}
                </strong>
              </span>
              <span>
                Ignitions:{' '}
                <strong className="font-mono text-fireline-fire tabular-nums">
                  {comparison.ignition_points.map(([r, c]) => `[${r},${c}]`).join(', ') || 'Default'}
                </strong>
              </span>
            </div>

            {hasTimelines && (
              <div className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:min-w-[300px]">
                <button
                  type="button"
                  onClick={() => {
                    if (syncIndex >= maxFrameIndex) setSyncIndex(0);
                    setIsPlaying((p) => !p);
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-fireline-fire px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-fireline-critical"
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
                  title="Restart synchronized replay"
                  className="rounded-md border border-fireline-border bg-fireline-bg p-1.5 text-fireline-muted hover:text-fireline-text"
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
                  className="fireline-slider cyan w-36 sm:w-44"
                />
                <span className="min-w-[100px] text-right font-mono text-[11px] text-fireline-text tabular-nums">
                  Step {activeBaseline?.step ?? 0}/{comparison.total_steps} ·{' '}
                  {formatDurationMinutes(activeBaseline?.elapsed_minutes)}
                </span>
              </div>
            )}
          </div>

          {/* Synchronized dual maps */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <div className="space-y-2">
              <SimulationMap
                simulation={activeBaseline}
                overlays={overlays}
                selectedCell={selectedCell}
                onSelectCell={setSelectedCell}
                zoom={zoom}
                onZoomChange={setZoom}
                pan={pan}
                onPanChange={setPan}
                title="Conventional Reactive Firefighting"
                badge={comparison.data_source === 'mock' ? 'MOCK' : 'BASELINE'}
                heightClass="h-[360px] sm:h-[410px]"
                renderMode={viewMode}
                compact3D
              />
            </div>

            <div className="space-y-2">
              <SimulationMap
                simulation={activeOptimised}
                overlays={overlays}
                selectedCell={selectedCell}
                onSelectCell={setSelectedCell}
                zoom={zoom}
                onZoomChange={setZoom}
                pan={pan}
                onPanChange={setPan}
                title="FIRELINE Predictive and Coordinated Firefighting"
                badge={comparison.data_source === 'mock' ? 'MOCK' : 'AI-GUIDED'}
                heightClass="h-[360px] sm:h-[410px]"
                renderMode={viewMode}
                compact3D
              />
            </div>
          </div>

          <MapLegend
            showFireIntensity={overlays.fireIntensity}
            showRiskHeatmap={overlays.riskHeatmap}
            showAgents={overlays.agentMarkers}
            compact
          />

          {/* Prominent 10-second comparison scorecard */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {[
              ...metricRows.filter((r) => ['burned_area', 'resource_consumption', 'travel_distance'].includes(r.key)),
              ...safetyRows.filter((r) => ['vulnerable_area_impacted', 'assets_protected', 'firefighter_hazard_exposure'].includes(r.key)),
            ].map((card) => {
              const color =
                card.outcome === 'improved'
                  ? 'border-fireline-success/50 bg-fireline-success/10 text-fireline-success'
                  : card.outcome === 'deteriorated'
                    ? 'border-fireline-critical/50 bg-fireline-critical/10 text-fireline-critical'
                    : 'border-fireline-border bg-fireline-panel text-fireline-muted';
              const dec = card.unit === 'idx' ? 1 : 0;
              return (
                <div key={card.key} className={`rounded-xl border p-3.5 ${color}`}>
                  <div className="text-[11px] font-medium uppercase tracking-wide opacity-90">{card.label}</div>
                  <div className="mt-1 font-mono tabular-nums">
                    <div className="text-lg font-bold leading-tight">
                      {card.improvement_pct === null ? 'N/A' : `${card.improvement_pct > 0 ? '+' : ''}${card.improvement_pct.toFixed(1)}%`}
                    </div>
                    <div className="mt-0.5 whitespace-nowrap text-[11px] opacity-90">
                      {formatNumber(card.baseline, dec, 'N/A')} → {formatNumber(card.optimised, dec, 'N/A')} {card.unit}
                    </div>
                  </div>
                  <div className="mt-0.5 text-[10px] opacity-80">
                    {card.outcome === 'improved' ? 'Improvement' : card.outcome === 'deteriorated' ? 'Regression' : card.outcome === 'unchanged' ? 'Tie' : 'Not available'}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-fireline-muted">
            <strong>Notice:</strong> Synthetic scenario using untrained heuristic forecasts unless a trained model is enabled. Asset and firefighter hazard metrics are simulated exposure indices only — NOT actual casualties or lives saved. Both runs use identical initial conditions, resources, weather schedule, and paired seed {comparison.seed}.
          </p>

          {/* Side-by-side live crew decision callouts */}
          {(activeBaseline?.agents?.length || activeOptimised?.agents?.length) && (
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {[
                { title: 'LEFT · Conventional Reactive Firefighting', sim: activeBaseline },
                { title: 'RIGHT · FIRELINE Predictive & Coordinated Firefighting', sim: activeOptimised },
              ].map(({ title, sim }) => (
                <div key={title} className="rounded-xl border border-fireline-border bg-fireline-panel p-3">
                  <div className="mb-2 flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-fireline-text">{title}</span>
                    {sim?.safety_metrics && (
                      <span className="font-mono text-fireline-muted">
                        Wetlines: {sim.safety_metrics.preventive_wetlines_applied} · Direct: {sim.safety_metrics.reactive_suppressions_applied}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1.5 text-[11px]">
                    {(sim?.agents ?? []).map((agent) => (
                      <div key={agent.agent_id} className="flex items-start justify-between gap-2 rounded-md border border-fireline-border/60 bg-fireline-bg/50 px-2.5 py-1.5">
                        <span className="shrink-0 font-mono font-semibold text-fireline-risk">
                          F{agent.agent_id} ({agent.last_action?.action_type ?? agent.status})
                        </span>
                        <span className="text-right text-fireline-muted">
                          {agent.last_action?.reason ?? 'Initial step'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {safetyRows.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-fireline-border bg-fireline-panel">
              <div className="border-b border-fireline-border px-4 py-3">
                <h3 className="text-sm font-semibold text-fireline-text">
                  Vulnerability & simulated safety indicators
                </h3>
                <p className="text-[11px] text-fireline-muted">
                  Simulated synthetic asset exposure and local heat/downwind proximity indices only — NOT actual casualties, lives saved, or calibrated injury probabilities.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-fireline-border bg-fireline-bg/70 text-[11px] uppercase tracking-wider text-fireline-muted">
                      <th className="px-4 py-2 font-medium">Indicator</th>
                      <th className="px-4 py-2 text-right font-medium">Baseline</th>
                      <th className="px-4 py-2 text-right font-medium">Optimised</th>
                      <th className="px-4 py-2 text-right font-medium">Delta (Opt − Base)</th>
                      <th className="px-4 py-2 text-right font-medium">Change %</th>
                      <th className="px-4 py-2 text-right font-medium">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-fireline-border/70">
                    {safetyRows.map((row) => {
                      const badge = OUTCOME_BADGE[row.outcome];
                      const Icon = badge.icon;
                      const dec = row.unit === 'idx' ? 2 : 0;
                      return (
                        <tr key={row.key} className="hover:bg-fireline-bg/40">
                          <td className="px-4 py-2.5 font-medium text-fireline-text">
                            {row.label} <span className="font-mono text-[10px] text-fireline-muted">({row.unit})</span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-fireline-text">
                            {formatNumber(row.baseline, dec, 'N/A')}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-fireline-text">
                            {formatNumber(row.optimised, dec, 'N/A')}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-fireline-muted">
                            {row.delta === null ? 'N/A' : `${row.delta > 0 ? '+' : ''}${formatNumber(row.delta, dec)}`}
                          </td>
                          <td className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums ${
                            row.outcome === 'improved' ? 'text-fireline-success' : row.outcome === 'deteriorated' ? 'text-fireline-critical' : 'text-fireline-muted'
                          }`}>
                            {row.improvement_pct === null ? 'N/A' : `${row.improvement_pct > 0 ? '+' : ''}${row.improvement_pct.toFixed(1)}%`}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}>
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

          {/* Computed delta metrics table */}
          <div className="overflow-hidden rounded-xl border border-fireline-border bg-fireline-panel">
            <div className="border-b border-fireline-border px-4 py-3">
              <h3 className="text-sm font-semibold text-fireline-text">
                Strategy results
              </h3>
          {comparison && (() => {
            const baseline = comparison.baseline.metrics.total_burned_area_ha;
            const optimised = comparison.optimised.metrics.total_burned_area_ha;
            if (baseline === null || optimised === null) return null;
            const difference = optimised - baseline;
            return <p className="my-2 text-sm font-medium text-fireline-text">
              Fire-affected area · Baseline {baseline} ha · Optimised {optimised} ha.
              {' '}{difference === 0 ? 'Both strategies affected the same area.'
                : `The optimised run affected ${Math.abs(difference)} ha ${difference > 0 ? 'more' : 'less'}.`}
            </p>;
          })()}
          {comparison && <p className="my-2 text-xs text-fireline-muted">
            Run outcome · Baseline {comparison.baseline.outcome === 'contained' ? 'Contained' : 'Time limit'}
            {' · '}Optimised {comparison.optimised.outcome === 'contained' ? 'Contained' : 'Time limit'}
          </p>}
              <p className="text-[11px] text-fireline-muted">
                Lower-is-better: ((Baseline − Optimised) / Baseline) × 100. Higher-is-better: ((Optimised − Baseline) / Baseline) × 100.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead>
                  <tr className="border-b border-fireline-border bg-fireline-bg/70 text-[11px] uppercase tracking-wider text-fireline-muted">
                    <th className="px-4 py-2.5 font-medium">Metric</th>
                    <th className="px-4 py-2.5 font-medium">Direction</th>
                    <th className="px-4 py-2.5 text-right font-medium">Baseline</th>
                    <th className="px-4 py-2.5 text-right font-medium">Optimised</th>
                    <th className="px-4 py-2.5 text-right font-medium">Delta (Opt − Base)</th>
                    <th className="px-4 py-2.5 text-right font-medium">Improvement %</th>
                    <th className="px-4 py-2.5 text-right font-medium">Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-fireline-border/70">
                  {metricRows.map((row) => {
                    const badge = OUTCOME_BADGE[row.outcome];
                    const Icon = badge.icon;
                    return (
                      <tr key={row.key} className="hover:bg-fireline-bg/40">
                        <td className="px-4 py-3 font-medium text-fireline-text">
                          {row.label}{' '}
                          <span className="font-mono text-[10px] text-fireline-muted">({row.unit})</span>
                        </td>
                        <td className="px-4 py-3 text-[11px] text-fireline-muted">
                          {row.direction === 'lower_is_better' ? 'Lower is better' : 'Higher is better'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-fireline-text tabular-nums">
                          {formatNumber(row.baseline, row.key === 'containment_pct' ? 1 : 0, 'N/A')}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-fireline-text tabular-nums">
                          {formatNumber(row.optimised, row.key === 'containment_pct' ? 1 : 0, 'N/A')}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-fireline-muted tabular-nums">
                          {row.delta === null
                            ? 'N/A'
                            : `${row.delta > 0 ? '+' : ''}${formatNumber(
                                row.delta,
                                row.key === 'containment_pct' ? 1 : 0
                              )}`}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                            row.outcome === 'improved'
                              ? 'text-fireline-success'
                              : row.outcome === 'deteriorated'
                                ? 'text-fireline-critical'
                                : 'text-fireline-muted'
                          }`}
                        >
                          {row.improvement_pct === null
                            ? 'N/A'
                            : `${row.improvement_pct > 0 ? '+' : ''}${row.improvement_pct.toFixed(1)}%`}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                          >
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
        </>
      )}
    </section>
  );
};
