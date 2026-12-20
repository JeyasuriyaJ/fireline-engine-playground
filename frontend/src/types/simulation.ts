/**
 * Shared simulation contracts for THE FIRELINE.
 *
 * Grid dimensions: 64 × 64
 * Spatial resolution: 100 m per cell (1 hectare per cell)
 * Simulation interval: 10 minutes per step
 * Coordinate convention: [row, column]
 * Wind direction convention: meteorological (degrees FROM which wind originates)
 *
 * Single source of truth: Member 1's simulation backend.
 * Member 2 provides predictive risk maps & environmental metadata.
 * Member 3 provides agent actions, assignments, statuses & explanations.
 *
 * IMPORTANT: Any fields marked provisional must be verified against
 * Members 1, 2, and 3's finalized API schemas during backend integration.
 */

export const GRID_ROWS = 64;
export const GRID_COLS = 64;
export const CELL_SIZE_M = 100;
export const CELL_AREA_HA = (CELL_SIZE_M * CELL_SIZE_M) / 10_000; // 1 ha
export const STEP_INTERVAL_MINUTES = 10;

export type CellCoord = [number, number];

export const CellState = {
  UNBURNED: 0,
  BURNING: 1,
  BURNED: 2,
  CONTAINED: 3,
  NON_BURNABLE: 4,
} as const;

export type CellStateValue = (typeof CellState)[keyof typeof CellState];

export const CELL_STATE_LABELS: Record<CellStateValue, string> = {
  [CellState.UNBURNED]: 'Unburned',
  [CellState.BURNING]: 'Burning',
  [CellState.BURNED]: 'Burned',
  [CellState.CONTAINED]: 'Contained',
  [CellState.NON_BURNABLE]: 'Non-Burnable',
};

export const CELL_STATE_COLORS: Record<CellStateValue, string> = {
  [CellState.UNBURNED]: '#1E5238',
  [CellState.BURNING]: '#FF6B35',
  [CellState.BURNED]: '#262B28',
  [CellState.CONTAINED]: '#3B82F6',
  [CellState.NON_BURNABLE]: '#4A5550',
};

/**
 * Environmental fields provided by Member 1 / Member 2.
 */
export interface EnvironmentData {
  elevation_m: number[][];
  slope_deg: number[][];
  vegetation_density: number[][]; // 0–1
  fuel_moisture: number[][]; // 0–1
  burnable_mask: boolean[][];
  temperature_c: number;
  humidity_pct: number;
  wind_speed_mps: number;
  /** Meteorological convention: direction FROM which wind originates (0=N, 90=E, 180=S, 270=W). */
  wind_direction_deg: number;
}

/**
 * User-editable weather parameters when configuring a new simulation.
 */
export interface EnvironmentConfig {
  unit_count?: number;
  unit_capacity?: number;
  moisture_override?: number;
  temperature_c: number;
  humidity_pct: number;
  wind_speed_mps: number;
  wind_direction_deg: number;
}

/**
 * Member 2 Integration Space: Predictive Wildfire Risk & Vulnerable Regions.
 * Frontend visualizes these values only — never trains or executes predictive models.
 */
export interface VulnerableRegion {
  id: string;
  label: string;
  center: CellCoord;
  radius_cells: number;
  peak_risk: number; // 0–1
  notes?: string;
}

export interface RiskMapData {
  /** 64 × 64 risk scores in range [0, 1]. */
  scores: number[][];
  /** Provisional metadata describing Member 2's risk score definition. */
  model_name?: string;
  model_version?: string;
  definition?: string;
  generated_at?: string;
  ignition_probability_mean?: number | null;
  vulnerable_regions?: VulnerableRegion[];
}

/**
 * Member 3 Integration Space: Autonomous Firefighting Agent Contracts.
 * Frontend visualizes decisions and explanations returned through the backend.
 */
export type AgentActionType = 'move' | 'suppress' | 'refill' | 'wait';

export interface AgentAction {
  agent_id: number;
  action_type: AgentActionType;
  target: CellCoord;
  resource_amount: number;
  reason: string;
}

export type AgentStatus =
  | 'available'
  | 'moving'
  | 'suppressing'
  | 'refilling'
  | 'cooling_down'
  | 'unavailable';

export interface AgentState {
  agent_id: number;
  label?: string;
  position: CellCoord;
  status: AgentStatus;
  assignment: string | null;
  target: CellCoord | null;
  remaining_resources: number;
  max_resources: number;
  travel_distance_m: number | null;
  last_action?: AgentAction | null;
  route?: CellCoord[];
  cooldown?: number;
  eta_minutes?: number | null;
}

/**
 * Member 1 Integration Space: Simulation Metrics.
 * Backend is the single source of truth; null indicates value unavailable from backend.
 */
export type ContainmentStatus =
  | 'uncontained'
  | 'partial'
  | 'contained'
  | 'monitoring'
  | 'unknown';

