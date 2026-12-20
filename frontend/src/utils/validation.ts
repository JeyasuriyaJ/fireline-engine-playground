import {
  GRID_COLS,
  GRID_ROWS,
  type AgentState,
  type CellStateValue,
  type EnvironmentData,
  type SimulationMetrics,
  type SimulationState,
  type StrategyComparisonResponse,
} from '../types/simulation.ts';

export class PayloadValidationError extends Error {
  public readonly details: string[];

  constructor(message: string, details: string[] = []) {
    super(message);
    this.name = 'PayloadValidationError';
    this.details = details;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isValidMatrix(
  value: unknown,
  rows = GRID_ROWS,
  cols = GRID_COLS
): value is number[][] {
  if (!Array.isArray(value) || value.length !== rows) return false;
  for (let r = 0; r < rows; r++) {
    const row = value[r];
    if (!Array.isArray(row) || row.length !== cols) return false;
    for (let c = 0; c < cols; c++) {
      if (typeof row[c] !== 'number' || !Number.isFinite(row[c])) return false;
    }
  }
  return true;
}

export function isValidBooleanMatrix(
  value: unknown,
  rows = GRID_ROWS,
  cols = GRID_COLS
): value is boolean[][] {
  if (!Array.isArray(value) || value.length !== rows) return false;
  for (let r = 0; r < rows; r++) {
    const row = value[r];
    if (!Array.isArray(row) || row.length !== cols) return false;
    for (let c = 0; c < cols; c++) {
      if (typeof row[c] !== 'boolean') return false;
    }
  }
  return true;
}

export function isValidCellStateMatrix(value: unknown): value is CellStateValue[][] {
  if (!isValidMatrix(value, GRID_ROWS, GRID_COLS)) return false;
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const v = value[r][c];
      if (!Number.isInteger(v) || v < 0 || v > 4) return false;
    }
  }
  return true;
}

export function isValidCoord(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number' &&
    Number.isInteger(value[0]) &&
    Number.isInteger(value[1]) &&
    value[0] >= 0 &&
    value[0] < GRID_ROWS &&
    value[1] >= 0 &&
    value[1] < GRID_COLS
  );
}

function asNullableNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function validateEnvironmentData(raw: unknown): string[] {
  const errors: string[] = [];
  if (!isRecord(raw)) return ['environment must be an object'];
  if (!isValidMatrix(raw.elevation_m)) errors.push('environment.elevation_m must be a 64x64 number matrix');
  if (!isValidMatrix(raw.slope_deg)) errors.push('environment.slope_deg must be a 64x64 number matrix');
  if (!isValidMatrix(raw.vegetation_density)) {
    errors.push('environment.vegetation_density must be a 64x64 number matrix');
  }
  if (!isValidMatrix(raw.fuel_moisture)) {
    errors.push('environment.fuel_moisture must be a 64x64 number matrix');
  }
  if (!isValidBooleanMatrix(raw.burnable_mask)) {
    errors.push('environment.burnable_mask must be a 64x64 boolean matrix');
  }
  if (typeof raw.temperature_c !== 'number') errors.push('environment.temperature_c must be a number');
  if (typeof raw.humidity_pct !== 'number') errors.push('environment.humidity_pct must be a number');
  if (typeof raw.wind_speed_mps !== 'number') errors.push('environment.wind_speed_mps must be a number');
  if (typeof raw.wind_direction_deg !== 'number') {
    errors.push('environment.wind_direction_deg must be a number');
  }
  return errors;
}

export function normalizeMetrics(raw: unknown): SimulationMetrics {
  const obj = isRecord(raw) ? raw : {};
  const statusRaw = obj.containment_status;
  const containment_status: SimulationMetrics['containment_status'] =
    statusRaw === 'uncontained' ||
    statusRaw === 'partial' ||
    statusRaw === 'contained' ||
    statusRaw === 'monitoring' ||
    statusRaw === 'unknown'
      ? statusRaw
      : 'unknown';

  return {
    total_burned_area_ha: asNullableNumber(obj.total_burned_area_ha),
    active_fire_area_ha: asNullableNumber(obj.active_fire_area_ha),
    active_fire_cells: asNullableNumber(obj.active_fire_cells),
    burned_cells: asNullableNumber(obj.burned_cells),
    contained_cells: asNullableNumber(obj.contained_cells),
    elapsed_minutes: asNullableNumber(obj.elapsed_minutes),
    containment_status,
    containment_pct: asNullableNumber(obj.containment_pct),
    resource_consumption: asNullableNumber(obj.resource_consumption),
    remaining_resources: asNullableNumber(obj.remaining_resources),
    agent_travel_distance_m: asNullableNumber(obj.agent_travel_distance_m),
    containment_time_minutes: asNullableNumber(obj.containment_time_minutes),
  };
}

