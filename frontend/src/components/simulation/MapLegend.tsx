import React from 'react';
import { CELL_STATE_COLORS, CELL_STATE_LABELS, CellState } from '../../types/simulation';

interface MapLegendProps {
  showFireIntensity: boolean;
  showRiskHeatmap: boolean;
  showAgents: boolean;
  compact?: boolean;
}

const STATE_ORDER = [
  CellState.UNBURNED,
  CellState.BURNING,
  CellState.BURNED,
  CellState.CONTAINED,
  CellState.NON_BURNABLE,
] as const;

export const MapLegend: React.FC<MapLegendProps> = ({
  showFireIntensity,
  showRiskHeatmap,
  showAgents,
  compact = false,
}) => {
  return (
    <div
      className={`rounded-lg border border-fireline-border bg-fireline-bg/85 ${
        compact ? 'px-2.5 py-2' : 'px-3.5 py-2.5'
      }`}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-fireline-muted">
        {STATE_ORDER.map((state) => (
          <div key={state} className="inline-flex items-center gap-1.5">
            <span
              className="h-3 w-3 rounded-[3px] border border-white/15"
              style={{ backgroundColor: CELL_STATE_COLORS[state] }}
            />
            <span className="text-fireline-text/90">{CELL_STATE_LABELS[state]}</span>
          </div>
        ))}

        {showFireIntensity && (
          <div className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-10 rounded-full border border-white/15"
              style={{
                background: 'linear-gradient(90deg, #FF6B35 0%, #EF4444 55%, #FDE047 100%)',
              }}
            />
            <span>Intensity</span>
          </div>
        )}

        {showRiskHeatmap && (
          <div className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-10 rounded-full border border-white/15"
              style={{
                background: 'linear-gradient(90deg, rgba(34,211,238,0.2) 0%, #22D3EE 55%, #F59E0B 100%)',
              }}
            />
            <span>Risk (0–1)</span>
          </div>
        )}

        {showAgents && (
          <div className="inline-flex items-center gap-1.5">
            <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full border border-white bg-fireline-contain text-[8px] font-bold text-white">
              #
            </span>
            <span>Agent ID</span>
          </div>
        )}
      </div>
    </div>
  );
};
