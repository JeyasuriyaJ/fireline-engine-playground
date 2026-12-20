import type { CellCoord } from '../types/simulation';
import { readSandboxState, requestSandbox } from './api';

export interface Deployment {
  crew_count: number;
  crew_capacity: number;
  depot_count: number;
  depot_capacity: number;
  duration_steps: number;
  seed: number;
  crew_positions?: CellCoord[];
  depot_positions?: CellCoord[];
}

export type Mission = ReturnType<typeof readSandboxState>;

export async function previewSandbox() {
  return readSandboxState(await requestSandbox('/sandbox/preview'), { seed: 7, duration_steps: 100 });
}

export async function startSandbox(deployment: Deployment) {
  return readSandboxState(await requestSandbox('/sandbox', deployment), deployment);
}

export async function changeMission(mission: Mission, action: 'step' | 'ignitions' | 'stop', position?: CellCoord) {
  const { state, ignitions } = mission;
  const body = action === 'stop' ? {} : { expected_step: state.step, expected_ignitions: ignitions, position };
  const raw = await requestSandbox(`/simulations/${state.id}/${action}`, body);
  return readSandboxState(raw, { seed: state.seed, duration_steps: state.max_steps ?? 100 }, state);
}