export function normalizeAgent(raw: unknown): AgentState | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.agent_id !== 'number') return null;
  if (!isValidCoord(raw.position)) return null;

  const validStatuses: AgentState['status'][] = [
    'available',
    'moving',
    'suppressing',
    'refilling',
    'cooling_down',
    'unavailable',
  ];
  const status = validStatuses.includes(raw.status as AgentState['status'])
    ? (raw.status as AgentState['status'])
    : 'unavailable';

  const lastActionRaw = raw.last_action;
  const last_action =
    isRecord(lastActionRaw) &&
    typeof lastActionRaw.agent_id === 'number' &&
    typeof lastActionRaw.action_type === 'string' &&
    isValidCoord(lastActionRaw.target) &&
    typeof lastActionRaw.reason === 'string'
      ? {
          agent_id: lastActionRaw.agent_id,
          action_type: lastActionRaw.action_type as 'move' | 'suppress' | 'refill' | 'wait',
          target: lastActionRaw.target,
          resource_amount: typeof lastActionRaw.resource_amount === 'number' ? lastActionRaw.resource_amount : 0,
          reason: lastActionRaw.reason,
        }
      : null;

  return {
    agent_id: raw.agent_id,
    label: typeof raw.label === 'string' ? raw.label : `Unit ${raw.agent_id}`,
    position: raw.position,
    status,
    assignment: typeof raw.assignment === 'string' ? raw.assignment : null,
    target: isValidCoord(raw.target) ? raw.target : null,
    remaining_resources: typeof raw.remaining_resources === 'number' ? raw.remaining_resources : 0,
    max_resources: typeof raw.max_resources === 'number' && raw.max_resources > 0 ? raw.max_resources : 100,
    travel_distance_m: asNullableNumber(raw.travel_distance_m),
    last_action,
    route: Array.isArray(raw.route) ? raw.route.filter(isValidCoord) : [],
    cooldown: asNullableNumber(raw.cooldown) ?? undefined,
    eta_minutes: asNullableNumber(raw.eta_minutes),
  };
}

/**
 * Validates a simulation snapshot payload from Member 1's FastAPI backend.
 * Throws PayloadValidationError with descriptive details when required grid contracts fail.
 */
export function validateSimulationPayload(
  raw: unknown,
  fallbackSource: 'mock' | 'backend' = 'backend'
): SimulationState {
  if (!isRecord(raw)) {
    throw new PayloadValidationError('Invalid simulation response: expected JSON object.');
  }

  const errors: string[] = [];
  if (typeof raw.step !== 'number' || !Number.isInteger(raw.step) || raw.step < 0) {
    errors.push('step must be a non-negative integer');
  }
  if (typeof raw.elapsed_minutes !== 'number' || !Number.isFinite(raw.elapsed_minutes)) {
    errors.push('elapsed_minutes must be a finite number');
  }
  if (!isValidCellStateMatrix(raw.cell_states)) {
    errors.push('cell_states must be a 64x64 integer matrix with values 0..4');
  }
  if (!isValidMatrix(raw.fire_intensity)) {
    errors.push('fire_intensity must be a 64x64 number matrix');
  }
  if (!isValidMatrix(raw.remaining_fuel)) {
    errors.push('remaining_fuel must be a 64x64 number matrix');
  }
  errors.push(...validateEnvironmentData(raw.environment));

  if (raw.risk_map !== undefined && raw.risk_map !== null) {
    if (!isRecord(raw.risk_map) || !isValidMatrix(raw.risk_map.scores)) {
      errors.push('risk_map.scores must be a 64x64 number matrix when provided');
    }
  }

  if (errors.length > 0) {
    throw new PayloadValidationError(
      'Simulation payload does not match THE FIRELINE 64x64 shared contract.',
      errors
    );
  }

  const agentsRaw = Array.isArray(raw.agents) ? raw.agents : [];
  const agents = agentsRaw
    .map((item) => normalizeAgent(item))
    .filter((item): item is AgentState => item !== null);

  const validLifecycle: SimulationState['status'][] = [
    'idle',
    'configured',
    'running',
    'paused',
    'completed',
    'error',
  ];
  const status = validLifecycle.includes(raw.status as SimulationState['status'])
    ? (raw.status as SimulationState['status'])
    : 'paused';

  const env = raw.environment as unknown as EnvironmentData;
  const riskRaw = isRecord(raw.risk_map) ? raw.risk_map : null;

  return {
    id: typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : 'backend-sim',
    status,
    scenario_id: typeof raw.scenario_id === 'string' ? raw.scenario_id : 'backend-scenario',
    scenario_name: typeof raw.scenario_name === 'string' ? raw.scenario_name : undefined,
    strategy: raw.strategy === 'optimised' ? 'optimised' : 'baseline',
    seed: typeof raw.seed === 'number' ? raw.seed : 0,
    step: raw.step as number,
    max_steps: typeof raw.max_steps === 'number' ? raw.max_steps : undefined,
    elapsed_minutes: raw.elapsed_minutes as number,
    outcome: raw.outcome === 'contained' || raw.outcome === 'time_limit' ? raw.outcome : 'running',
    termination_reason:
      raw.termination_reason === 'fire_inactive_after_intervention' ||
      raw.termination_reason === 'natural_burnout' ||
      raw.termination_reason === 'safety_limit_reached' ||
      raw.termination_reason === 'user_stopped'
        ? raw.termination_reason
        : null,
    resource_status:
      raw.resource_status === 'depleted_refilling' || raw.resource_status === 'exhausted'
        ? raw.resource_status
        : 'active',
    user_stopped: Boolean(raw.user_stopped),
    fire_front_count: typeof raw.fire_front_count === 'number' ? raw.fire_front_count : 0,
    refill_depots: Array.isArray(raw.refill_depots) ? raw.refill_depots.filter(
      depot => isRecord(depot) && isValidCoord(depot.position) && typeof depot.remaining_stock === 'number'
    ) : [],
    cell_states: raw.cell_states as CellStateValue[][],
    fire_intensity: raw.fire_intensity as number[][],
    remaining_fuel: raw.remaining_fuel as number[][],
    environment: env,
    risk_map: riskRaw
      ? {
          scores: riskRaw.scores as number[][],
          model_name: typeof riskRaw.model_name === 'string' ? riskRaw.model_name : undefined,
          model_version:
            typeof riskRaw.model_version === 'string' ? riskRaw.model_version : undefined,
          definition: typeof riskRaw.definition === 'string' ? riskRaw.definition : undefined,
          generated_at: typeof riskRaw.generated_at === 'string' ? riskRaw.generated_at : undefined,
          ignition_probability_mean: asNullableNumber(riskRaw.ignition_probability_mean),
          vulnerable_regions: Array.isArray(riskRaw.vulnerable_regions)
            ? (riskRaw.vulnerable_regions as SimulationState['risk_map'] extends infer R
                ? R extends { vulnerable_regions?: infer V }
                  ? V
                  : never
                : never)
            : undefined,
        }
      : null,
    agents,
    metrics: normalizeMetrics(raw.metrics),
    history: Array.isArray(raw.history) ? (raw.history as SimulationState['history']) : [],
    vulnerability_layer:
      isRecord(raw.vulnerability_layer) && isValidMatrix(raw.vulnerability_layer.weights)
        ? (raw.vulnerability_layer as unknown as SimulationState['vulnerability_layer'])
        : null,
    safety_metrics: isRecord(raw.safety_metrics)
      ? (raw.safety_metrics as unknown as SimulationState['safety_metrics'])
      : null,
    data_source:
      raw.data_source === 'mock' || raw.data_source === 'backend'
        ? raw.data_source
        : fallbackSource,
    notice: typeof raw.notice === 'string' ? raw.notice : undefined,
  };
}

