import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

export const WindFlow3D: React.FC<{ windDirectionDeg: number; windSpeedMps: number }> = ({
  windDirectionDeg, windSpeedMps,
}) => {
  const arrowRefs = useRef<Array<THREE.Group | null>>([]);
  const dir = useMemo(() => {
    const toRad = (((windDirectionDeg + 180) % 360) * Math.PI) / 180;
    return { dx: Math.sin(toRad), dz: -Math.cos(toRad), yaw: Math.atan2(Math.sin(toRad), -Math.cos(toRad)) };
  }, [windDirectionDeg]);
  const speed = Math.max(0.4, windSpeedMps * 0.16);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const travel = 46;
    for (let i = 0; i < 4; i++) {
      const mesh = arrowRefs.current[i];
      if (!mesh) continue;
      const offset = (i - 1.5) * 11;
      const progress = ((t * speed * 1.4 + i * 0.25) % 1) - 0.5;
      mesh.position.set(dir.dx * progress * travel - dir.dz * offset, 8.8, dir.dz * progress * travel + dir.dx * offset);
      mesh.rotation.set(0, dir.yaw, 0);
    }
  });

  return (
    <group name="wind-flow-3d">
      {[0, 1, 2, 3].map((idx) => (
        <group key={`wind-arrow-${idx}`} ref={(el) => { arrowRefs.current[idx] = el; }}>
          <mesh position={[0, 0, -0.7]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.08, 0.08, 2.8, 6]} />
            <meshBasicMaterial color="#22D3EE" transparent opacity={0.48} />
          </mesh>
          <mesh position={[0, 0, 0.95]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.36, 0.95, 6]} />
            <meshBasicMaterial color="#38BDF8" transparent opacity={0.68} />
          </mesh>
        </group>
      ))}
    </group>
  );
};
