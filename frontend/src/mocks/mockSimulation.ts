/**
 * MOCK FIXTURE MODULE — UI DEMONSTRATION ONLY.
 *
 * IMPORTANT BOUNDARY NOTICE:
 * - This file does NOT implement Member 1's physics-based wildfire propagation engine.
 * - This file does NOT implement Member 2's predictive AI risk modeling.
 * - This file does NOT implement Member 3's autonomous agent optimization or pathfinding.
 *
 * It provides deterministic, synthetic UI fixture snapshots so the dashboard,
 * 64x64 Canvas map, overlays, controls, metrics, agent monitor, charts, and
 * synchronized strategy comparison view can be demonstrated before the backend is ready.
 *
 * All data returned from this module is explicitly tagged `data_source: "mock"`.
 */

import {
  CELL_AREA_HA,
  CellState,
  GRID_COLS,
  GRID_ROWS,
  STEP_INTERVAL_MINUTES,
  type AgentState,
  type CellCoord,
  type CellStateValue,
  type CompareRequest,
  type CreateSimulationRequest,
  type EnvironmentData,
  type RiskMapData,
  type ScenarioPreset,
  type SimulationHistoryPoint,
  type SimulationMetrics,
  type SimulationState,
  type StrategyComparisonResponse,
  type StrategyType,
} from '../types/simulation';

export const MOCK_SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: 'ridge-corridor-fixture',
    name: 'Ridge Timber Corridor (Mock Fixture)',
    description:
      'Synthetic UI fixture depicting an elevated timber ridge with two river/road breaks and scripted unit patrols.',
    terrain_label: 'Synthetic Ridge & Creek',
    default_seed: 2026,
    default_environment: {
      temperature_c: 34,
      humidity_pct: 22,
      wind_speed_mps: 9.5,
      wind_direction_deg: 245,
    },
    default_ignitions: [[34, 24]],
    max_steps: 24,
    is_mock_fixture: true,
  },
  {
    id: 'valley-gust-fixture',
    name: 'High-Wind Valley (Mock Fixture)',
    description:
      'Synthetic UI fixture demonstrating stronger directional elongation markers and dual ignition coordinates.',
    terrain_label: 'Synthetic Basin & Escarpment',
    default_seed: 4088,
    default_environment: {
      temperature_c: 39,
      humidity_pct: 14,
      wind_speed_mps: 14.0,
      wind_direction_deg: 300,
    },
    default_ignitions: [
      [22, 18],
      [42, 30],
    ],
    max_steps: 24,
    is_mock_fixture: true,
  },
  {
    id: 'buffer-edge-fixture',
    name: 'Buffer Trade-off Check (Mock Fixture)',
    description:
      'Synthetic edge-case fixture where resource usage is higher in the right panel to verify honest comparison delta signs.',
    terrain_label: 'Synthetic Coastal Buffer',
    default_seed: 1094,
    default_environment: {
      temperature_c: 29,
      humidity_pct: 38,
      wind_speed_mps: 5.5,
      wind_direction_deg: 135,
    },
    default_ignitions: [[30, 32]],
    max_steps: 18,
    is_mock_fixture: true,
  },
];

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

interface FixtureSession {
  id: string;
  request: CreateSimulationRequest;
  step: number;
  maxSteps: number;
  history: SimulationHistoryPoint[];
  environment: EnvironmentData;
  riskMap: RiskMapData;
}

const mockSessions = new Map<string, FixtureSession>();
let sessionCounter = 1;

/**
 * Generates deterministic synthetic terrain arrays strictly for Canvas visualization.
 */
