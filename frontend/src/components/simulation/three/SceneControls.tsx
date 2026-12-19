import React, { useEffect, useRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useThree } from '@react-three/fiber';

export const DEFAULT_CAMERA_POS: [number, number, number] = [42, 40, 44];
export const TOP_DOWN_CAMERA_POS: [number, number, number] = [0, 78, 0.1];
export const DEFAULT_CAMERA_TARGET: [number, number, number] = [0, 1.5, 0];
const BASE_DISTANCE = Math.hypot(
  DEFAULT_CAMERA_POS[0],
  DEFAULT_CAMERA_POS[1] - DEFAULT_CAMERA_TARGET[1],
  DEFAULT_CAMERA_POS[2],
);

export const SceneControls: React.FC<{
  zoom: number;
  resetSignal: number;
  topDown: boolean;
}> = ({ zoom, resetSignal, topDown }) => {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera } = useThree();
  const prevZoomRef = useRef(zoom);
  const prevResetRef = useRef(resetSignal);
  const prevTopDownRef = useRef(topDown);

  useEffect(() => {
    if (resetSignal === prevResetRef.current && topDown === prevTopDownRef.current) return;
    prevResetRef.current = resetSignal;
    prevTopDownRef.current = topDown;
    camera.position.set(...(topDown ? TOP_DOWN_CAMERA_POS : DEFAULT_CAMERA_POS));
    if (controlsRef.current) {
      controlsRef.current.target.set(...DEFAULT_CAMERA_TARGET);
      controlsRef.current.update();
    }
  }, [camera, resetSignal, topDown]);

  useEffect(() => {
    if (zoom === prevZoomRef.current) return;
    prevZoomRef.current = zoom;
    if (!controlsRef.current) return;
    const target = controlsRef.current.target;
    const dir = camera.position.clone().sub(target);
    const currentDist = Math.max(0.01, dir.length());
    const desiredDist = Math.max(14, Math.min(125, BASE_DISTANCE / Math.max(0.45, zoom)));
    if (Math.abs(desiredDist - currentDist) > 0.5) {
      dir.normalize().multiplyScalar(desiredDist);
      camera.position.copy(target).add(dir);
      controlsRef.current.update();
    }
  }, [camera, zoom]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      target={DEFAULT_CAMERA_TARGET}
      minDistance={12}
      maxDistance={128}
      minPolarAngle={0.05}
      maxPolarAngle={Math.PI / 2 - 0.14}
      screenSpacePanning={false}
    />
  );
};
