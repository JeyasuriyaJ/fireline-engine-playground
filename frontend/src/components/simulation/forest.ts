import { CellState, type SimulationState } from '../../types/simulation';

const TILE = 12;

/** Cached map layer built exclusively from the current simulator snapshot. */
export function renderForest(snapshot: SimulationState) {
  const layer = document.createElement('canvas');
  layer.width = layer.height = 64 * TILE;
  const ctx = layer.getContext('2d')!;
  const env = snapshot.environment;
  const elevations = env.elevation_m.flat();
  const low = Math.min(...elevations);
  const span = Math.max(1, Math.max(...elevations) - low);
  for (let row = 0; row < 64; row++) {
    for (let col = 0; col < 64; col++) {
      const x = col * TILE, y = row * TILE;
      const state = snapshot.cell_states[row][col];
      const height = (env.elevation_m[row][col] - low) / span;
      const moisture = env.fuel_moisture[row][col];
      const veg = env.vegetation_density[row][col];
      const noise = ((row * 73 + col * 137) % 17) - 8;
      const light = Math.round(8 * height + noise * .4);
      ctx.fillStyle = state === CellState.NON_BURNABLE ? '#3b4850'
        : state === CellState.BURNED ? '#34312b'
        : state === CellState.CONTAINED ? '#234d55'
        : state === CellState.BURNING ? '#663321'
        : `rgb(${27 + light},${57 + light},${38 + light})`;
      ctx.fillRect(x, y, TILE, TILE);
      if (state === CellState.NON_BURNABLE) {
        ctx.fillStyle = '#525f65';
        ctx.fillRect(x + 2, y + 2, 2, 1);
        ctx.fillRect(x + 7, y + 8, 3, 1);
        continue;
      }
      if (state === CellState.CONTAINED) {
        ctx.fillStyle = '#70bdc3';
        ctx.fillRect(x + 1, y + 9, 10, 2);
      }
      if (state === CellState.BURNING || veg < .12) continue;
      const center = x + 6 + noise / 5;
      const dry = moisture < .32;
      ctx.fillStyle = state === CellState.BURNED ? '#231f1b' : '#66563a';
      ctx.fillRect(center - 1, y + 6, 2, 5);
      ctx.fillStyle = state === CellState.BURNED ? '#514539' : dry ? '#8b713d' : '#27533b';
      ctx.beginPath();
      ctx.moveTo(center, y + 1);
      ctx.lineTo(center + 4, y + 8);
      ctx.lineTo(center - 4, y + 8);
      ctx.fill();
      ctx.fillStyle = state === CellState.BURNED ? '#6b5846' : dry ? '#b39a52' : '#447953';
      ctx.fillRect(center - 1, y + 3, 2, 3);
    }
  }
  return layer;
}
