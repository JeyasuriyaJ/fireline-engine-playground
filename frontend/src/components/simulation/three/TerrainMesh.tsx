import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import {
  CellState, GRID_COLS, GRID_ROWS, type CellCoord, type SimulationState,
} from '../../../types/simulation';
import {
  cellHash, sampleHeightAtXZ, SLAB_BASE_Y, WORLD_HALF_SPAN, worldToCell, type HeightField3D,
} from './coords';

interface TerrainMeshProps {
  simulation: SimulationState;
  heightField: HeightField3D;
  showGridLines: boolean;
  selectedCell: CellCoord | null;
  hoveredCell: CellCoord | null;
  ignitionPoints: CellCoord[];
  onHoverCell: (coord: CellCoord | null) => void;
  onClickCell: (coord: CellCoord) => void;
}

function createGroundNoiseTexture(): THREE.CanvasTexture {
  const size = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#E8ECE6';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 4000; i++) {
    const x = ((i * 73) % size) + (i % 3) * 0.4;
    const y = ((i * 137) % size) + (i % 5) * 0.2;
    const r = 0.8 + (i % 3) * 0.5;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(20,30,18,0.08)';
    ctx.fillRect(x, y, r, r);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCellHighlightGeometry(row: number, col: number, hf: HeightField3D, yOff: number) {
  const x0 = col - WORLD_HALF_SPAN;
  const x1 = x0 + 1;
  const z0 = row - WORLD_HALF_SPAN;
  const z1 = z0 + 1;
  const y00 = sampleHeightAtXZ(x0, z0, hf) + yOff;
  const y10 = sampleHeightAtXZ(x1, z0, hf) + yOff;
  const y01 = sampleHeightAtXZ(x0, z1, hf) + yOff;
  const y11 = sampleHeightAtXZ(x1, z1, hf) + yOff;
  const pts = new Float32Array([
    x0, y00, z0, x1, y10, z0,
    x1, y10, z0, x1, y11, z1,
    x1, y11, z1, x0, y01, z1,
    x0, y01, z1, x0, y00, z0,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  return geo;
}

export const TerrainMesh: React.FC<TerrainMeshProps> = ({
  simulation, heightField, showGridLines, selectedCell, hoveredCell, ignitionPoints, onHoverCell, onClickCell,
}) => {
  const noiseTexture = useMemo(() => createGroundNoiseTexture(), []);
  useEffect(() => () => noiseTexture.dispose(), [noiseTexture]);

  const terrainGeometry = useMemo(() => {
    const segs = 128;
    const geo = new THREE.PlaneGeometry(GRID_COLS, GRID_ROWS, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const color = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, sampleHeightAtXZ(x, z, heightField));
      const [r, c] = worldToCell(x, z) ?? [
        Math.min(GRID_ROWS - 1, Math.max(0, Math.floor(z + WORLD_HALF_SPAN))),
        Math.min(GRID_COLS - 1, Math.max(0, Math.floor(x + WORLD_HALF_SPAN))),
      ];
      const state = simulation.cell_states[r][c];
      const kind = heightField.meta.kinds[r][c];
      const veg = simulation.environment.vegetation_density[r]?.[c] ?? 0.5;
      const moist = simulation.environment.fuel_moisture[r]?.[c] ?? 0.3;
      const noise = (cellHash(r, c, 12) - 0.5) * 0.06;
      const dry = Math.max(0, Math.min(1, (0.35 - moist) * 2.2));

      if (state === CellState.BURNED) {
        const ash = 0.09 + Math.max(0, noise * 0.6);
        color.setRGB(ash + 0.04, ash + 0.015, ash);
      } else if (state === CellState.BURNING) {
        const intensity = Math.max(0, Math.min(1, simulation.fire_intensity[r]?.[c] ?? 0.65));
        color.setRGB(0.65 + intensity * 0.35, 0.16 + intensity * 0.18, 0.04);
      } else if (state === CellState.CONTAINED) {
        color.setRGB(0.14, 0.48, 0.78);
      } else if (kind === 'water') {
        color.setRGB(0.24, 0.34, 0.36);
      } else if (kind === 'path') {
        color.setRGB(0.56 + noise, 0.42 + noise * 0.8, 0.27 + noise * 0.5);
      } else if (kind === 'rock') {
        const g = 0.45 + noise * 1.1;
        color.setRGB(g, g + 0.01, g - 0.02);
      } else if (kind === 'dense') {
        color.setRGB(0.18 + dry * 0.12 + noise * 0.6, 0.38 + veg * 0.09 + noise, 0.14 + moist * 0.07);
      } else {
        color.setRGB(0.30 + dry * 0.18 + (1 - veg) * 0.08 + noise, 0.50 + veg * 0.06 - dry * 0.04 + noise, 0.18 + moist * 0.08);
      }
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, [heightField, simulation.cell_states, simulation.environment, simulation.fire_intensity]);

  useEffect(() => () => terrainGeometry.dispose(), [terrainGeometry]);

  const skirtGeometry = useMemo(() => {
    const positions: number[] = [];
    const normals: number[] = [];
    const pushWall = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number) => {
      const y0 = sampleHeightAtXZ(x0, z0, heightField);
      const y1 = sampleHeightAtXZ(x1, z1, heightField);
      positions.push(x0, y0, z0, x1, y1, z1, x1, SLAB_BASE_Y, z1, x0, y0, z0, x1, SLAB_BASE_Y, z1, x0, SLAB_BASE_Y, z0);
      for (let k = 0; k < 6; k++) normals.push(nx, 0, nz);
    };
    for (let i = 0; i < 64; i++) {
      const p0 = i - WORLD_HALF_SPAN;
      const p1 = p0 + 1;
      pushWall(p0, WORLD_HALF_SPAN, p1, WORLD_HALF_SPAN, 0, 1);
      pushWall(p1, -WORLD_HALF_SPAN, p0, -WORLD_HALF_SPAN, 0, -1);
      pushWall(WORLD_HALF_SPAN, p1, WORLD_HALF_SPAN, p0, 1, 0);
      pushWall(-WORLD_HALF_SPAN, p0, -WORLD_HALF_SPAN, p1, -1, 0);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    return geo;
  }, [heightField]);

  useEffect(() => () => skirtGeometry.dispose(), [skirtGeometry]);

  const { minorGridGeometry, majorGridGeometry } = useMemo(() => {
    if (!showGridLines) {
      return { minorGridGeometry: null, majorGridGeometry: null };
    }
    const minorPts: number[] = [];
    const majorPts: number[] = [];
    const yOff = 0.05;
    for (let r = 0; r <= GRID_ROWS; r++) {
      const z = r - WORLD_HALF_SPAN;
      const target = r % 8 === 0 ? majorPts : minorPts;
      for (let c = 0; c < GRID_COLS; c++) {
        const x0 = c - WORLD_HALF_SPAN;
        target.push(x0, sampleHeightAtXZ(x0, z, heightField) + yOff, z, x0 + 1, sampleHeightAtXZ(x0 + 1, z, heightField) + yOff, z);
      }
    }
    for (let c = 0; c <= GRID_COLS; c++) {
      const x = c - WORLD_HALF_SPAN;
      const target = c % 8 === 0 ? majorPts : minorPts;
      for (let r = 0; r < GRID_ROWS; r++) {
        const z0 = r - WORLD_HALF_SPAN;
        target.push(x, sampleHeightAtXZ(x, z0, heightField) + yOff, z0, x, sampleHeightAtXZ(x, z0 + 1, heightField) + yOff, z0 + 1);
      }
    }
    const minorGeo = new THREE.BufferGeometry();
    minorGeo.setAttribute('position', new THREE.Float32BufferAttribute(minorPts, 3));
    const majorGeo = new THREE.BufferGeometry();
    majorGeo.setAttribute('position', new THREE.Float32BufferAttribute(majorPts, 3));
    return { minorGridGeometry: minorGeo, majorGridGeometry: majorGeo };
  }, [heightField, showGridLines]);

  useEffect(() => () => { minorGridGeometry?.dispose(); majorGridGeometry?.dispose(); }, [minorGridGeometry, majorGridGeometry]);

  const selectedGeo = useMemo(
    () => (selectedCell ? buildCellHighlightGeometry(selectedCell[0], selectedCell[1], heightField, 0.14) : null),
    [heightField, selectedCell],
  );
  useEffect(() => () => selectedGeo?.dispose(), [selectedGeo]);

  const hoveredGeo = useMemo(
    () => (hoveredCell ? buildCellHighlightGeometry(hoveredCell[0], hoveredCell[1], heightField, 0.11) : null),
    [heightField, hoveredCell],
  );
  useEffect(() => () => hoveredGeo?.dispose(), [hoveredGeo]);

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onHoverCell(worldToCell(e.point.x, e.point.z));
  };
  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 6) return;
    const cell = worldToCell(e.point.x, e.point.z);
    if (cell) onClickCell(cell);
  };

  return (
    <group name="terrain-root">
      <mesh geometry={terrainGeometry} receiveShadow onPointerMove={handlePointerMove} onPointerOut={() => onHoverCell(null)} onClick={handleClick}>
        <meshStandardMaterial vertexColors map={noiseTexture} roughness={0.92} metalness={0.02} />
      </mesh>
      <mesh geometry={skirtGeometry} receiveShadow>
        <meshStandardMaterial color="#3B2E24" roughness={0.96} metalness={0.02} />
      </mesh>
      <mesh position={[0, SLAB_BASE_Y, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[GRID_COLS, GRID_ROWS]} />
        <meshBasicMaterial color="#1A1512" />
      </mesh>
      {minorGridGeometry && (
        <lineSegments geometry={minorGridGeometry}>
          <lineBasicMaterial color="#D8DDD6" transparent opacity={0.14} />
        </lineSegments>
      )}
      {majorGridGeometry && (
        <lineSegments geometry={majorGridGeometry}>
          <lineBasicMaterial color="#E6ECE4" transparent opacity={0.38} />
        </lineSegments>
      )}
      {selectedGeo && (
        <lineSegments geometry={selectedGeo}>
          <lineBasicMaterial color="#22D3EE" />
        </lineSegments>
      )}
      {hoveredGeo && (
        <lineSegments geometry={hoveredGeo}>
          <lineBasicMaterial color="#F1F5F2" transparent opacity={0.78} />
        </lineSegments>
      )}
      {ignitionPoints.map(([ir, ic]) => {
        const x = ic + 0.5 - WORLD_HALF_SPAN;
        const z = ir + 0.5 - WORLD_HALF_SPAN;
        const y = sampleHeightAtXZ(x, z, heightField) + 0.16;
        return (
          <group key={`ign-${ir}-${ic}`} position={[x, y, z]} rotation={[-Math.PI / 2, 0, 0]}>
            <mesh>
              <ringGeometry args={[0.42, 0.58, 24]} />
              <meshBasicMaterial color="#EF4444" side={THREE.DoubleSide} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
};
