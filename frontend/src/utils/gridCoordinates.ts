import { GRID_COLS, GRID_ROWS, type CellCoord } from '../types/simulation.ts';

export function gridCell(x: number, y: number, originX: number, originY: number, cellSize: number): CellCoord | null {
  const column = Math.floor((x - originX) / cellSize);
  const row = Math.floor((y - originY) / cellSize);
  return row >= 0 && row < GRID_ROWS && column >= 0 && column < GRID_COLS ? [row, column] : null;
}
