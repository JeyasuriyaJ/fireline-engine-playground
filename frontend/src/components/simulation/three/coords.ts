/**
 * Shared 64x64 simulation-to-3D world coordinate conversion.
 * Adapted from yuvasri0912/Ooty-hacks-3D (53e211c). All backend units render as
 * ground firefighter crews (no unsupported aircraft/drones/trucks).
 */
import {
  GRID_COLS, GRID_ROWS, type AgentState, type CellCoord, type EnvironmentData,
} from '../../../types/simulation';
import { analyzeTerrain, cellHash, type TerrainKind, type TerrainMeta } from './terrainMeta';

export { analyzeTerrain, cellHash, type TerrainKind, type TerrainMeta };

export const WORLD_HALF_SPAN = GRID_COLS / 2;
export const MAX_TERRAIN_HEIGHT = 5.6;
export const SLAB_BASE_Y = -2.2;

export const MOVEMENT_PATH_COLORS = {
  firefighter: '#00E5FF',
  emergency: '#FF9F43',
  refill: '#FACC15',
  completed: '#70DCEB',
} as const;

export function getAgentRouteColor(agent: AgentState): string {
  if (agent.status === 'suppressing' && agent.last_action?.action_type === 'suppress') {
    return MOVEMENT_PATH_COLORS.emergency;
  }
  if (agent.status === 'refilling' || agent.last_action?.action_type === 'refill') {
    return MOVEMENT_PATH_COLORS.refill;
  }
  return MOVEMENT_PATH_COLORS.firefighter;
}

export interface HeightField3D {
  meta: TerrainMeta;
  cellHeights: number[][];
  waterLevelY: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function buildHeightField3D(env: EnvironmentData): HeightField3D {
  const meta = analyzeTerrain(env);
  const cellHeights: number[][] = [];
  let waterSum = 0;
  let waterCount = 0;
  for (let r = 0; r < GRID_ROWS; r++) {
    const hRow: number[] = [];
    for (let c = 0; c < GRID_COLS; c++) {
      const raw = env.elevation_m[r]?.[c] ?? meta.minElev;
      const norm = clamp((raw - meta.minElev) / meta.elevRange, 0, 1);
      const kind = meta.kinds[r][c];
      const carve = kind === 'water' ? -0.45 : kind === 'path' ? -0.08 : 0;
      const y = norm * MAX_TERRAIN_HEIGHT + carve;
      hRow.push(y);
      if (kind === 'water') {
        waterSum += y;
        waterCount++;
      }
    }
    cellHeights.push(hRow);
  }
  const waterLevelY = waterCount > 0 ? waterSum / waterCount + 0.16 : 0.25;
  return { meta, cellHeights, waterLevelY };
}

export function sampleHeightAtXZ(x: number, z: number, heightField: HeightField3D): number {
  const fx = clamp(x + WORLD_HALF_SPAN - 0.5, 0, GRID_COLS - 1);
  const fz = clamp(z + WORLD_HALF_SPAN - 0.5, 0, GRID_ROWS - 1);
  const c0 = Math.floor(fx);
  const r0 = Math.floor(fz);
  const c1 = Math.min(GRID_COLS - 1, c0 + 1);
  const r1 = Math.min(GRID_ROWS - 1, r0 + 1);
  const tx = fx - c0;
  const tz = fz - r0;
  const h00 = heightField.cellHeights[r0][c0];
  const h10 = heightField.cellHeights[r0][c1];
  const h01 = heightField.cellHeights[r1][c0];
  const h11 = heightField.cellHeights[r1][c1];
  const hx0 = h00 + (h10 - h00) * tx;
  const hx1 = h01 + (h11 - h01) * tx;
  return hx0 + (hx1 - hx0) * tz;
}

export function worldToCell(x: number, z: number): CellCoord | null {
  const col = Math.floor(x + WORLD_HALF_SPAN);
  const row = Math.floor(z + WORLD_HALF_SPAN);
  if (row >= 0 && row < GRID_ROWS && col >= 0 && col < GRID_COLS) return [row, col];
  return null;
}

export function riskScoreToRGB(score: number): [number, number, number] {
  const s = clamp(score, 0, 1);
  if (s < 0.3) return [0.13, 0.77, 0.37];
  if (s < 0.55) {
    const t = (s - 0.3) / 0.25;
    return [0.13 + (0.98 - 0.13) * t, 0.77 + (0.8 - 0.77) * t, 0.37 + (0.08 - 0.37) * t];
  }
  if (s < 0.78) {
    const t = (s - 0.55) / 0.23;
    return [0.98 + (0.97 - 0.98) * t, 0.8 + (0.45 - 0.8) * t, 0.08 + (0.09 - 0.08) * t];
  }
  const t = (s - 0.78) / 0.22;
  return [0.97 + (0.94 - 0.97) * t, 0.45 + (0.27 - 0.45) * t, 0.09 + (0.27 - 0.09) * t];
}
