import React, { useEffect, useRef } from 'react';
import {
  CellState,
  GRID_COLS,
  GRID_ROWS,
  type CellCoord,
  type SimulationState,
} from '../../types/simulation';
import { getAgentRouteColor } from './three/coords';

interface MiniMapProps {
  simulation: SimulationState | null;
  selectedCell: CellCoord | null;
  onSelectCoord: (coord: CellCoord) => void;
}

const SIZE = 96;

/**
 * Compact translucent 64×64 tactical mini-map inside the simulation viewport.
 * Clicking pans the 3D camera toward the selected grid sector.
 */
export const MiniMap: React.FC<MiniMapProps> = ({
  simulation,
  selectedCell,
  onSelectCoord,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0B1712';
    ctx.fillRect(0, 0, SIZE, SIZE);
    if (!simulation) return;

    const px = SIZE / GRID_COLS;
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const st = simulation.cell_states[r][c];
        if (st === CellState.BURNING) ctx.fillStyle = '#FF551A';
        else if (st === CellState.BURNED) ctx.fillStyle = '#2B2521';
        else if (st === CellState.CONTAINED) ctx.fillStyle = '#3B82F6';
        else if (st === CellState.NON_BURNABLE) ctx.fillStyle = '#3E5E6B';
        else ctx.fillStyle = '#1E4630';
        ctx.fillRect(c * px, r * px, px + 0.2, px + 0.2);
      }
    }

    for (const a of simulation.agents) {
      const [ar, ac] = a.position;
      ctx.fillStyle = getAgentRouteColor(a);
      ctx.beginPath();
      ctx.arc((ac + 0.5) * px, (ar + 0.5) * px, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#080D0B';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    if (selectedCell) {
      const [sr, sc] = selectedCell;
      const sx = (sc + 0.5) * px;
      const sy = (sr + 0.5) * px;
      ctx.strokeStyle = '#00E5FF';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(sx - 4.5, sy);
      ctx.lineTo(sx + 4.5, sy);
      ctx.moveTo(sx, sy - 4.5);
      ctx.lineTo(sx, sy + 4.5);
      ctx.stroke();
    }
  }, [selectedCell, simulation]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const col = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(((e.clientX - rect.left) / rect.width) * GRID_COLS)));
    const row = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(((e.clientY - rect.top) / rect.height) * GRID_ROWS)));
    onSelectCoord([row, col]);
  };

  return (
    <div
      className="hidden overflow-hidden rounded-lg border border-fireline-border-strong bg-fireline-bg/90 p-1 shadow-lg backdrop-blur-sm sm:block"
      title="Mini-map — click to focus camera on grid sector"
    >
      <div className="mb-0.5 flex items-center justify-between px-0.5 font-mono text-[8px] uppercase tracking-wider text-fireline-muted">
        <span>Mini-Map</span>
        <span className="text-fireline-risk">N↑</span>
      </div>
      <canvas
        ref={canvasRef}
        width={SIZE}
        height={SIZE}
        onClick={handleClick}
        className="block h-[88px] w-[88px] cursor-crosshair rounded border border-fireline-border"
        aria-label="64 by 64 simulation mini-map"
      />
    </div>
  );
};
