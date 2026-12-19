/**
 * Lightweight terrain classification extracted from yuvasri0912/Ooty-hacks-3D
 * (commit e7bc4e8db353ef07b3542ee95f3a63b95f2eba27). Visual-only layer derived
 * strictly from backend `EnvironmentData`.
 */
import { GRID_COLS, GRID_ROWS, type CellCoord, type EnvironmentData } from '../../../types/simulation';

export type TerrainKind = 'forest' | 'dense' | 'rock' | 'water' | 'path';

export interface TerrainMeta {
  kinds: TerrainKind[][];
  minElev: number;
  maxElev: number;
  elevRange: number;
  waterCells: CellCoord[];
}

export function cellHash(r: number, c: number, salt = 0): number {
  let n = Math.imul(r + 13, 374761393) + Math.imul(c + 29, 668265263) + Math.imul(salt + 7, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function analyzeTerrain(env: EnvironmentData): TerrainMeta {
  let minElev = Infinity;
  let maxElev = -Infinity;
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const e = env.elevation_m[r]?.[c] ?? 1200;
      if (e < minElev) minElev = e;
      if (e > maxElev) maxElev = e;
    }
  }
  if (!Number.isFinite(minElev)) minElev = 0;
  if (!Number.isFinite(maxElev)) maxElev = 100;
  const elevRange = Math.max(1, maxElev - minElev);

  const isNB = (r: number, c: number) =>
    r >= 0 && r < GRID_ROWS && c >= 0 && c < GRID_COLS && !env.burnable_mask[r][c];

  const kinds: TerrainKind[][] = [];
  const waterCells: CellCoord[] = [];
  for (let r = 0; r < GRID_ROWS; r++) {
    const kRow: TerrainKind[] = [];
    for (let c = 0; c < GRID_COLS; c++) {
      let kind: TerrainKind;
      if (!env.burnable_mask[r][c]) {
        let nbCount = 0;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if ((dr || dc) && isNB(r + dr, c + dc)) nbCount++;
          }
        }
        const horizPair = isNB(r, c - 1) && isNB(r, c + 1);
        const vertClear = !isNB(r - 1, c) && !isNB(r + 1, c);
        const vertPair = isNB(r - 1, c) && isNB(r + 1, c);
        const horizClear = !isNB(r, c - 1) && !isNB(r, c + 1);
        const slope = env.slope_deg[r]?.[c] ?? 10;
        const moisture = env.fuel_moisture[r]?.[c] ?? 0.5;
        if (nbCount >= 5) {
          kind = 'rock';
        } else if (horizPair && vertClear && c > 0 && c < GRID_COLS - 1 && slope < 34) {
          let run = 0;
          for (let d = -5; d <= 5; d++) {
            const cc = c + d;
            if (cc >= 0 && cc < GRID_COLS && isNB(r, cc) && !isNB(r - 1, cc) && !isNB(r + 1, cc)) run++;
          }
          kind = run >= 8 ? 'path' : 'water';
        } else if (vertPair && horizClear && r > 0 && r < GRID_ROWS - 1 && moisture < 0.6) {
          kind = 'path';
        } else if (moisture >= 0.65 || (nbCount >= 1 && nbCount <= 4)) {
          kind = 'water';
        } else {
          kind = 'rock';
        }
        if (kind === 'water') waterCells.push([r, c]);
      } else {
        const veg = env.vegetation_density[r]?.[c] ?? 0.5;
        const slope = env.slope_deg[r]?.[c] ?? 10;
        if (veg >= 0.62) kind = 'dense';
        else if (slope > 37 && veg < 0.34) kind = 'rock';
        else kind = 'forest';
      }
      kRow.push(kind);
    }
    kinds.push(kRow);
  }
  return { kinds, minElev, maxElev, elevRange, waterCells };
}
