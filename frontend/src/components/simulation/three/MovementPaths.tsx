import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { AgentState, CellCoord } from '../../../types/simulation';
import { getAgentRouteColor, sampleHeightAtXZ, WORLD_HALF_SPAN, type HeightField3D } from './coords';

interface RouteSegmentData {
  agent: AgentState;
  curve: THREE.CatmullRomCurve3;
  color: string;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
}

const SingleRoute: React.FC<{ data: RouteSegmentData }> = ({ data }) => {
  const arrowRefs = useRef<Array<THREE.Mesh | null>>([]);
  const destRingRef = useRef<THREE.Mesh | null>(null);
  const { outerTube, innerTube } = useMemo(() => ({
    outerTube: new THREE.TubeGeometry(data.curve, 32, 0.13, 6, false),
    innerTube: new THREE.TubeGeometry(data.curve, 32, 0.08, 6, false),
  }), [data.curve]);
  useEffect(() => () => { outerTube.dispose(); innerTube.dispose(); }, [outerTube, innerTube]);

  const tangentVec = useMemo(() => new THREE.Vector3(), []);
  const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    for (let i = 0; i < 3; i++) {
      const m = arrowRefs.current[i];
      if (!m) continue;
      const u = (t * 0.28 + i / 3) % 1;
      m.position.copy(data.curve.getPointAt(u));
      data.curve.getTangentAt(u, tangentVec).normalize();
      quat.setFromUnitVectors(upVec, tangentVec);
      m.quaternion.copy(quat);
    }
    if (destRingRef.current) {
      const s = 1 + Math.sin(t * 4 + data.agent.agent_id) * 0.2;
      destRingRef.current.scale.set(s, s, 1);
    }
  });

  return (
    <group>
      <mesh geometry={outerTube} renderOrder={4}>
        <meshBasicMaterial color="#070D0B" transparent opacity={0.8} />
      </mesh>
      <mesh geometry={innerTube} renderOrder={5}>
        <meshBasicMaterial color={data.color} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(el) => { arrowRefs.current[i] = el; }} renderOrder={6}>
          <coneGeometry args={[0.2, 0.48, 6]} />
          <meshBasicMaterial color="#FFFFFF" />
        </mesh>
      ))}
      <mesh position={[data.startPos.x, data.startPos.y + 0.04, data.startPos.z]}>
        <sphereGeometry args={[0.18, 8, 8]} />
        <meshBasicMaterial color={data.color} />
      </mesh>
      <group position={[data.endPos.x, data.endPos.y, data.endPos.z]}>
        <mesh ref={destRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
          <ringGeometry args={[0.3, 0.48, 20]} />
          <meshBasicMaterial color={data.color} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 0.3, 0]}>
          <octahedronGeometry args={[0.18, 0]} />
          <meshBasicMaterial color="#FFFFFF" />
        </mesh>
      </group>
    </group>
  );
};

export const MovementPaths: React.FC<{
  agents: AgentState[];
  heightField: HeightField3D;
  agentTrails: Record<number, CellCoord[]>;
  visible: boolean;
}> = ({ agents, heightField, agentTrails, visible }) => {
  const routes = useMemo<RouteSegmentData[]>(() => {
    if (!visible) return [];
    const list: RouteSegmentData[] = [];
    for (const agent of agents) {
      const color = getAgentRouteColor(agent);
      // Prefer the backend's actual planned A* route; fallback to observed trail + target.
      let rawCoords: CellCoord[] = [];
      if (agent.route && agent.route.length >= 2) {
        rawCoords = agent.route;
      } else {
        const hist = agentTrails[agent.agent_id] ?? [];
        for (const h of hist.slice(-8)) {
          const last = rawCoords[rawCoords.length - 1];
          if (!last || last[0] !== h[0] || last[1] !== h[1]) rawCoords.push(h);
        }
        const lastH = rawCoords[rawCoords.length - 1];
        if (!lastH || lastH[0] !== agent.position[0] || lastH[1] !== agent.position[1]) rawCoords.push(agent.position);
        if (agent.target) {
          const lastP = rawCoords[rawCoords.length - 1];
          if (!lastP || lastP[0] !== agent.target[0] || lastP[1] !== agent.target[1]) rawCoords.push(agent.target);
        }
      }
      if (rawCoords.length < 2) continue;

      const points = rawCoords.map(([r, c]) => {
        const x = c + 0.5 - WORLD_HALF_SPAN;
        const z = r + 0.5 - WORLD_HALF_SPAN;
        return new THREE.Vector3(x, sampleHeightAtXZ(x, z, heightField) + 0.28, z);
      });
      list.push({
        agent,
        curve: new THREE.CatmullRomCurve3(points),
        color,
        startPos: points[0],
        endPos: points[points.length - 1],
      });
    }
    return list;
  }, [agentTrails, agents, heightField, visible]);

  if (!visible || !routes.length) return null;
  return (
    <group name="movement-paths-3d">
      {routes.map((route) => <SingleRoute key={`route-${route.agent.agent_id}`} data={route} />)}
    </group>
  );
};
