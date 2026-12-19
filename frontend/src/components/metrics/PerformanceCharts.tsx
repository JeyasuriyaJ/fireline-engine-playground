import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import type { MetricDeltaResult, SimulationHistoryPoint } from '../../types/simulation';

interface PerformanceChartsProps {
  history: SimulationHistoryPoint[];
  comparisonRows?: MetricDeltaResult[];
  isMock?: boolean;
}

const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#0B1210',
  border: '1px solid #2D4D3F',
  borderRadius: '8px',
  fontSize: '12px',
  color: '#F1F5F2',
};

const EmptyChart: React.FC<{ message: string }> = ({ message }) => (
  <div className="flex h-[220px] flex-col items-center justify-center rounded-lg border border-dashed border-fireline-border bg-fireline-bg/50 px-4 text-center">
    <BarChart3 className="mb-2 h-5 w-5 text-fireline-muted/70" />
    <p className="text-xs text-fireline-muted">{message}</p>
  </div>
);

export const PerformanceCharts: React.FC<PerformanceChartsProps> = ({
  history,
  comparisonRows = [],
  isMock = false,
}) => {
  const hasHistory = history.length > 0;
  const barData = comparisonRows
    .filter((r) => r.baseline !== null && r.optimised !== null && r.key !== 'containment_pct')
    .map((r) => ({
      metric:
        r.key === 'travel_distance'
          ? 'Travel (km)'
          : r.key === 'resource_consumption'
            ? 'Resources'
            : r.key === 'containment_time'
              ? 'Time (min)'
              : 'Burned (ha)',
      Baseline: r.key === 'travel_distance' ? Number(((r.baseline ?? 0) / 1000).toFixed(2)) : r.baseline,
      Optimised:
        r.key === 'travel_distance' ? Number(((r.optimised ?? 0) / 1000).toFixed(2)) : r.optimised,
    }));

  return (
    <section aria-label="Simulation Performance Charts" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-fireline-muted">
          Simulation Telemetry & Charts
        </h2>
        <span className="text-[11px] text-fireline-muted">
          {isMock
            ? 'Fixture history (not live benchmark results)'
            : 'History recorded from backend snapshots'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* 1. Burned Area over time */}
        <div className="rounded-xl border border-fireline-border bg-fireline-panel p-4">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-fireline-text">
              Burned Area Over Simulation Time
            </h3>
            <p className="text-[11px] text-fireline-muted">Cumulative hectares affected (ha)</p>
          </div>
          {!hasHistory ? (
            <EmptyChart message="Run or step the simulation to record burned area history." />
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={history} margin={{ top: 6, right: 12, left: 0, bottom: 16 }}>
                  <defs>
                    <linearGradient id="burnedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#EF4444" stopOpacity={0.45} />
                      <stop offset="95%" stopColor="#EF4444" stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#23382F" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="elapsed_minutes"
                    stroke="#94A39A"
                    fontSize={11}
                    label={{ value: 'Elapsed (min)', position: 'insideBottom', offset: -10, fill: '#94A39A', fontSize: 11 }}
                  />
                  <YAxis
                    stroke="#94A39A"
                    fontSize={11}
                    width={46}
                    label={{ value: 'ha', angle: -90, position: 'insideLeft', fill: '#94A39A', fontSize: 11 }}
                  />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Legend verticalAlign="top" height={24} wrapperStyle={{ fontSize: '11px' }} />
                  <Area
                    type="monotone"
                    dataKey="burned_area_ha"
                    name="Burned Area (ha)"
                    stroke="#EF4444"
                    strokeWidth={2}
                    fill="url(#burnedGrad)"
                    connectNulls
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 2. Active Fire Cells over time */}
        <div className="rounded-xl border border-fireline-border bg-fireline-panel p-4">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-fireline-text">
              Active Fire vs Contained Cells
            </h3>
            <p className="text-[11px] text-fireline-muted">
              Grid cell counts (1 cell = 100 m × 100 m = 1 ha)
            </p>
          </div>
          {!hasHistory ? (
            <EmptyChart message="Run or step the simulation to track active burning cells." />
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={history} margin={{ top: 6, right: 12, left: 0, bottom: 16 }}>
                  <CartesianGrid stroke="#23382F" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="elapsed_minutes"
                    stroke="#94A39A"
                    fontSize={11}
                    label={{ value: 'Elapsed (min)', position: 'insideBottom', offset: -10, fill: '#94A39A', fontSize: 11 }}
                  />
                  <YAxis
                    stroke="#94A39A"
                    fontSize={11}
                    width={46}
                    label={{ value: 'Cells', angle: -90, position: 'insideLeft', fill: '#94A39A', fontSize: 11 }}
                  />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Legend verticalAlign="top" height={24} wrapperStyle={{ fontSize: '11px' }} />
                  <Line
                    type="monotone"
                    dataKey="active_fire_cells"
                    name="Active Fire"
                    stroke="#FF6B35"
                    strokeWidth={2}
                    dot={{ r: 2.5 }}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="contained_cells"
                    name="Contained"
                    stroke="#3B82F6"
                    strokeWidth={2}
                    dot={{ r: 2.5 }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 3. Resource Consumption over time */}
        <div className="rounded-xl border border-fireline-border bg-fireline-panel p-4">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-fireline-text">
              Resource Consumption Over Time
            </h3>
            <p className="text-[11px] text-fireline-muted">
              Cumulative firefighting units expended
            </p>
          </div>
          {!hasHistory ? (
            <EmptyChart message="Run or step the simulation to track resource expenditure." />
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={history} margin={{ top: 6, right: 12, left: 0, bottom: 16 }}>
                  <defs>
                    <linearGradient id="resGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#22D3EE" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#22D3EE" stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#23382F" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="elapsed_minutes"
                    stroke="#94A39A"
                    fontSize={11}
                    label={{ value: 'Elapsed (min)', position: 'insideBottom', offset: -10, fill: '#94A39A', fontSize: 11 }}
                  />
                  <YAxis
                    stroke="#94A39A"
                    fontSize={11}
                    width={46}
                    label={{ value: 'Units', angle: -90, position: 'insideLeft', fill: '#94A39A', fontSize: 11 }}
                  />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Legend verticalAlign="top" height={24} wrapperStyle={{ fontSize: '11px' }} />
                  <Area
                    type="monotone"
                    dataKey="resource_consumption"
                    name="Resources Consumed"
                    stroke="#22D3EE"
                    strokeWidth={2}
                    fill="url(#resGrad)"
                    connectNulls
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 4. Baseline vs Optimised comparison chart */}
        <div className="rounded-xl border border-fireline-border bg-fireline-panel p-4">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-fireline-text">
              Baseline vs Optimised Comparison
            </h3>
            <p className="text-[11px] text-fireline-muted">
              Side-by-side outcome metrics (lower is better)
            </p>
          </div>
          {barData.length === 0 ? (
            <EmptyChart message="Run a Baseline vs Optimised comparison in the Comparison tab to populate this chart." />
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} margin={{ top: 6, right: 12, left: 0, bottom: 16 }}>
                  <CartesianGrid stroke="#23382F" strokeDasharray="3 3" />
                  <XAxis dataKey="metric" stroke="#94A39A" fontSize={11} />
                  <YAxis stroke="#94A39A" fontSize={11} width={48} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Legend verticalAlign="top" height={24} wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="Baseline" fill="#FF6B35" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Optimised" fill="#22C55E" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