export interface SimulationMetrics {
  total_burned_area_ha: number | null;
  active_fire_area_ha: number | null;
  active_fire_cells: number | null;
  burned_cells: number | null;
  contained_cells: number | null;
  elapsed_minutes: number | null;
  containment_status: ContainmentStatus;
  containment_pct: number | null;
  resource_consumption: number | null;
  remaining_resources: number | null;
  agent_travel_distance_m: number | null;
  containment_time_minutes: number | null;
}

export interface SimulationHistoryPoint {
  step: number;
  elapsed_minutes: number;
  burned_area_ha: number | null;
  active_fire_cells: number | null;
  contained_cells: number | null;
  resource_consumption: number | null;
}

export type SimulationLifecycleStatus =
  | 'idle'
  | 'configured'
  | 'running'
  | 'paused'
  | 'completed'
  | 'error';

export type DataSourceMode = 'mock' | 'backend';

export type StrategyType = 'baseline' | 'optimised';

export interface VulnerabilityAsset {
  id: string;
  label: string;
  kind: 'settlement' | 'infrastructure' | 'corridor' | 'station';
  center: CellCoord;
  radius_cells: number;
  weight: number;
}

export interface VulnerabilityLayer {
  category: 'synthetic' | 'historical' | 'organiser';
  label: string;
  description: string;
  weights: number[][];
  assets: VulnerabilityAsset[];
}

export interface SafetyMetrics {
  vulnerable_area_impacted_ha: number;
  vulnerable_area_total_ha: number;
  assets_protected: number;
  assets_total: number;
  vulnerability_weighted_exposure: number;
  firefighter_hazard_exposure: number;
  preventive_wetlines_applied: number;
  reactive_suppressions_applied: number;
  note?: string;
}

export interface SimulationState {
  id: string;
  status: SimulationLifecycleStatus;
  scenario_id: string;
  scenario_name?: string;
  strategy: StrategyType;
  seed: number;
  step: number;
  max_steps?: number;
  elapsed_minutes: number;
  refill_depots?: {position: CellCoord; remaining_stock: number}[];
  outcome?: "running" | "contained" | "time_limit";
  termination_reason?: "fire_inactive_after_intervention" | "natural_burnout" | "safety_limit_reached" | "user_stopped" | null;
  resource_status?: "active" | "depleted_refilling" | "exhausted";
  user_stopped?: boolean;
  fire_front_count?: number;
  cell_states: CellStateValue[][];
  fire_intensity: number[][];
  remaining_fuel: number[][];
  environment: EnvironmentData;
  risk_map: RiskMapData | null;
  agents: AgentState[];
  metrics: SimulationMetrics;
  history: SimulationHistoryPoint[];
  vulnerability_layer?: VulnerabilityLayer | null;
  safety_metrics?: SafetyMetrics | null;
  data_source: DataSourceMode;
  notice?: string;
}

export interface ScenarioPreset {
  id: string;
  name: string;
  description: string;
  terrain_label: string;
  default_seed: number;
  default_environment: EnvironmentConfig;
  default_ignitions: CellCoord[];
  max_steps: number;
  /** Clearly labels mock-only presets vs backend-supplied scenarios. */
  is_mock_fixture?: boolean;
}

export interface CreateSimulationRequest {
  scenario_id: string;
  strategy?: StrategyType;
  seed?: number;
  environment: EnvironmentConfig;
  ignition_points: CellCoord[];
  max_steps?: number;
}

export interface CompareRequest {
  scenario_id: string;
  seed: number;
  environment: EnvironmentConfig;
  ignition_points: CellCoord[];
  max_steps?: number;
}

export interface StrategyComparisonResponse {
  comparison_id: string;
  scenario_id: string;
  scenario_name?: string;
  seed: number;
  environment: EnvironmentConfig;
  ignition_points: CellCoord[];
  total_steps: number;
  baseline: SimulationState;
  optimised: SimulationState;
  /** Optional full step-by-step playback timelines for synchronized replay. */
  baseline_timeline?: SimulationState[];
  optimised_timeline?: SimulationState[];
  data_source: DataSourceMode;
  notice?: string;
}

export type ComparisonOutcome =
  | 'improved'
  | 'deteriorated'
  | 'unchanged'
  | 'not_available';

export interface MetricDeltaResult {
  key: string;
  label: string;
  unit: string;
  baseline: number | null;
  optimised: number | null;
  delta: number | null; // optimised - baseline
  improvement_pct: number | null;
  direction: 'lower_is_better' | 'higher_is_better';
  outcome: ComparisonOutcome;
}

export interface MapOverlayToggles {
  fireIntensity: boolean;
  riskHeatmap: boolean;
  agentMarkers: boolean;
  agentRoutes?: boolean;
  gridLines: boolean;
}

export interface BackendConnectionStatus {
  mode: DataSourceMode;
  baseUrl: string;
  state: 'mock' | 'connected' | 'disconnected' | 'checking' | 'error';
  message: string;
  lastCheckedAt: string | null;
}

export type ActiveNavSection =
  | 'command'
  | 'comparison'
  | 'emergency'
  | 'intelligence'
  | 'analytics';