function buildMockEnvironment(
  scenarioId: string,
  config: CreateSimulationRequest['environment'],
  seed: number
): EnvironmentData {
  const rand = createSeededRandom(seed + 17);
  const elevation_m: number[][] = [];
  const slope_deg: number[][] = [];
  const vegetation_density: number[][] = [];
  const fuel_moisture: number[][] = [];
  const burnable_mask: boolean[][] = [];

  for (let r = 0; r < GRID_ROWS; r++) {
    const eRow: number[] = [];
    const sRow: number[] = [];
    const vRow: number[] = [];
    const mRow: number[] = [];
    const bRow: boolean[] = [];

    for (let c = 0; c < GRID_COLS; c++) {
      const ridge =
        Math.sin(r * 0.11 + (scenarioId === 'valley-gust-fixture' ? 1.1 : 0)) * 180 +
        Math.cos(c * 0.09) * 140 +
        Math.sin((r + c) * 0.06) * 110;
      const baseElev = 1450 + ridge + (rand() - 0.5) * 28;
      const elev = Math.round(clamp(baseElev, 950, 2250) * 10) / 10;

      const slope = clamp(Math.abs(Math.cos(r * 0.14) * 18 + Math.sin(c * 0.12) * 14) + rand() * 5, 1, 46);

      // Deterministic non-burnable corridor (mock creek / granite ridge)
      const isRiver =
        scenarioId !== 'valley-gust-fixture'
          ? Math.abs(c - (42 + Math.round(Math.sin(r * 0.12) * 5))) <= 0.7
          : Math.abs(r - (12 + Math.round(Math.cos(c * 0.1) * 2))) <= 0.7;
      const isRockOutcrop = (r - 14) ** 2 + (c - 49) ** 2 < 18;
      const isRoad = r === 50 && c >= 8 && c <= 56;
      const nonBurnable = isRiver || isRockOutcrop || isRoad;

      const veg = nonBurnable
        ? 0
        : clamp(0.55 + Math.sin(r * 0.17) * 0.22 + Math.cos(c * 0.13) * 0.18 + (rand() - 0.5) * 0.1, 0.18, 0.98);
      const moistureBase = clamp(config.humidity_pct / 100, 0.08, 0.75);
      const moisture = nonBurnable
        ? 0.95
        : clamp(moistureBase + (isRiver ? 0.25 : 0) + Math.sin((r - c) * 0.08) * 0.09 + (rand() - 0.5) * 0.06, 0.08, 0.85);

      eRow.push(elev);
      sRow.push(Math.round(slope * 10) / 10);
      vRow.push(Math.round(veg * 100) / 100);
      mRow.push(Math.round(moisture * 100) / 100);
      bRow.push(!nonBurnable);
    }

    elevation_m.push(eRow);
    slope_deg.push(sRow);
    vegetation_density.push(vRow);
    fuel_moisture.push(mRow);
    burnable_mask.push(bRow);
  }

  return {
    elevation_m,
    slope_deg,
    vegetation_density,
    fuel_moisture,
    burnable_mask,
    temperature_c: config.temperature_c,
    humidity_pct: config.humidity_pct,
    wind_speed_mps: config.wind_speed_mps,
    wind_direction_deg: config.wind_direction_deg,
  };
}

/**
 * Generates a static placeholder risk heatmap strictly to preview Member 2's overlay slot.
 */
function buildMockRiskMap(env: EnvironmentData, ignitions: CellCoord[]): RiskMapData {
  const scores: number[][] = [];
  let sum = 0;
  let count = 0;

  // Meteorological wind direction FROM -> push vector TOWARDS (windDir + 180)
  const toRad = (((env.wind_direction_deg + 180) % 360) * Math.PI) / 180;
  const wx = Math.sin(toRad);
  const wy = -Math.cos(toRad);

  for (let r = 0; r < GRID_ROWS; r++) {
    const row: number[] = [];
    for (let c = 0; c < GRID_COLS; c++) {
      if (!env.burnable_mask[r][c]) {
        row.push(0);
        continue;
      }
      const veg = env.vegetation_density[r][c];
      const dry = 1 - env.fuel_moisture[r][c];
      let prox = 0;
      for (const [ir, ic] of ignitions) {
        const dr = r - ir;
        const dc = c - ic;
        const dist = Math.hypot(dr, dc);
        const downwind = (dc * wx + dr * wy) / Math.max(dist, 1);
        const directionalBoost = downwind > 0 ? 1 + downwind * 0.45 : 0.78;
        prox = Math.max(prox, Math.exp(-(dist * dist) / (2 * 13 * 13)) * directionalBoost);
      }
      const score = clamp(veg * 0.36 + dry * 0.34 + prox * 0.48, 0.05, 0.99);
      const rounded = Math.round(score * 100) / 100;
      row.push(rounded);
      sum += rounded;
      count++;
    }
    scores.push(row);
  }

  return {
    scores,
    model_name: 'MOCK_RISK_PLACEHOLDER',
    model_version: '0.0-fixture',
    definition:
      'Synthetic UI placeholder matrix (0–1) previewing Member 2 predictive risk heatmap slot. Not generated by a trained AI model.',
    generated_at: new Date(2026, 11, 19, 12, 0, 0).toISOString(),
    ignition_probability_mean: count > 0 ? Math.round((sum / count) * 100) / 100 : null,
    vulnerable_regions: [
      {
        id: 'mock-zone-1',
        label: 'Sector Alpha Ridge (Fixture)',
        center: ignitions[0] ?? [32, 24],
        radius_cells: 9,
        peak_risk: 0.92,
        notes: 'Illustrative placeholder region pending Member 2 output.',
      },
      {
        id: 'mock-zone-2',
        label: 'Downwind Slope Corridor (Fixture)',
        center: [
          clamp((ignitions[0]?.[0] ?? 32) + Math.round(wy * 8), 4, GRID_ROWS - 5),
          clamp((ignitions[0]?.[1] ?? 24) + Math.round(wx * 8), 4, GRID_COLS - 5),
        ],
        radius_cells: 7,
        peak_risk: 0.81,
        notes: 'Illustrative placeholder region pending Member 2 output.',
      },
    ],
  };
}

