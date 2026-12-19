import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CellState, GRID_COLS, GRID_ROWS, type SimulationState } from '../../../types/simulation';
import { cellHash, sampleHeightAtXZ, WORLD_HALF_SPAN, type HeightField3D } from './coords';

interface PropItem {
  x: number; y: number; z: number; sx: number; sy: number; sz: number; rotY: number; color: THREE.Color;
}

function applyProps(mesh: THREE.InstancedMesh | null, items: PropItem[]): void {
  if (!mesh) return;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    dummy.position.set(it.x, it.y, it.z);
    dummy.rotation.set(0, it.rotY, 0);
    dummy.scale.set(it.sx, it.sy, it.sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (mesh.instanceColor !== undefined) mesh.setColorAt(i, it.color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

export const VegetationAndRocks: React.FC<{
  simulation: SimulationState;
  heightField: HeightField3D;
}> = ({ simulation, heightField }) => {
  const { bushes, rocks, grasses } = useMemo(() => {
    const bushList: PropItem[] = [];
    const rockList: PropItem[] = [];
    const grassList: PropItem[] = [];
    const cleared = new Set<string>();
    for (const a of simulation.agents) cleared.add(`${a.position[0]},${a.position[1]}`);
    for (const d of simulation.refill_depots ?? []) cleared.add(`${d.position[0]},${d.position[1]}`);

    const hasWaterNeighbor = (r: number, c: number) => {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr; const cc = c + dc;
          if (rr >= 0 && rr < GRID_ROWS && cc >= 0 && cc < GRID_COLS && heightField.meta.kinds[rr][cc] === 'water') return true;
        }
      }
      return false;
    };

    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        if (cleared.has(`${r},${c}`)) continue;
        const state = simulation.cell_states[r][c];
        const kind = heightField.meta.kinds[r][c];
        const h1 = cellHash(r, c, 301);
        const h2 = cellHash(r, c, 302);
        const h3 = cellHash(r, c, 303);
        const baseX = c + 0.5 - WORLD_HALF_SPAN;
        const baseZ = r + 0.5 - WORLD_HALF_SPAN;

        if (kind === 'rock') {
          const x = baseX + (h2 - 0.5) * 0.45;
          const z = baseZ + (h3 - 0.5) * 0.45;
          const s = 0.42 + h1 * 0.46;
          const g = 0.46 + h2 * 0.2;
          rockList.push({
            x, y: sampleHeightAtXZ(x, z, heightField) + s * 0.25, z,
            sx: s * (0.9 + h2 * 0.45), sy: s * (0.65 + h3 * 0.55), sz: s * (0.9 + h1 * 0.4),
            rotY: h2 * Math.PI * 2, color: new THREE.Color(g, g + 0.015, g - 0.01),
          });
          continue;
        }
        if (state !== CellState.UNBURNED) continue;
        if (kind !== 'water' && kind !== 'path' && hasWaterNeighbor(r, c) && h1 > 0.62) {
          const x = baseX + (h2 - 0.5) * 0.55;
          const z = baseZ + (h3 - 0.5) * 0.55;
          const s = 0.22 + h3 * 0.26;
          rockList.push({
            x, y: sampleHeightAtXZ(x, z, heightField) + s * 0.2, z,
            sx: s * 1.2, sy: s * 0.72, sz: s, rotY: h1 * Math.PI * 2, color: new THREE.Color('#6F7673'),
          });
        }
        if ((kind === 'forest' || kind === 'dense') && h2 > 0.68) {
          const x = baseX + (h1 - 0.5) * 0.66;
          const z = baseZ + (h3 - 0.5) * 0.66;
          const s = 0.25 + h1 * 0.2;
          bushList.push({
            x, y: sampleHeightAtXZ(x, z, heightField) + s * 0.42, z,
            sx: s * 1.2, sy: s * 0.85, sz: s * 1.15, rotY: h2 * Math.PI * 2,
            color: new THREE.Color(h3 > 0.5 ? '#2F6E38' : '#4C8B41'),
          });
        }
        if (kind === 'forest' && h3 > 0.75) {
          const x = baseX + (h2 - 0.5) * 0.7;
          const z = baseZ + (h1 - 0.5) * 0.7;
          grassList.push({
            x, y: sampleHeightAtXZ(x, z, heightField) + 0.11, z,
            sx: 0.2 + h1 * 0.14, sy: 0.22 + h2 * 0.16, sz: 0.2 + h3 * 0.14,
            rotY: h1 * Math.PI * 2, color: new THREE.Color('#68A84C'),
          });
        }
      }
    }
    return { bushes: bushList, rocks: rockList, grasses: grassList };
  }, [heightField, simulation.cell_states, simulation.agents, simulation.refill_depots]);

  const bushRef = useRef<THREE.InstancedMesh | null>(null);
  const rockRef = useRef<THREE.InstancedMesh | null>(null);
  const grassRef = useRef<THREE.InstancedMesh | null>(null);
  useLayoutEffect(() => applyProps(bushRef.current, bushes), [bushes]);
  useLayoutEffect(() => applyProps(rockRef.current, rocks), [rocks]);
  useLayoutEffect(() => applyProps(grassRef.current, grasses), [grasses]);

  return (
    <group name="vegetation-and-rocks">
      {bushes.length > 0 && (
        <instancedMesh ref={bushRef} args={[undefined, undefined, bushes.length]} castShadow receiveShadow>
          <dodecahedronGeometry args={[0.8, 0]} />
          <meshStandardMaterial roughness={0.88} />
        </instancedMesh>
      )}
      {rocks.length > 0 && (
        <instancedMesh ref={rockRef} args={[undefined, undefined, rocks.length]} castShadow receiveShadow>
          <dodecahedronGeometry args={[0.75, 0]} />
          <meshStandardMaterial roughness={0.94} metalness={0.05} />
        </instancedMesh>
      )}
      {grasses.length > 0 && (
        <instancedMesh ref={grassRef} args={[undefined, undefined, grasses.length]}>
          <coneGeometry args={[0.45, 0.9, 4]} />
          <meshStandardMaterial roughness={0.9} />
        </instancedMesh>
      )}
    </group>
  );
};
