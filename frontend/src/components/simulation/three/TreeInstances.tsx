import React, { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CellState, GRID_COLS, GRID_ROWS, type SimulationState } from '../../../types/simulation';
import { cellHash, sampleHeightAtXZ, WORLD_HALF_SPAN, type HeightField3D } from './coords';

interface TreePlacement {
  x: number; y: number; z: number; scale: number; rotY: number; tint: THREE.Color;
}

const CONIFER_COLORS = ['#1E4B2E', '#26613A', '#316E40', '#2B5B33', '#3D7843'];
const BROADLEAF_COLORS = ['#3A7B35', '#4D8E3E', '#5D9B42', '#6CA03F', '#326A31'];

function populateInstanced(
  mesh: THREE.InstancedMesh | null,
  items: TreePlacement[],
  opts: { yOffset?: number; sx?: number; sy?: number; sz?: number; useColors?: boolean; darken?: number; rotZ?: number } = {},
): void {
  if (!mesh) return;
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  const yOff = opts.yOffset ?? 0;
  const sx = opts.sx ?? 1;
  const sy = opts.sy ?? 1;
  const sz = opts.sz ?? 1;
  const darken = opts.darken ?? 1;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    dummy.position.set(it.x, it.y + yOff * it.scale, it.z);
    dummy.rotation.set(0, it.rotY, opts.rotZ ?? 0);
    dummy.scale.set(it.scale * sx, it.scale * sy, it.scale * sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (opts.useColors && mesh.instanceColor !== undefined) {
      cTmp.copy(it.tint).multiplyScalar(darken);
      mesh.setColorAt(i, cTmp);
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

export const TreeInstances: React.FC<{
  simulation: SimulationState;
  heightField: HeightField3D;
}> = ({ simulation, heightField }) => {
  const { conifers, broadleaf, saplings, burned } = useMemo(() => {
    const coniferList: TreePlacement[] = [];
    const broadleafList: TreePlacement[] = [];
    const saplingList: TreePlacement[] = [];
    const burnedList: TreePlacement[] = [];

    // Keep clearings around active firefighters, depots, and asset centers so units read clearly.
    const cleared = new Set<string>();
    const nearCleared = new Set<string>();
    const mark = (r: number, c: number) => {
      cleared.add(`${r},${c}`);
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr || dc) nearCleared.add(`${r + dr},${c + dc}`);
        }
      }
    };
    for (const a of simulation.agents) mark(a.position[0], a.position[1]);
    for (const d of simulation.refill_depots ?? []) mark(d.position[0], d.position[1]);
    for (const asset of simulation.vulnerability_layer?.assets ?? []) mark(asset.center[0], asset.center[1]);

    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const key = `${r},${c}`;
        if (cleared.has(key)) continue;
        const state = simulation.cell_states[r][c];
        const kind = heightField.meta.kinds[r][c];
        if (kind === 'water' || kind === 'path' || kind === 'rock') continue;

        const baseX = c + 0.5 - WORLD_HALF_SPAN;
        const baseZ = r + 0.5 - WORLD_HALF_SPAN;
        const h1 = cellHash(r, c, 101);
        const h2 = cellHash(r, c, 102);
        const h3 = cellHash(r, c, 103);

        if (state === CellState.BURNED || state === CellState.BURNING) {
          if (h1 > 0.36) {
            const x = baseX + (h2 - 0.5) * 0.5;
            const z = baseZ + (h3 - 0.5) * 0.5;
            burnedList.push({ x, y: sampleHeightAtXZ(x, z, heightField), z, scale: 0.72 + h3 * 0.65, rotY: h2 * Math.PI * 2, tint: new THREE.Color('#241D18') });
          }
          continue;
        }
        if (state === CellState.CONTAINED) {
          if (h1 > 0.74) {
            const x = baseX + (h2 - 0.5) * 0.45;
            const z = baseZ + (h3 - 0.5) * 0.45;
            saplingList.push({ x, y: sampleHeightAtXZ(x, z, heightField), z, scale: 0.42 + h3 * 0.2, rotY: h1 * Math.PI * 2, tint: new THREE.Color('#35683B') });
          }
          continue;
        }

        const shrink = nearCleared.has(key) ? 0.62 : 1.0;
        const count = nearCleared.has(key)
          ? (h1 > 0.6 ? 1 : 0)
          : kind === 'dense' ? (h1 > 0.42 ? 2 : 1) : h1 > 0.54 ? 1 : 0;

        for (let t = 0; t < count; t++) {
          const sx = cellHash(r, c, 200 + t * 17);
          const sz = cellHash(r, c, 201 + t * 17);
          const st = cellHash(r, c, 202 + t * 17);
          const x = baseX + (sx - 0.5) * 0.78;
          const z = baseZ + (sz - 0.5) * 0.78;
          const y = sampleHeightAtXZ(x, z, heightField);
          if (st > 0.34) {
            const col = CONIFER_COLORS[Math.floor(st * 19) % CONIFER_COLORS.length];
            coniferList.push({ x, y, z, scale: ((kind === 'dense' ? 0.85 : 0.68) + sx * 0.62) * shrink, rotY: sz * Math.PI * 2, tint: new THREE.Color(col) });
          } else if (st > 0.14) {
            const col = BROADLEAF_COLORS[Math.floor(st * 29) % BROADLEAF_COLORS.length];
            broadleafList.push({ x, y, z, scale: ((kind === 'dense' ? 0.8 : 0.65) + sz * 0.48) * shrink, rotY: sx * Math.PI * 2, tint: new THREE.Color(col) });
          } else {
            saplingList.push({ x, y, z, scale: (0.42 + sx * 0.25) * shrink, rotY: sz * Math.PI * 2, tint: new THREE.Color('#4B8C45') });
          }
        }
      }
    }
    return { conifers: coniferList, broadleaf: broadleafList, saplings: saplingList, burned: burnedList };
  }, [heightField, simulation.cell_states, simulation.agents, simulation.refill_depots, simulation.vulnerability_layer]);

  const coniferTrunkRef = useRef<THREE.InstancedMesh | null>(null);
  const coniferCone1Ref = useRef<THREE.InstancedMesh | null>(null);
  const coniferCone2Ref = useRef<THREE.InstancedMesh | null>(null);
  const coniferCone3Ref = useRef<THREE.InstancedMesh | null>(null);
  const broadTrunkRef = useRef<THREE.InstancedMesh | null>(null);
  const broadCrown1Ref = useRef<THREE.InstancedMesh | null>(null);
  const broadCrown2Ref = useRef<THREE.InstancedMesh | null>(null);
  const saplingRef = useRef<THREE.InstancedMesh | null>(null);
  const burnedTrunkRef = useRef<THREE.InstancedMesh | null>(null);
  const burnedBranchRef = useRef<THREE.InstancedMesh | null>(null);

  useLayoutEffect(() => {
    populateInstanced(coniferTrunkRef.current, conifers, { yOffset: 0.48 });
    populateInstanced(coniferCone1Ref.current, conifers, { yOffset: 0.96, useColors: true, darken: 0.92 });
    populateInstanced(coniferCone2Ref.current, conifers, { yOffset: 1.56, useColors: true, darken: 1.08 });
    populateInstanced(coniferCone3Ref.current, conifers, { yOffset: 2.08, useColors: true, darken: 1.24 });
  }, [conifers]);
  useLayoutEffect(() => {
    populateInstanced(broadTrunkRef.current, broadleaf, { yOffset: 0.45 });
    populateInstanced(broadCrown1Ref.current, broadleaf, { yOffset: 1.08, sx: 1.05, sy: 0.85, sz: 1.0, useColors: true, darken: 0.96 });
    populateInstanced(broadCrown2Ref.current, broadleaf, { yOffset: 1.38, sx: 0.72, sy: 0.68, sz: 0.72, useColors: true, darken: 1.22 });
  }, [broadleaf]);
  useLayoutEffect(() => {
    populateInstanced(saplingRef.current, saplings, { yOffset: 0.42, useColors: true, darken: 1.15 });
  }, [saplings]);
  useLayoutEffect(() => {
    populateInstanced(burnedTrunkRef.current, burned, { yOffset: 0.75 });
    populateInstanced(burnedBranchRef.current, burned, { yOffset: 1.0, rotZ: 0.78 });
  }, [burned]);

  return (
    <group name="forest-trees">
      {conifers.length > 0 && (
        <group>
          <instancedMesh ref={coniferTrunkRef} args={[undefined, undefined, conifers.length]} castShadow receiveShadow>
            <cylinderGeometry args={[0.06, 0.11, 1.0, 5]} />
            <meshStandardMaterial color="#4D3525" roughness={0.95} />
          </instancedMesh>
          <instancedMesh ref={coniferCone1Ref} args={[undefined, undefined, conifers.length]} castShadow receiveShadow>
            <coneGeometry args={[0.52, 0.92, 6]} />
            <meshStandardMaterial roughness={0.85} />
          </instancedMesh>
          <instancedMesh ref={coniferCone2Ref} args={[undefined, undefined, conifers.length]} castShadow>
            <coneGeometry args={[0.38, 0.8, 6]} />
            <meshStandardMaterial roughness={0.82} />
          </instancedMesh>
          <instancedMesh ref={coniferCone3Ref} args={[undefined, undefined, conifers.length]} castShadow>
            <coneGeometry args={[0.24, 0.65, 6]} />
            <meshStandardMaterial roughness={0.8} />
          </instancedMesh>
        </group>
      )}
      {broadleaf.length > 0 && (
        <group>
          <instancedMesh ref={broadTrunkRef} args={[undefined, undefined, broadleaf.length]} castShadow>
            <cylinderGeometry args={[0.07, 0.12, 0.95, 5]} />
            <meshStandardMaterial color="#583D2A" roughness={0.95} />
          </instancedMesh>
          <instancedMesh ref={broadCrown1Ref} args={[undefined, undefined, broadleaf.length]} castShadow receiveShadow>
            <dodecahedronGeometry args={[0.48, 0]} />
            <meshStandardMaterial roughness={0.84} />
          </instancedMesh>
          <instancedMesh ref={broadCrown2Ref} args={[undefined, undefined, broadleaf.length]} castShadow>
            <dodecahedronGeometry args={[0.38, 0]} />
            <meshStandardMaterial roughness={0.82} />
          </instancedMesh>
        </group>
      )}
      {saplings.length > 0 && (
        <instancedMesh ref={saplingRef} args={[undefined, undefined, saplings.length]} castShadow>
          <coneGeometry args={[0.26, 0.8, 5]} />
          <meshStandardMaterial roughness={0.86} />
        </instancedMesh>
      )}
      {burned.length > 0 && (
        <group>
          <instancedMesh ref={burnedTrunkRef} args={[undefined, undefined, burned.length]} castShadow>
            <cylinderGeometry args={[0.035, 0.085, 1.5, 5]} />
            <meshStandardMaterial color="#1E1815" roughness={0.98} />
          </instancedMesh>
          <instancedMesh ref={burnedBranchRef} args={[undefined, undefined, burned.length]}>
            <cylinderGeometry args={[0.02, 0.035, 0.55, 4]} />
            <meshStandardMaterial color="#271F1A" roughness={0.98} />
          </instancedMesh>
        </group>
      )}
    </group>
  );
};