/**
 * Generates deterministic scripted frame snapshots.
 * NOTE: Uses simple geometric contour masks purely for UI playback demonstration —
 * NOT a physics-based fire spread simulation.
 */
function buildFrameSnapshot(
  session: FixtureSession,
  stepOverride?: number,
  strategyOverride?: StrategyType
): SimulationState {
  const step = stepOverride ?? session.step;
  const strategy: StrategyType = strategyOverride ?? session.request.strategy ?? 'baseline';
  const scenarioId = session.request.scenario_id;
  const seed = session.request.seed ?? 2026;
  const env = session.environment;
  const ignitions =
    session.request.ignition_points.length > 0 ? session.request.ignition_points : [[32, 24]];

  // Directional offset derived from meteorological wind angle (purely visual fixture mask)
  const toRad = (((env.wind_direction_deg + 180) % 360) * Math.PI) / 180;
  const wx = Math.sin(toRad);
  const wy = -Math.cos(toRad);

  const windFactor = 0.7 + env.wind_speed_mps / 18;
  const isEdgeTradeoff = scenarioId === 'buffer-edge-fixture';
  const growthScale = strategy === 'optimised' ? (isEdgeTradeoff ? 0.91 : 0.68) : 1.0;

  const cell_states: CellStateValue[][] = [];
  const fire_intensity: number[][] = [];
  const remaining_fuel: number[][] = [];

  let activeCells = 0;
  let burnedCells = 0;
  let containedCells = 0;

  for (let r = 0; r < GRID_ROWS; r++) {
    const csRow: CellStateValue[] = [];
    const fiRow: number[] = [];
    const rfRow: number[] = [];

    for (let c = 0; c < GRID_COLS; c++) {
      if (!env.burnable_mask[r][c]) {
        csRow.push(CellState.NON_BURNABLE);
        fiRow.push(0);
        rfRow.push(0);
        continue;
      }

      const noise =
        Math.sin(r * 0.43 + seed * 0.1) * 0.35 +
        Math.cos(c * 0.39 - seed * 0.07) * 0.35;

      let minNormDist = Infinity;

      for (const [ir, ic] of ignitions) {
        const dr = r - ir;
        const dc = c - ic;
        const projAlong = dc * wx + dr * wy;
        const projCross = -dc * wy + dr * wx;

        // Visual ellipse elongated downwind
        const frontRadius = Math.max(0.8, (1.0 + step * 0.92 * windFactor) * growthScale);
        const backRadius = Math.max(0.8, (0.9 + step * 0.46) * growthScale);
        const sideRadius = Math.max(0.8, (0.95 + step * 0.58) * growthScale);
        const rx = projAlong >= 0 ? frontRadius : backRadius;
        const ry = sideRadius;
        const normDist = Math.hypot(projAlong / rx, projCross / ry) + noise * 0.08;

        if (normDist < minNormDist) minNormDist = normDist;
      }

      let state: CellStateValue = CellState.UNBURNED;
      let intensity = 0;
      let fuel = env.vegetation_density[r][c];

      if (step === 0) {
        const isSeedCell = ignitions.some(([ir, ic]) => Math.hypot(r - ir, c - ic) <= 1.2);
        if (isSeedCell) {
          state = CellState.BURNING;
          intensity = 0.85;
          fuel = Math.max(0.15, fuel * 0.85);
        }
      } else if (minNormDist <= 1.0) {
        const containedWindow =
          strategy === 'optimised'
            ? step >= 6 && minNormDist >= 0.78 && minNormDist <= 1.0
            : step >= 11 && minNormDist >= 0.86 && minNormDist <= 1.0;

        const fireFaded =
          strategy === 'optimised'
            ? step >= 16 && minNormDist < 0.88
            : step >= 22 && minNormDist < 0.7;

        if (containedWindow) {
          state = CellState.CONTAINED;
          intensity = 0.08;
          fuel = Math.max(0.05, fuel * 0.32);
        } else if (minNormDist >= 0.68 && !fireFaded) {
          state = CellState.BURNING;
          intensity = clamp(0.96 - (1 - minNormDist) * 0.55 + (env.wind_speed_mps / 40), 0.25, 1.0);
          fuel = Math.max(0.05, fuel * (0.45 + (1 - minNormDist) * 0.3));
        } else {
          state = CellState.BURNED;
          intensity = 0;
          fuel = 0;
        }
      }

      if (state === CellState.BURNING) activeCells++;
      if (state === CellState.BURNED) burnedCells++;
      if (state === CellState.CONTAINED) containedCells++;

      csRow.push(state);
      fiRow.push(Math.round(intensity * 100) / 100);
      rfRow.push(Math.round(fuel * 100) / 100);
    }

    cell_states.push(csRow);
    fire_intensity.push(fiRow);
    remaining_fuel.push(rfRow);
  }

  // Scripted unit markers strictly previewing Member 3's visualization contract
  const primary = ignitions[0];
  const agentSpecs = [
    { id: 1, label: 'Engine 01', angleDeg: 25, role: 'Flank Line Alpha' },
    { id: 2, label: 'Hotshot 02', angleDeg: 110, role: 'Head Containment' },
    { id: 3, label: 'Air Tanker 03', angleDeg: 205, role: 'Downwind Drop Zone' },
    { id: 4, label: 'Drone 04', angleDeg: 300, role: 'Perimeter Recon' },
  ];

  const baseDist = strategy === 'optimised' ? 4.2 + step * 0.36 : 5.8 + step * 0.48;
  let totalResourcesUsed = 0;
  let totalRemainingResources = 0;
  let totalTravelM = 0;

  const agents: AgentState[] = agentSpecs.map((spec, idx) => {
    const rad = ((spec.angleDeg + step * (strategy === 'optimised' ? 6 : 3)) * Math.PI) / 180;
    const rPos = Math.round(clamp(primary[0] + Math.sin(rad) * (baseDist + (idx % 2) * 1.6), 2, GRID_ROWS - 3));
    const cPos = Math.round(clamp(primary[1] + Math.cos(rad) * (baseDist + (idx % 2) * 1.6), 2, GRID_COLS - 3));
    const targetR = Math.round(clamp(primary[0] + Math.sin(rad) * Math.max(1.5, baseDist - 1.5), 1, GRID_ROWS - 2));
    const targetC = Math.round(clamp(primary[1] + Math.cos(rad) * Math.max(1.5, baseDist - 1.5), 1, GRID_COLS - 2));

    const maxRes = spec.id === 3 ? 250 : spec.id === 4 ? 100 : 180;
    const burnRate =
      strategy === 'optimised'
        ? isEdgeTradeoff
          ? 7.8
          : 4.8
        : 6.4;
    const used = step === 0 ? 0 : Math.min(maxRes, Math.round(step * burnRate * (spec.id === 4 ? 0.35 : 1)));
    const remaining = Math.max(0, maxRes - used);

    let status: AgentState['status'] = 'available';
    let actionType: 'move' | 'suppress' | 'refill' | 'wait' = 'wait';
    let reason = 'Standing by at staging sector (mock fixture).';

    if (step > 0 && activeCells === 0) {
      status = 'cooling_down';
      actionType = 'wait';
      reason = 'Mock fixture perimeter stabilized; holding watch.';
    } else if (step > 0) {
      if (remaining <= maxRes * 0.18 && spec.id !== 4) {
        status = 'refilling';
        actionType = 'refill';
        reason = 'Low tank level — scripted refill return (mock fixture).';
      } else if (spec.id === 4) {
        status = 'moving';
        actionType = 'move';
        reason = 'Scripted perimeter telemetry sweep (mock fixture).';
      } else if (step % 3 === 1 && strategy === 'baseline') {
        status = 'moving';
        actionType = 'move';
        reason = 'Scripted baseline repositioning along flank (mock fixture).';
      } else {
        status = 'suppressing';
        actionType = 'suppress';
        reason =
          strategy === 'optimised'
            ? 'Scripted coordinated suppression line fixture (pending Member 3 AI).'
            : 'Scripted baseline suppression assignment fixture.';
      }
    }

    const travelM = Math.round(
      step *
        (strategy === 'optimised' ? (isEdgeTradeoff ? 420 : 290) : 410) *
        (1 + idx * 0.12)
    );

    totalResourcesUsed += used;
    totalRemainingResources += remaining;
    totalTravelM += travelM;

    return {
      agent_id: spec.id,
      label: spec.label,
      position: [rPos, cPos],
      status,
      assignment: step === 0 ? 'Staging' : spec.role,
      target: [targetR, targetC],
      remaining_resources: remaining,
      max_resources: maxRes,
      travel_distance_m: travelM,
      last_action: {
        agent_id: spec.id,
        action_type: actionType,
        target: [targetR, targetC],
        resource_amount: actionType === 'suppress' ? Math.round(burnRate * 2) : 0,
        reason,
      },
    };
  });

  const elapsedMinutes = step * STEP_INTERVAL_MINUTES;
  const totalBurnedHa = (burnedCells + activeCells) * CELL_AREA_HA;
  const perimeterTotal = activeCells + containedCells;
  const containmentPct =
    step === 0
      ? 0
      : perimeterTotal > 0
        ? Math.min(100, Math.round((containedCells / perimeterTotal) * 1000) / 10)
        : 100;

  let containmentStatus: SimulationMetrics['containment_status'] = 'monitoring';
  if (activeCells > 0 && containedCells === 0) containmentStatus = 'uncontained';
  else if (activeCells > 0 && containedCells > 0) containmentStatus = 'partial';
  else if (activeCells === 0 && (burnedCells > 0 || containedCells > 0)) containmentStatus = 'contained';

  const completedStep = step >= session.maxSteps || (step >= 10 && activeCells === 0);

  const metrics: SimulationMetrics = {
    total_burned_area_ha: totalBurnedHa,
    active_fire_area_ha: activeCells * CELL_AREA_HA,
    active_fire_cells: activeCells,
    burned_cells: burnedCells,
    contained_cells: containedCells,
    elapsed_minutes: elapsedMinutes,
    containment_status: containmentStatus,
    containment_pct: containmentPct,
    resource_consumption: totalResourcesUsed,
    remaining_resources: totalRemainingResources,
    agent_travel_distance_m: totalTravelM,
    containment_time_minutes:
      containmentStatus === 'contained' || step >= session.maxSteps
        ? elapsedMinutes
        : null,
  };

  const scenario = MOCK_SCENARIO_PRESETS.find((s) => s.id === scenarioId);

  return {
    id: session.id,
    status: completedStep ? 'completed' : step === 0 ? 'configured' : 'paused',
    scenario_id: scenarioId,
    scenario_name: scenario?.name ?? 'Mock Fixture Scenario',
    strategy,
    seed: session.request.seed ?? 2026,
    step,
    max_steps: session.maxSteps,
    elapsed_minutes: elapsedMinutes,
    cell_states,
    fire_intensity,
    remaining_fuel,
    environment: env,
    risk_map: session.riskMap,
    agents,
    metrics,
    history: [...session.history],
    data_source: 'mock',
    notice:
      'MOCK MODE: Displaying deterministic synthetic UI fixture data — NOT live fire physics, AI risk predictions, or autonomous agent optimisation.',
  };
}

