import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useFrame, useThree } from '@react-three/fiber';

export interface CameraFocusRequest {
  x: number;
  y: number;
  z: number;
  key: number;
}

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
  focusTarget?: CameraFocusRequest | null;
}> = ({ zoom, resetSignal, topDown, focusTarget }) => {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const { camera } = useThree();
  const prevZoomRef = useRef(zoom);
  const prevResetRef = useRef(resetSignal);
  const prevTopDownRef = useRef(topDown);
  const prevFocusKeyRef = useRef<number | null>(null);
  const activeGoalRef = useRef<{ target: THREE.Vector3; pos: THREE.Vector3 } | null>(null);

  useEffect(() => {
    if (resetSignal === prevResetRef.current && topDown === prevTopDownRef.current) return;
    prevResetRef.current = resetSignal;
    prevTopDownRef.current = topDown;
    activeGoalRef.current = null;
    camera.position.set(...(topDown ? TOP_DOWN_CAMERA_POS : DEFAULT_CAMERA_POS));
    if (controlsRef.current) {
      controlsRef.current.target.set(...DEFAULT_CAMERA_TARGET);
      controlsRef.current.update();
    }
  }, [camera, resetSignal, topDown]);

  useEffect(() => {
    if (!focusTarget || focusTarget.key === prevFocusKeyRef.current) return;
    prevFocusKeyRef.current = focusTarget.key;
    if (!controlsRef.current) return;
    const goalTarget = new THREE.Vector3(focusTarget.x, focusTarget.y, focusTarget.z);
    const offset = camera.position.clone().sub(controlsRef.current.target);
    const dist = Math.max(18, Math.min(48, offset.length()));
    if (offset.lengthSq() < 0.01) offset.set(1, 1, 1);
    offset.normalize().multiplyScalar(dist);
    activeGoalRef.current = { target: goalTarget, pos: goalTarget.clone().add(offset) };
  }, [camera, focusTarget]);

  useEffect(() => {
    if (zoom === prevZoomRef.current) return;
    prevZoomRef.current = zoom;
    if (!controlsRef.current) return;
    activeGoalRef.current = null;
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

  useFrame(() => {
    const goal = activeGoalRef.current;
    const ctrl = controlsRef.current;
    if (!goal || !ctrl) return;
    ctrl.target.lerp(goal.target, 0.14);
    camera.position.lerp(goal.pos, 0.14);
    ctrl.update();
    if (ctrl.target.distanceTo(goal.target) < 0.12 && camera.position.distanceTo(goal.pos) < 0.18) {
      ctrl.target.copy(goal.target);
      camera.position.copy(goal.pos);
      ctrl.update();
      activeGoalRef.current = null;
    }
  });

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
      onStart={() => { activeGoalRef.current = null; }}
    />
  );
};
