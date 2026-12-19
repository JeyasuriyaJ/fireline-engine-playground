import React from 'react';
import {
  Clock,
  Droplets,
  Flame,
  Gauge,
  Package,
  Route,
  ShieldCheck,
} from 'lucide-react';
import type { SimulationMetrics } from '../../types/simulation';
import { formatDurationMinutes, formatNumber } from '../../utils/comparison';

interface MetricsOverviewProps {
  metrics: SimulationMetrics | null;
  loading?: boolean;
  isMock?: boolean;
}

const CONTAINMENT_BADGES: Record<
  SimulationMetrics['containment_status'],
  { label: string; colorClass: string }
> = {
  uncontained: {
    label: 'Uncontained',
    colorClass: 'border-fireline-critical/40 bg-fireline-critical/15 text-fireline-critical',
  },
  partial: {
    label: 'Partial',
    colorClass: 'border-fireline-warning/40 bg-fireline-warning/15 text-fireline-warning',
  },
  contained: {
    label: 'Contained',
    colorClass: 'border-fireline-success/40 bg-fireline-success/15 text-fireline-success',
  },
  monitoring: {
    label: 'Monitoring',
    colorClass: 'border-fireline-risk/40 bg-fireline-risk/15 text-fireline-risk',
  },
  unknown: {
    label: 'Unavailable',
    colorClass: 'border-fireline-border bg-fireline-bg text-fireline-muted',
  },
};

export const MetricsOverview: React.FC<MetricsOverviewProps> = ({
  metrics,
  loading = false,
  isMock = false,
}) => {
  const statusInfo = CONTAINMENT_BADGES[metrics?.containment_status ?? 'unknown'];

  const cards = [
    {
      label: 'Fire-affected area',
      value: loading ? '…' : formatNumber(metrics?.total_burned_area_ha, 0, '—'),
      unit: 'ha',
      sub:
        metrics?.burned_cells !== null && metrics?.burned_cells !== undefined
          ? `${metrics.burned_cells} burned cells (1 ha/cell)`
          : 'Backend metric',
      icon: Flame,
      accent: 'text-fireline-critical',
      ring: 'border-l-fireline-critical',
    },
    {
      label: 'Active Fire Area',
      value: loading ? '…' : formatNumber(metrics?.active_fire_area_ha, 0, '—'),
      unit: 'ha',
      sub:
        metrics?.active_fire_cells !== null && metrics?.active_fire_cells !== undefined
          ? `${metrics.active_fire_cells} active burning cells`
          : 'Backend metric',
      icon: Gauge,
      accent: 'text-fireline-fire',
      ring: 'border-l-fireline-fire',
    },
    {
      label: 'Elapsed Sim Time',
      value: loading ? '…' : formatDurationMinutes(metrics?.elapsed_minutes),
      unit: '',
      sub: '10 min per simulation step',
      icon: Clock,
      accent: 'text-fireline-risk',
      ring: 'border-l-fireline-risk',
    },
    {
      label: 'Containment Status',
      value: loading
        ? '…'
        : metrics?.containment_pct !== null && metrics?.containment_pct !== undefined
          ? `${formatNumber(metrics.containment_pct, 1)}%`
          : statusInfo.label,
      unit: '',
      sub: statusInfo.label,
      badge: statusInfo,
      icon: ShieldCheck,
      accent: 'text-fireline-contain',
      ring: 'border-l-fireline-contain',
    },
    {
      label: 'Suppressant used',
      value: loading ? '…' : formatNumber(metrics?.resource_consumption, 0, '—'),
      unit: 'units',
      sub: 'Cumulative suppressant used',
      icon: Droplets,
      accent: 'text-fireline-warning',
      ring: 'border-l-fireline-warning',
    },
    {
      label: 'Onboard resources',
      value: loading ? '…' : formatNumber(metrics?.remaining_resources, 0, '—'),
      unit: 'units',
      sub: 'Across deployed agents',
      icon: Package,
      accent: 'text-fireline-success',
      ring: 'border-l-fireline-success',
    },
    {
      label: 'Agent Travel Distance',
      value:
        loading
          ? '…'
          : metrics?.agent_travel_distance_m !== null &&
              metrics?.agent_travel_distance_m !== undefined
            ? formatNumber(metrics.agent_travel_distance_m / 1000, 2)
            : '—',
      unit: 'km',
      sub:
        metrics?.agent_travel_distance_m !== null &&
        metrics?.agent_travel_distance_m !== undefined
          ? `${Math.round(metrics.agent_travel_distance_m).toLocaleString()} m total`
          : 'Backend metric',
      icon: Route,
      accent: 'text-fireline-text',
      ring: 'border-l-fireline-forest',
    },
  ];

  return (
    <section aria-label="Live Simulation Metrics">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-fireline-muted">
          Run metrics
        </h2>
        <span className="text-[11px] text-fireline-muted">
          {isMock ? 'Source: Synthetic Mock Fixture' : ''}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={`rounded-lg border border-fireline-border bg-fireline-panel p-3`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-medium text-fireline-muted">{card.label}</span>
                <Icon className={`h-4 w-4 shrink-0 ${card.accent}`} />
              </div>
              <div className="mt-2 flex items-baseline gap-1 tabular-nums">
                <span className="text-xl font-bold text-fireline-text">{card.value}</span>
                {card.unit && card.value !== '—' && card.value !== '…' && (
                  <span className="text-[11px] text-fireline-muted">{card.unit}</span>
                )}
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                {card.badge ? (
                  <span
                    className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${card.badge.colorClass}`}
                  >
                    {card.badge.label}
                  </span>
                ) : (
                  <span className="truncate text-[10px] text-fireline-muted/85">{card.sub}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