function appendHistoryPoint(session: FixtureSession, snap: SimulationState): void {
  const existing = session.history.find((h) => h.step === snap.step);
  if (existing) return;
  session.history.push({
    step: snap.step,
    elapsed_minutes: snap.elapsed_minutes,
    burned_area_ha: snap.metrics.total_burned_area_ha,
    active_fire_cells: snap.metrics.active_fire_cells,
    contained_cells: snap.metrics.contained_cells,
    resource_consumption: snap.metrics.resource_consumption,
  });
}

export function mockCreateSimulation(request: CreateSimulationRequest): SimulationState {
  const preset = MOCK_SCENARIO_PRESETS.find((p) => p.id === request.scenario_id);
  const id = `mock-sim-${sessionCounter++}`;
  const seed = request.seed ?? preset?.default_seed ?? 2026;
  const maxSteps = request.max_steps ?? preset?.max_steps ?? 24;
  const environment = buildMockEnvironment(request.scenario_id, request.environment, seed);
  const riskMap = buildMockRiskMap(environment, request.ignition_points);

  const session: FixtureSession = {
    id,
    request: {
      ...request,
      seed,
      strategy: request.strategy ?? 'baseline',
    },
    step: 0,
    maxSteps,
    history: [],
    environment,
    riskMap,
  };
  mockSessions.set(id, session);

  const initial = buildFrameSnapshot(session, 0);
  appendHistoryPoint(session, initial);
  initial.history = [...session.history];
  return initial;
}

