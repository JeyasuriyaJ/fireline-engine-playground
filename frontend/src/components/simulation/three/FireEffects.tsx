import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { CellState, GRID_COLS, GRID_ROWS, type SimulationState } from '../../../types/simulation';
import { cellHash, sampleHeightAtXZ, WORLD_HALF_SPAN, type HeightField3D } from './coords';

interface BurnPoint { r: number; c: number; x: number; y: number; z: number; intensity: number; }

export const FireEffects: React.FC<{
  simulation: SimulationState;
  heightField: HeightField3D;
  showIntensity: boolean;
  isNightMode?: boolean;
}> = ({ simulation, heightField, showIntensity, isNightMode = false }) => {
  const { burning, contained, lightClusters } = useMemo(() => {
    const bList: BurnPoint[] = [];
    const cList: Array<{ x: number; y: number; z: number }> = [];
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const state = simulation.cell_states[r][c];
        if (state === CellState.BURNING) {
          const x = c + 0.5 - WORLD_HALF_SPAN;
          const z = r + 0.5 - WORLD_HALF_SPAN;
          bList.push({ r, c, x, y: sampleHeightAtXZ(x, z, heightField), z, intensity: Math.max(0.18, Math.min(1, simulation.fire_intensity[r]?.[c] ?? 0.65)) });
        } else if (state === CellState.CONTAINED) {
          const x = c + 0.5 - WORLD_HALF_SPAN;
          const z = r + 0.5 - WORLD_HALF_SPAN;
          cList.push({ x, y: sampleHeightAtXZ(x, z, heightField), z });
        }
      }
    }
    const clusters: Array<{ x: number; y: number; z: number; intensity: number }> = [];
    if (bList.length > 0) {
      const sorted = [...bList].sort((a, b) => b.intensity - a.intensity);
      const step = Math.max(1, Math.floor(sorted.length / 3));
      for (let i = 0; i < sorted.length && clusters.length < 3; i += step) {
        clusters.push({ x: sorted[i].x, y: sorted[i].y + 1.8, z: sorted[i].z, intensity: sorted[i].intensity });
      }
    }
    return { burning: bList, contained: cList, lightClusters: clusters };
  }, [heightField, simulation.cell_states, simulation.fire_intensity]);

  const outerFlameRef = useRef<THREE.InstancedMesh | null>(null);
  const innerFlameRef = useRef<THREE.InstancedMesh | null>(null);
  const emberRef = useRef<THREE.InstancedMesh | null>(null);
  const smokeRef = useRef<THREE.InstancedMesh | null>(null);
  const glowDiscRef = useRef<THREE.InstancedMesh | null>(null);
  const containRef = useRef<THREE.InstancedMesh | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const windDrift = useMemo(() => {
    const toRad = (((simulation.environment.wind_direction_deg + 180) % 360) * Math.PI) / 180;
    const mag = 1.4 + simulation.environment.wind_speed_mps * 0.28;
    return { dx: Math.sin(toRad) * mag, dz: -Math.cos(toRad) * mag };
  }, [simulation.environment.wind_direction_deg, simulation.environment.wind_speed_mps]);

  const smokeIndices = useMemo(() => {
    const out: number[] = [];
    const stride = burning.length > 140 ? 3 : burning.length > 70 ? 2 : 1;
    for (let i = 0; i < burning.length; i += stride) out.push(i);
    return out;
  }, [burning.length]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (outerFlameRef.current && innerFlameRef.current && glowDiscRef.current && emberRef.current) {
      for (let i = 0; i < burning.length; i++) {
        const b = burning[i];
        const phase = t * 6.5 + b.r * 1.3 + b.c * 1.9;
        const flicker = 0.82 + Math.sin(phase) * 0.2 + Math.cos(phase * 1.7) * 0.08;
        const heightScale = showIntensity ? 0.9 + b.intensity * 1.85 : 0.95 + b.intensity * 0.7;
        const wScale = 0.36 + b.intensity * 0.3;

        dummy.position.set(b.x + Math.sin(phase * 0.7) * 0.06, b.y + heightScale * 0.55 * flicker, b.z + Math.cos(phase * 0.6) * 0.06);
        dummy.rotation.set(Math.sin(phase) * 0.14, phase * 0.4, Math.cos(phase) * 0.14);
        dummy.scale.set(wScale * (0.95 + Math.sin(phase) * 0.08), heightScale * flicker, wScale * (0.95 + Math.cos(phase) * 0.08));
        dummy.updateMatrix();
        outerFlameRef.current.setMatrixAt(i, dummy.matrix);

        dummy.position.set(b.x, b.y + heightScale * 0.38 * flicker, b.z);
        dummy.rotation.set(Math.cos(phase) * 0.08, -phase * 0.5, Math.sin(phase) * 0.08);
        dummy.scale.set(wScale * 0.56, heightScale * 0.68 * flicker, wScale * 0.56);
        dummy.updateMatrix();
        innerFlameRef.current.setMatrixAt(i, dummy.matrix);

        dummy.position.set(b.x, b.y + 0.08, b.z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        const halo = (0.72 + b.intensity * 0.45) * (0.92 + Math.sin(phase * 0.8) * 0.1);
        dummy.scale.set(halo, halo, 1);
        dummy.updateMatrix();
        glowDiscRef.current.setMatrixAt(i, dummy.matrix);

        const ep = (t * 0.75 + cellHash(b.r, b.c, 91)) % 1;
        dummy.position.set(b.x + windDrift.dx * ep * 0.25 + Math.sin(phase * 0.3) * 0.25, b.y + heightScale + ep * 3.8, b.z + windDrift.dz * ep * 0.25 + Math.cos(phase * 0.3) * 0.25);
        dummy.rotation.set(0, 0, 0);
        const es = (1 - ep) * 0.09;
        dummy.scale.set(es, es, es);
        dummy.updateMatrix();
        emberRef.current.setMatrixAt(i, dummy.matrix);
      }
      outerFlameRef.current.instanceMatrix.needsUpdate = true;
      innerFlameRef.current.instanceMatrix.needsUpdate = true;
      glowDiscRef.current.instanceMatrix.needsUpdate = true;
      emberRef.current.instanceMatrix.needsUpdate = true;
    }

    if (smokeRef.current && smokeIndices.length > 0) {
      let ptr = 0;
      for (let k = 0; k < smokeIndices.length; k++) {
        const b = burning[smokeIndices[k]];
        const baseSeed = cellHash(b.r, b.c, 405);
        for (let layer = 0; layer < 2; layer++) {
          const sp = (t * 0.22 + baseSeed + layer * 0.5) % 1;
          const radius = (0.5 + sp * 1.45) * (0.72 + b.intensity * 0.45);
          dummy.position.set(b.x + windDrift.dx * sp, b.y + 1.4 + sp * 7.2, b.z + windDrift.dz * sp);
          dummy.rotation.set(0, t * 0.2 + layer, 0);
          dummy.scale.set(radius, radius * 0.72, radius);
          dummy.updateMatrix();
          smokeRef.current.setMatrixAt(ptr++, dummy.matrix);
        }
      }
      smokeRef.current.instanceMatrix.needsUpdate = true;
    }

    if (containRef.current && contained.length > 0) {
      const pulse = 0.88 + Math.sin(t * 2.8) * 0.12;
      for (let i = 0; i < contained.length; i++) {
        const pt = contained[i];
        dummy.position.set(pt.x, pt.y + 0.22, pt.z);
        dummy.rotation.set(0, Math.PI / 4, 0);
        dummy.scale.set(0.46, 0.24 * pulse, 0.46);
        dummy.updateMatrix();
        containRef.current.setMatrixAt(i, dummy.matrix);
      }
      containRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="fire-and-containment-effects">
      {lightClusters.map((lc, idx) => (
        <pointLight
          key={`fire-light-${idx}`}
          position={[lc.x, lc.y, lc.z]}
          color="#FF7A28"
          intensity={(isNightMode ? 30 : 14) * lc.intensity}
          distance={isNightMode ? 22 : 14}
          decay={2}
        />
      ))}
      {burning.length > 0 && (
        <group>
          <instancedMesh ref={glowDiscRef} args={[undefined, undefined, burning.length]}>
            <circleGeometry args={[0.95, 16]} />
            <meshBasicMaterial color="#FF6B24" transparent opacity={0.42} depthWrite={false} blending={THREE.AdditiveBlending} />
          </instancedMesh>
          <instancedMesh ref={outerFlameRef} args={[undefined, undefined, burning.length]}>
            <coneGeometry args={[0.62, 1.35, 6]} />
            <meshBasicMaterial color="#FF551A" transparent opacity={0.88} blending={THREE.AdditiveBlending} depthWrite={false} />
          </instancedMesh>
          <instancedMesh ref={innerFlameRef} args={[undefined, undefined, burning.length]}>
            <coneGeometry args={[0.48, 1.15, 5]} />
            <meshBasicMaterial color="#FFE066" transparent opacity={0.94} blending={THREE.AdditiveBlending} depthWrite={false} />
          </instancedMesh>
          <instancedMesh ref={emberRef} args={[undefined, undefined, burning.length]}>
            <octahedronGeometry args={[1, 0]} />
            <meshBasicMaterial color="#FFF3A0" />
          </instancedMesh>
        </group>
      )}
      {smokeIndices.length > 0 && (
        <instancedMesh ref={smokeRef} args={[undefined, undefined, smokeIndices.length * 2]} renderOrder={3}>
          <dodecahedronGeometry args={[0.85, 0]} />
          <meshStandardMaterial color={isNightMode ? '#646E72' : '#CFD4D2'} roughness={1} metalness={0} transparent opacity={isNightMode ? 0.22 : 0.26} depthWrite={false} />
        </instancedMesh>
      )}
      {contained.length > 0 && (
        <instancedMesh ref={containRef} args={[undefined, undefined, contained.length]}>
          <boxGeometry args={[1.45, 0.72, 1.45]} />
          <meshStandardMaterial color="#38BDF8" emissive="#22D3EE" emissiveIntensity={0.68} roughness={0.28} transparent opacity={0.85} />
        </instancedMesh>
      )}
    </group>
  );
};
