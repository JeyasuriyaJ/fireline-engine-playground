import type {
  ComparisonOutcome,
  MetricDeltaResult,
  SafetyMetrics,
  SimulationMetrics,
} from '../types/simulation.ts';

/**
 * Calculates actual relative difference between Baseline and Optimised strategies.
 *
 * For lower-is-better metrics (burned area, containment time, resources consumed, travel distance):
 *   improvement_pct = ((Baseline - Optimised) / Baseline) * 100
 *
 * For higher-is-better metrics (containment percentage, remaining resources):
 *   improvement_pct = ((Optimised - Baseline) / Baseline) * 100
 *
 * Zero-baseline and null/missing values are handled explicitly without fabricating percentages.
 */
export function computeMetricDelta(params: {
  key: string;
  label: string;
  unit: string;
  baseline: number | null | undefined;
  optimised: number | null | undefined;
  direction: 'lower_is_better' | 'higher_is_better';
}): MetricDeltaResult {
  const { key, label, unit, direction } = params;
  const baseline =
    typeof params.baseline === 'number' && Number.isFinite(params.baseline)
      ? params.baseline
      : null;
  const optimised =
    typeof params.optimised === 'number' && Number.isFinite(params.optimised)
      ? params.optimised
      : null;

  if (baseline === null || optimised === null) {
    return {
      key,
      label,
      unit,
      baseline,
      optimised,
      delta: null,
      improvement_pct: null,
      direction,
      outcome: 'not_available',
    };
  }

  const delta = optimised - baseline;
  const epsilon = 1e-9;

  if (Math.abs(delta) <= epsilon) {
    return {
      key,
      label,
      unit,
      baseline,
      optimised,
      delta: 0,
      improvement_pct: 0,
      direction,
      outcome: 'unchanged',
    };
  }

  const rawDiff = direction === 'lower_is_better' ? baseline - optimised : optimised - baseline;
  const outcome: ComparisonOutcome = rawDiff > 0 ? 'improved' : 'deteriorated';

  let improvement_pct: number | null = null;
  if (Math.abs(baseline) > epsilon) {
    improvement_pct = (rawDiff / Math.abs(baseline)) * 100;
  }

  return {
    key,
    label,
    unit,
    baseline,
    optimised,
    delta,
    improvement_pct,
    direction,
    outcome,
  };
}

/**
 * Generates the standard four core comparison rows plus containment % from two metrics snapshots.
 */
export function buildStrategyComparisonMetrics(
  baselineMetrics: SimulationMetrics | null | undefined,
  optimisedMetrics: SimulationMetrics | null | undefined
): MetricDeltaResult[] {
  return [
    computeMetricDelta({
      key: 'remaining_resources', label: 'Onboard water remaining', unit: 'units',
      baseline: baselineMetrics?.remaining_resources, optimised: optimisedMetrics?.remaining_resources,
      direction: 'higher_is_better',
    }),
    computeMetricDelta({
      key: 'burned_area',
      label: 'Fire-affected area',
      unit: 'ha',
      baseline: baselineMetrics?.total_burned_area_ha,
      optimised: optimisedMetrics?.total_burned_area_ha,
      direction: 'lower_is_better',
    }),
    computeMetricDelta({
      key: 'containment_time',
      label: 'Containment Time',
      unit: 'min',
      baseline: baselineMetrics?.containment_time_minutes,
      optimised: optimisedMetrics?.containment_time_minutes,
      direction: 'lower_is_better',
    }),
    computeMetricDelta({
      key: 'resource_consumption',
      label: 'Resource Consumption',
      unit: 'units',
      baseline: baselineMetrics?.resource_consumption,
      optimised: optimisedMetrics?.resource_consumption,
      direction: 'lower_is_better',
    }),
    computeMetricDelta({
      key: 'travel_distance',
      label: 'Agent Travel Distance',
      unit: 'm',
      baseline: baselineMetrics?.agent_travel_distance_m,
      optimised: optimisedMetrics?.agent_travel_distance_m,
      direction: 'lower_is_better',
    }),
    computeMetricDelta({
      key: 'containment_pct',
      label: 'Containment Progress',
      unit: '%',
      baseline: baselineMetrics?.containment_pct,
      optimised: optimisedMetrics?.containment_pct,
      direction: 'higher_is_better',
    }),
  ];
}

export function buildSafetyComparisonMetrics(
  baselineSafety: SafetyMetrics | null | undefined,
  optimisedSafety: SafetyMetrics | null | undefined
): MetricDeltaResult[] {
  if (!baselineSafety && !optimisedSafety) return [];
  const hasAssets = (baselineSafety?.assets_total ?? 0) > 0 || (optimisedSafety?.assets_total ?? 0) > 0;
  const rows: MetricDeltaResult[] = [];
  if (hasAssets) {
    rows.push(
      computeMetricDelta({
        key: 'vulnerable_area_impacted',
        label: 'Vulnerable Area Impacted (Synthetic)',
        unit: 'ha',
        baseline: baselineSafety?.vulnerable_area_impacted_ha,
        optimised: optimisedSafety?.vulnerable_area_impacted_ha,
        direction: 'lower_is_better',
      }),
      computeMetricDelta({
        key: 'assets_protected',
        label: 'Synthetic Assets Protected',
        unit: 'assets',
        baseline: baselineSafety?.assets_protected,
        optimised: optimisedSafety?.assets_protected,
        direction: 'higher_is_better',
      }),
      computeMetricDelta({
        key: 'vulnerability_weighted_exposure',
        label: 'Vulnerability-Weighted Exposure (Synthetic)',
        unit: 'idx',
        baseline: baselineSafety?.vulnerability_weighted_exposure,
        optimised: optimisedSafety?.vulnerability_weighted_exposure,
        direction: 'lower_is_better',
      })
    );
  }
  rows.push(
    computeMetricDelta({
      key: 'firefighter_hazard_exposure',
      label: 'Simulated Firefighter Hazard Exposure',
      unit: 'idx',
      baseline: baselineSafety?.firefighter_hazard_exposure,
      optimised: optimisedSafety?.firefighter_hazard_exposure,
      direction: 'lower_is_better',
    })
  );
  return rows;
}

export function formatCompassDirection(deg: number): string {
  const normalized = ((deg % 360) + 360) % 360;
  const sectors = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const index = Math.round(normalized / 22.5) % 16;
  return sectors[index];
}

export function formatDurationMinutes(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return 'N/A';
  const total = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(total / 60);
  const mins = total % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins.toString().padStart(2, '0')}m`;
}

export function formatNumber(
  value: number | null | undefined,
  decimals = 1,
  fallback = 'N/A'
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return fallback;
  return value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
