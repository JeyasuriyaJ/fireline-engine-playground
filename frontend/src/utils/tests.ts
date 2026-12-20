import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildStrategyComparisonMetrics,
  computeMetricDelta,
  formatCompassDirection,
  formatDurationMinutes,
} from './comparison.ts';
import {
  isValidCellStateMatrix,
  isValidCoord,
  PayloadValidationError,
  validateSimulationPayload,
} from './validation.ts';
import { GRID_COLS, GRID_ROWS } from '../types/simulation.ts';
import { gridCell } from './gridCoordinates.ts';

it('maps 3D terrain and panned 2D canvas coordinates to the same row and column', () => {
  assert.deepEqual(gridCell(3.5, 1.5, -32, -32, 1), [33, 35]);
  assert.deepEqual(gridCell(37 + 35.5 * 6, -12 + 33.5 * 6, 37, -12, 6), [33, 35]);
  assert.deepEqual(gridCell(-32, -32, -32, -32, 1), [0, 0]);
  assert.equal(gridCell(32, 0, -32, -32, 1), null);
  assert.equal(gridCell(28, -13, 37, -12, 6), null);
});

function makeMatrix<T>(fill: T): T[][] {
  return Array.from({ length: GRID_ROWS }, () => Array.from({ length: GRID_COLS }, () => fill));
}

describe('computeMetricDelta', () => {
  it('computes lower-is-better improvement accurately', () => {
    const res = computeMetricDelta({
      key: 'burned',
      label: 'Burned Area',
      unit: 'ha',
      baseline: 100,
      optimised: 70,
      direction: 'lower_is_better',
    });
    assert.equal(res.outcome, 'improved');
    assert.equal(res.delta, -30);
    assert.equal(res.improvement_pct, 30);
  });

  it('detects deteriorated lower-is-better metrics honestly', () => {
    const res = computeMetricDelta({
      key: 'resources',
      label: 'Resource Consumption',
      unit: 'units',
      baseline: 80,
      optimised: 100,
      direction: 'lower_is_better',
    });
    assert.equal(res.outcome, 'deteriorated');
    assert.equal(res.delta, 20);
    assert.equal(res.improvement_pct, -25);
  });

  it('computes higher-is-better improvement accurately', () => {
    const res = computeMetricDelta({
      key: 'containment',
      label: 'Containment',
      unit: '%',
      baseline: 40,
      optimised: 60,
      direction: 'higher_is_better',
    });
    assert.equal(res.outcome, 'improved');
    assert.equal(res.delta, 20);
    assert.equal(res.improvement_pct, 50);
  });

  it('handles zero baseline without NaN or Infinity', () => {
    const res = computeMetricDelta({
      key: 'zero',
      label: 'Zero Base',
      unit: 'ha',
      baseline: 0,
      optimised: 10,
      direction: 'lower_is_better',
    });
    assert.equal(res.outcome, 'deteriorated');
    assert.equal(res.improvement_pct, null);
  });

  it('handles equal zero values as unchanged', () => {
    const res = computeMetricDelta({
      key: 'zero_eq',
      label: 'Zero Equal',
      unit: 'ha',
      baseline: 0,
      optimised: 0,
      direction: 'lower_is_better',
    });
    assert.equal(res.outcome, 'unchanged');
    assert.equal(res.improvement_pct, 0);
  });

  it('handles null/missing values as not_available', () => {
    const res = computeMetricDelta({
      key: 'missing',
      label: 'Missing',
      unit: 'min',
      baseline: 120,
      optimised: null,
      direction: 'lower_is_better',
    });
    assert.equal(res.outcome, 'not_available');
    assert.equal(res.delta, null);
    assert.equal(res.improvement_pct, null);
  });
});

describe('buildStrategyComparisonMetrics', () => {
  it('returns all six comparison entries with null safety', () => {
    const rows = buildStrategyComparisonMetrics(null, null);
    assert.equal(rows.length, 6);
    assert.equal(rows[0].key, 'remaining_resources');
    assert.ok(rows.every((r) => r.outcome === 'not_available'));
  });
});

describe('formatting helpers', () => {
  it('formats compass directions using meteorological degrees', () => {
    assert.equal(formatCompassDirection(0), 'N');
    assert.equal(formatCompassDirection(90), 'E');
    assert.equal(formatCompassDirection(180), 'S');
    assert.equal(formatCompassDirection(270), 'W');
    assert.equal(formatCompassDirection(360), 'N');
  });

  it('formats elapsed minutes cleanly', () => {
    assert.equal(formatDurationMinutes(0), '0m');
    assert.equal(formatDurationMinutes(50), '50m');
    assert.equal(formatDurationMinutes(130), '2h 10m');
    assert.equal(formatDurationMinutes(null), 'N/A');
  });
});

describe('validation helpers', () => {
  it('validates coordinates inside 64x64 grid bounds', () => {
    assert.equal(isValidCoord([0, 0]), true);
    assert.equal(isValidCoord([63, 63]), true);
    assert.equal(isValidCoord([64, 0]), false);
    assert.equal(isValidCoord([-1, 5]), false);
    assert.equal(isValidCoord([1.5, 2]), false);
  });

  it('rejects invalid cell state values outside 0..4', () => {
    const bad = makeMatrix(0);
    bad[10][12] = 9;
    assert.equal(isValidCellStateMatrix(bad), false);
  });

  it('validates a compliant 64x64 simulation payload', () => {
    const payload = {
      id: 'sim-1',
      status: 'paused',
      scenario_id: 'sc-1',
      step: 2,
      elapsed_minutes: 20,
      cell_states: makeMatrix(0),
      fire_intensity: makeMatrix(0),
      remaining_fuel: makeMatrix(0.7),
      environment: {
        elevation_m: makeMatrix(1500),
        slope_deg: makeMatrix(10),
        vegetation_density: makeMatrix(0.8),
        fuel_moisture: makeMatrix(0.25),
        burnable_mask: makeMatrix(true),
        temperature_c: 32,
        humidity_pct: 25,
        wind_speed_mps: 8,
        wind_direction_deg: 240,
      },
      agents: [],
      metrics: {
        total_burned_area_ha: 12,
        active_fire_area_ha: 4,
        containment_status: 'uncontained',
      },
    };
    const parsed = validateSimulationPayload(payload, 'backend');
    assert.equal(parsed.id, 'sim-1');
    assert.equal(parsed.step, 2);
    assert.equal(parsed.metrics.total_burned_area_ha, 12);
    assert.equal(parsed.metrics.remaining_resources, null);
  });

  it('throws PayloadValidationError for wrong grid dimensions', () => {
    assert.throws(
      () =>
        validateSimulationPayload({
          step: 0,
          elapsed_minutes: 0,
          cell_states: [[0]],
          fire_intensity: [[0]],
          remaining_fuel: [[1]],
          environment: {},
        }),
      PayloadValidationError
    );
  });
});
