import React from 'react';
import { CELL_SIZE_M, GRID_COLS, GRID_ROWS } from '../../types/simulation';

/**
 * Compact schematic orientation compass and grid scale bar inside the viewport.
 * Explicitly represents computational grid units (not real geographic coordinates).
 */
export const MapCompass: React.FC = () => {
  const totalKm = ((GRID_COLS * CELL_SIZE_M) / 1000).toFixed(1);
  return (
    <div className="pointer-events-none hidden items-center gap-2 rounded-md border border-fireline-border bg-fireline-bg/90 px-2 py-1 font-mono text-[10px] text-fireline-muted backdrop-blur-sm md:inline-flex">
      <div className="flex items-center gap-1" title="Schematic grid North">
        <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" aria-hidden="true">
          <polygon points="10,2 14,16 10,13 6,16" fill="#00E5FF" />
        </svg>
        <span className="font-semibold text-fireline-text">N</span>
      </div>
      <span className="text-fireline-border-strong">|</span>
      <span className="tabular-nums">
        {GRID_ROWS}×{GRID_COLS} ({totalKm} km)
      </span>
    </div>
  );
};
