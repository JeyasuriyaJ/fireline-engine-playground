import React from 'react';
import {
  Droplets,
  Flame,
  Layers,
  MapPin,
  Mountain,
  Radar,
  Trees,
  TrendingUp,
} from 'lucide-react';
import {
  CELL_STATE_COLORS,
  CELL_STATE_LABELS,
  type CellCoord,
  type SimulationState,
} from '../../types/simulation';
import { formatNumber } from '../../utils/comparison';

interface CellInspectorProps {
  simulation: SimulationState | null;
  selectedCell: CellCoord | null;
}

export const CellInspector: React.FC<CellInspectorProps> = ({ simulation, selectedCell }) => {
  if (!simulation || !selectedCell) {
    return (
      <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-xl border border-fireline-border bg-fireline-panel p-5 text-center">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-fireline-border bg-fireline-bg text-fireline-muted">
          <MapPin className="h-5 w-5" />
        </div>
        <h3 className="text-sm font-semibold text-fireline-text">Cell Inspector</h3>
        <p className="mt-1 max-w-[230px] text-xs text-fireline-muted">
          Click any cell on the 64×64 simulation grid to inspect state, fire intensity, fuel, risk score, and terrain metrics.
        </p>
      </div>
    );
  }

  const [row, col] = selectedCell;
  const state = simulation.cell_states[row]?.[col];
  const intensity = simulation.fire_intensity[row]?.[col] ?? null;
  const remainingFuel = simulation.remaining_fuel[row]?.[col] ?? null;
  const riskScore = simulation.risk_map?.scores[row]?.[col] ?? null;
  const elevation = simulation.environment.elevation_m[row]?.[col] ?? null;
  const slope = simulation.environment.slope_deg[row]?.[col] ?? null;
  const vegetation = simulation.environment.vegetation_density[row]?.[col] ?? null;
  const moisture = simulation.environment.fuel_moisture[row]?.[col] ?? null;
  const burnable = simulation.environment.burnable_mask[row]?.[col];

  const occupyingAgents = simulation.agents.filter(
    (a) => a.position[0] === row && a.position[1] === col
  );

  const items: Array<{
    label: string;
    value: string;
    icon: React.ComponentType<{ className?: string }>;
    accent?: string;
    barPct?: number;
    barColor?: string;
  }> = [
    {
      label: 'Fire Intensity',
      value: intensity !== null ? formatNumber(intensity, 2) : 'N/A',
      icon: Flame,
      accent: intensity !== null && intensity > 0.5 ? 'text-fireline-fire' : 'text-fireline-text',
      barPct: intensity !== null ? Math.min(100, Math.max(0, intensity * 100)) : undefined,
      barColor: '#FF6B35',
    },
    {
      label: 'Remaining Fuel',
      value: remainingFuel !== null ? `${Math.round(remainingFuel * 100)}%` : 'N/A',
      icon: Layers,
      barPct: remainingFuel !== null ? Math.min(100, Math.max(0, remainingFuel * 100)) : undefined,
      barColor: '#22C55E',
    },
    {
      label: 'Risk Score',
      value: riskScore !== null ? formatNumber(riskScore, 2) : 'N/A',
      icon: Radar,
      accent: riskScore !== null && riskScore >= 0.7 ? 'text-fireline-risk' : 'text-fireline-text',
      barPct: riskScore !== null ? Math.min(100, Math.max(0, riskScore * 100)) : undefined,
      barColor: '#22D3EE',
    },
    {
      label: 'Elevation',
      value: elevation !== null ? `${formatNumber(elevation, 1)} m` : 'N/A',
      icon: Mountain,
    },
    {
      label: 'Slope',
      value: slope !== null ? `${formatNumber(slope, 1)}°` : 'N/A',
      icon: TrendingUp,
    },
    {
      label: 'Vegetation Density',
      value: vegetation !== null ? `${Math.round(vegetation * 100)}%` : 'N/A',
      icon: Trees,
      barPct: vegetation !== null ? Math.min(100, Math.max(0, vegetation * 100)) : undefined,
      barColor: '#245C3F',
    },
    {
      label: 'Fuel Moisture',
      value: moisture !== null ? `${Math.round(moisture * 100)}%` : 'N/A',
      icon: Droplets,
      barPct: moisture !== null ? Math.min(100, Math.max(0, moisture * 100)) : undefined,
      barColor: '#3B82F6',
    },
  ];

  return (
    <div className="rounded-xl border border-fireline-border bg-fireline-panel p-4">
      <div className="flex items-start justify-between gap-2 border-b border-fireline-border pb-3">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-fireline-muted">
            <MapPin className="h-3.5 w-3.5 text-fireline-risk" />
            Cell Inspector
          </div>
          <div className="mt-1 font-mono text-lg font-bold text-fireline-text tabular-nums">
            [{row}, {col}]
          </div>
          <div className="text-[11px] text-fireline-muted">
            100m × 100m (1 ha) · {burnable ? 'Burnable terrain' : 'Non-burnable barrier'}
          </div>
        </div>
        {state !== undefined && (
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-fireline-text"
            style={{ backgroundColor: `${CELL_STATE_COLORS[state]}55` }}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: CELL_STATE_COLORS[state] }}
            />
            {CELL_STATE_LABELS[state]}
          </span>
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2.5">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="rounded-lg border border-fireline-border bg-fireline-bg/75 p-2.5"
            >
              <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wide text-fireline-muted">
                <Icon className="h-3 w-3" />
                <span className="truncate">{item.label}</span>
              </div>
              <div
                className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                  item.accent ?? 'text-fireline-text'
                }`}
              >
                {item.value}
              </div>
              {item.barPct !== undefined && (
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-fireline-secondary">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      width: `${item.barPct}%`,
                      backgroundColor: item.barColor,
                    }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {occupyingAgents.length > 0 && (
        <div className="mt-3 rounded-lg border border-fireline-contain/40 bg-fireline-contain/10 p-2.5 text-xs">
          <div className="font-semibold text-fireline-contain">Agents at this cell</div>
          <div className="mt-1 space-y-1 text-fireline-text">
            {occupyingAgents.map((a) => (
              <div key={a.agent_id} className="flex items-center justify-between font-mono text-[11px]">
                <span>
                  #{a.agent_id} {a.label}
                </span>
                <span className="uppercase text-fireline-muted">{a.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {simulation.risk_map?.definition && (
        <p className="mt-3 rounded-md border border-fireline-border/70 bg-fireline-bg/60 px-2.5 py-2 text-[10px] leading-relaxed text-fireline-muted">
          <strong className="text-fireline-risk">Risk Score Note:</strong>{' '}
          {simulation.risk_map.definition}
        </p>
      )}
    </div>
  );
};
