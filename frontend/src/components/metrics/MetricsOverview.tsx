import React from 'react';
import {
  Clock,
  Droplets,
  Flame,
  Gauge,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { SimulationMetrics } from '../../types/simulation';
import { formatDurationMinutes, formatNumber } from '../../utils/comparison';

interface MetricsOverviewProps {
  metrics: SimulationMetrics | null;
  activeFirefighters?: number;
  loading?: boolean;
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
    label: 'Standby',
    colorClass: 'border-fireline-border bg-fireline-card text-fireline-muted',
  },
};

export const MetricsOverview: React.FC<MetricsOverviewProps> = ({
  metrics,
  activeFirefighters = 0,
  loading = false,
}) => {
  const statusInfo = CONTAINMENT_BADGES[metrics?.containment_status ?? 'unknown'];

  const cards = [
    {
      label: 'Active Fire Area',
      value: loading ? '…' : formatNumber(metrics?.active_fire_area_ha, 0, '—'),
      unit: 'ha',
      icon: Gauge,
      accent: 'text-fireline-fire',
    },
    {
      label: 'Burned Area',
      value: loading ? '…' : formatNumber(metrics?.total_burned_area_ha, 0, '—'),
      unit: 'ha',
      icon: Flame,
      accent: 'text-fireline-critical',
    },
    {
      label: 'Active Firefighters',
      value: loading ? '…' : String(activeFirefighters),
      unit: 'units',
      icon: Users,
      accent: 'text-fireline-risk',
    },
    {
      label: 'Resources Left',
      value: loading ? '…' : formatNumber(metrics?.remaining_resources, 0, '—'),
      unit: 'units',
      icon: Droplets,
      accent: 'text-fireline-success',
    },
    {
      label: 'Containment Status',
      value: loading ? '…' : statusInfo.label,
      unit: '',
      badge: statusInfo,
      icon: ShieldCheck,
      accent: 'text-fireline-risk',
    },
    {
      label: 'Simulation Time',
      value: loading ? '…' : formatDurationMinutes(metrics?.elapsed_minutes),
      unit: '',
      icon: Clock,
      accent: 'text-fireline-muted',
    },
  ];

  return (
    <section aria-label="Primary Simulation Metrics">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-lg border border-fireline-border bg-fireline-card px-3.5 py-2.5"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="truncate text-[11px] font-medium text-fireline-muted">
                  {card.label}
                </span>
                <Icon className={`h-3.5 w-3.5 shrink-0 ${card.accent}`} />
              </div>
              <div className="mt-1 flex items-baseline gap-1 tabular-nums">
                {card.badge ? (
                  <span
                    className={`mt-0.5 inline-flex rounded border px-2 py-0.5 text-[11px] font-semibold ${card.badge.colorClass}`}
                  >
                    {card.badge.label}
                  </span>
                ) : (
                  <>
                    <span className="text-lg font-bold text-fireline-text">{card.value}</span>
                    {card.unit && card.value !== '—' && card.value !== '…' && (
                      <span className="text-[11px] text-fireline-muted">{card.unit}</span>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