export function mockGetSimulation(id: string): SimulationState {
  const session = mockSessions.get(id);
  if (!session) {
    throw new Error(`Mock fixture session "${id}" not found.`);
  }
  return buildFrameSnapshot(session);
}

export function mockStepSimulation(id: string): SimulationState {
  const session = mockSessions.get(id);
  if (!session) {
    throw new Error(`Mock fixture session "${id}" not found.`);
  }
  if (session.step < session.maxSteps) {
    session.step += 1;
  }
  const snap = buildFrameSnapshot(session);
  appendHistoryPoint(session, snap);
  snap.history = [...session.history];
  return snap;
}

export function mockResetSimulation(id: string): SimulationState {
  const session = mockSessions.get(id);
  if (!session) {
    throw new Error(`Mock fixture session "${id}" not found.`);
  }
  session.step = 0;
  session.history = [];
  const snap = buildFrameSnapshot(session, 0);
  appendHistoryPoint(session, snap);
  snap.history = [...session.history];
  return snap;
}

export function mockGetSimulationMetrics(id: string): SimulationMetrics {
  return mockGetSimulation(id).metrics;
}

/**
 * Generates paired deterministic baseline vs optimised mock fixture timelines
 * using identical scenario, environment, ignition points, and seed.
 */
export function mockCompareStrategies(request: CompareRequest): StrategyComparisonResponse {
  const preset = MOCK_SCENARIO_PRESETS.find((p) => p.id === request.scenario_id);
  const totalSteps = request.max_steps ?? preset?.max_steps ?? 20;
  const environment = buildMockEnvironment(request.scenario_id, request.environment, request.seed);
  const riskMap = buildMockRiskMap(environment, request.ignition_points);

  const baseSession: FixtureSession = {
    id: `mock-cmp-base-${request.seed}`,
    request: { ...request, strategy: 'baseline' },
    step: 0,
    maxSteps: totalSteps,
    history: [],
    environment,
    riskMap,
  };
  const optSession: FixtureSession = {
    id: `mock-cmp-opt-${request.seed}`,
    request: { ...request, strategy: 'optimised' },
    step: 0,
    maxSteps: totalSteps,
    history: [],
    environment,
    riskMap,
  };

  const baseline_timeline: SimulationState[] = [];
  const optimised_timeline: SimulationState[] = [];

  for (let s = 0; s <= totalSteps; s++) {
    const bSnap = buildFrameSnapshot(baseSession, s, 'baseline');
    appendHistoryPoint(baseSession, bSnap);
    bSnap.history = [...baseSession.history];
    baseline_timeline.push(bSnap);

    const oSnap = buildFrameSnapshot(optSession, s, 'optimised');
    appendHistoryPoint(optSession, oSnap);
    oSnap.history = [...optSession.history];
    optimised_timeline.push(oSnap);
  }

  return {
    comparison_id: `mock-cmp-${request.scenario_id}-${request.seed}`,
    scenario_id: request.scenario_id,
    scenario_name: preset?.name ?? 'Mock Comparison Fixture',
    seed: request.seed,
    environment: request.environment,
    ignition_points: request.ignition_points,
    total_steps: totalSteps,
    baseline: baseline_timeline[baseline_timeline.length - 1],
    optimised: optimised_timeline[optimised_timeline.length - 1],
    baseline_timeline,
    optimised_timeline,
    data_source: 'mock',
    notice:
      'MOCK COMPARISON FIXTURE: Side-by-side results are deterministic synthetic UI fixtures — NOT real benchmark evaluations from Members 1, 2, or 3.',
  };
}
