import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { CellState, GRID_COLS, GRID_ROWS, type SimulationState } from '../../../types/simulation';
import { riskScoreToRGB, sampleHeightAtXZ, WORLD_HALF_SPAN, type HeightField3D } from './coords';

export const RiskOverlay: React.FC<{
  simulation: SimulationState;
  heightField: HeightField3D;
  visible: boolean;
}> = ({ simulation, heightField, visible }) => {
  const geometry = useMemo(() => {
    if (!visible || !simulation.risk_map) return null;
    const geo = new THREE.PlaneGeometry(GRID_COLS, GRID_ROWS, 64, 64);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, sampleHeightAtXZ(x, z, heightField) + 0.09);
      const c = Math.min(GRID_COLS - 1, Math.max(0, Math.floor(x + WORLD_HALF_SPAN)));
      const r = Math.min(GRID_ROWS - 1, Math.max(0, Math.floor(z + WORLD_HALF_SPAN)));
      const score =
        simulation.cell_states[r][c] === CellState.NON_BURNABLE
          ? 0
          : simulation.risk_map.scores[r]?.[c] ?? 0;
      const [red, grn, blu] = riskScoreToRGB(score);
      colors[i * 3] = red;
      colors[i * 3 + 1] = grn;
      colors[i * 3 + 2] = blu;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, [heightField, simulation.cell_states, simulation.risk_map, visible]);

  useEffect(() => () => geometry?.dispose(), [geometry]);

  if (!geometry) return null;
  return (
    <mesh geometry={geometry} renderOrder={2}>
      <meshBasicMaterial vertexColors transparent opacity={0.44} depthWrite={false} polygonOffset polygonOffsetFactor={-1} />
    </mesh>
  );
};
