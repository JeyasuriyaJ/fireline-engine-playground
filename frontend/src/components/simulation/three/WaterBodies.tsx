import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { GRID_COLS, GRID_ROWS } from '../../../types/simulation';
import { WORLD_HALF_SPAN, type HeightField3D } from './coords';

export const WaterBodies: React.FC<{ heightField: HeightField3D }> = ({ heightField }) => {
  const waterGeometry = useMemo(() => {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        if (heightField.meta.kinds[r][c] !== 'water') continue;
        const x0 = c - WORLD_HALF_SPAN - 0.16;
        const x1 = x0 + 1.32;
        const z0 = r - WORLD_HALF_SPAN - 0.16;
        const z1 = z0 + 1.32;
        const y = heightField.cellHeights[r][c] + 0.34;
        positions.push(x0, y, z0, x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z1, x1, y, z0);
        for (let k = 0; k < 6; k++) normals.push(0, 1, 0);
        uvs.push(0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0);
      }
    }
    if (!positions.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    return geo;
  }, [heightField]);

  useEffect(() => () => waterGeometry?.dispose(), [waterGeometry]);

  const rippleTex = useMemo(() => {
    const size = 128;
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#2A8BB5';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(205, 244, 255, 0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 24; i++) {
      const y = (i * 17) % size;
      ctx.beginPath();
      ctx.moveTo((i * 23) % size, y);
      ctx.quadraticCurveTo(((i * 23) % size) + 18, y - 4, ((i * 23) % size) + 34, y);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  useEffect(() => () => rippleTex.dispose(), [rippleTex]);

  useFrame((_, delta) => {
    rippleTex.offset.x = (rippleTex.offset.x + delta * 0.08) % 1;
    rippleTex.offset.y = (rippleTex.offset.y + delta * 0.04) % 1;
  });

  if (!waterGeometry) return null;
  return (
    <mesh geometry={waterGeometry} receiveShadow>
      <meshStandardMaterial map={rippleTex} color="#3AA6C9" roughness={0.22} metalness={0.18} transparent opacity={0.86} />
    </mesh>
  );
};