export function validateComparisonPayload(
  raw: unknown,
  fallbackSource: 'mock' | 'backend' = 'backend'
): StrategyComparisonResponse {
  if (!isRecord(raw)) {
    throw new PayloadValidationError('Invalid comparison response: expected JSON object.');
  }
  const baseline = validateSimulationPayload(raw.baseline, fallbackSource);
  const optimised = validateSimulationPayload(raw.optimised, fallbackSource);

  const baseline_timeline = Array.isArray(raw.baseline_timeline)
    ? raw.baseline_timeline.map((s) => validateSimulationPayload(s, fallbackSource))
    : undefined;
  const optimised_timeline = Array.isArray(raw.optimised_timeline)
    ? raw.optimised_timeline.map((s) => validateSimulationPayload(s, fallbackSource))
    : undefined;

  return {
    comparison_id: typeof raw.comparison_id === 'string' ? raw.comparison_id : 'backend-cmp',
    scenario_id: typeof raw.scenario_id === 'string' ? raw.scenario_id : baseline.scenario_id,
    scenario_name: typeof raw.scenario_name === 'string' ? raw.scenario_name : undefined,
    seed: typeof raw.seed === 'number' ? raw.seed : baseline.seed,
    environment: isRecord(raw.environment)
      ? {
          temperature_c: Number(raw.environment.temperature_c ?? baseline.environment.temperature_c),
          humidity_pct: Number(raw.environment.humidity_pct ?? baseline.environment.humidity_pct),
          wind_speed_mps: Number(
            raw.environment.wind_speed_mps ?? baseline.environment.wind_speed_mps
          ),
          wind_direction_deg: Number(
            raw.environment.wind_direction_deg ?? baseline.environment.wind_direction_deg
          ),
        }
      : {
          temperature_c: baseline.environment.temperature_c,
          humidity_pct: baseline.environment.humidity_pct,
          wind_speed_mps: baseline.environment.wind_speed_mps,
          wind_direction_deg: baseline.environment.wind_direction_deg,
        },
    ignition_points: Array.isArray(raw.ignition_points)
      ? raw.ignition_points.filter(isValidCoord)
      : [],
    total_steps:
      typeof raw.total_steps === 'number'
        ? raw.total_steps
        : Math.max(baseline.step, optimised.step),
    baseline,
    optimised,
    baseline_timeline,
    optimised_timeline,
    data_source:
      raw.data_source === 'mock' || raw.data_source === 'backend'
        ? raw.data_source
        : fallbackSource,
    notice: typeof raw.notice === 'string' ? raw.notice : undefined,
  };
}
