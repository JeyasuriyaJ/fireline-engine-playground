import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { AgentState, CellCoord } from '../../../types/simulation';
import {
  getAgentRouteColor,
  MOVEMENT_PATH_COLORS,
  sampleHeightAtXZ,
  WORLD_HALF_SPAN,
  type HeightField3D,
} from './coords';

interface TrailSegmentData {
  agentId: number;
  curve: THREE.CatmullRomCurve3;
  isSelected: boolean;
}

interface RouteSegmentData {
  agent: AgentState;
  curve: THREE.CatmullRomCurve3;
  color: string;
  isSelected: boolean;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
}

const CompletedTrail: React.FC<{ data: TrailSegmentData }> = ({ data }) => {
  const { tube } = useMemo(() => ({
    tube: new THREE.TubeGeometry(data.curve, 24, data.isSelected ? 0.08 : 0.055, 6, false),
  }), [data.curve, data.isSelected]);
  useEffect(() => () => tube.dispose(), [tube]);

  return (
    <mesh geometry={tube} renderOrder={3}>
      <meshBasicMaterial
        color={MOVEMENT_PATH_COLORS.completed}
        transparent
        opacity={data.isSelected ? 0.72 : 0.42}
      />
    </mesh>
  );
};

const ActiveRoute: React.FC<{ data: RouteSegmentData }> = ({ data }) => {
  const arrowRefs = useRef<Array<THREE.Mesh | null>>([]);
  const destRingRef = useRef<THREE.Mesh | null>(null);
  const { outerTube, innerTube } = useMemo(() => ({
    outerTube: new THREE.TubeGeometry(data.curve, 32, data.isSelected ? 0.17 : 0.125, 6, false),
    innerTube: new THREE.TubeGeometry(data.curve, 32, data.isSelected ? 0.11 : 0.078, 6, false),
  }), [data.curve, data.isSelected]);
  useEffect(() => () => { outerTube.dispose(); innerTube.dispose(); }, [outerTube, innerTube]);

  const tangentVec = useMemo(() => new THREE.Vector3(), []);
  const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const speed = data.isSelected ? 0.42 : 0.28;
    for (let i = 0; i < 3; i++) {
      const m = arrowRefs.current[i];
      if (!m) continue;
      const u = (t * speed + i / 3) % 1;
      m.position.copy(data.curve.getPointAt(u));
      data.curve.getTangentAt(u, tangentVec).normalize();
      quat.setFromUnitVectors(upVec, tangentVec);
      m.quaternion.copy(quat);
    }
    if (destRingRef.current) {
      const s = (data.isSelected ? 1.25 : 1) + Math.sin(t * 4 + data.agent.agent_id) * 0.2;
      destRingRef.current.scale.set(s, s, 1);
    }
  });

  return (
    <group>
      <mesh geometry={outerTube} renderOrder={4}>
        <meshBasicMaterial color="#070D0B" transparent opacity={data.isSelected ? 0.92 : 0.78} />
      </mesh>
      <mesh geometry={innerTube} renderOrder={5}>
        <meshBasicMaterial color={data.color} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(el) => { arrowRefs.current[i] = el; }} renderOrder={6}>
          <coneGeometry args={[data.isSelected ? 0.24 : 0.19, data.isSelected ? 0.56 : 0.46, 6]} />
          <meshBasicMaterial color="#FFFFFF" />
        </mesh>
      ))}
      <mesh position={[data.startPos.x, data.startPos.y + 0.04, data.startPos.z]}>
        <sphereGeometry args={[0.16, 8, 8]} />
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
  selectedCell?: CellCoord | null;
  visible: boolean;
}> = ({ agents, heightField, agentTrails, selectedCell = null, visible }) => {
  const { trails, routes } = useMemo(() => {
    if (!visible) return { trails: [] as TrailSegmentData[], routes: [] as RouteSegmentData[] };
    const tList: TrailSegmentData[] = [];
    const rList: RouteSegmentData[] = [];
    const toPoint = ([r, c]: CellCoord, yOff: number) => {
      const x = c + 0.5 - WORLD_HALF_SPAN;
      const z = r + 0.5 - WORLD_HALF_SPAN;
      return new THREE.Vector3(x, sampleHeightAtXZ(x, z, heightField) + yOff, z);
    };

    for (const agent of agents) {
      const isSelected = Boolean(
        selectedCell && selectedCell[0] === agent.position[0] && selectedCell[1] === agent.position[1],
      );
      // Completed observed movement trail (separated from planned route).
      const hist = agentTrails[agent.agent_id] ?? [];
      const dedupHist: CellCoord[] = [];
      for (const h of hist.slice(-12)) {
        const last = dedupHist[dedupHist.length - 1];
        if (!last || last[0] !== h[0] || last[1] !== h[1]) dedupHist.push(h);
      }
      if (dedupHist.length >= 2) {
        tList.push({
          agentId: agent.agent_id,
          curve: new THREE.CatmullRomCurve3(dedupHist.map((pt) => toPoint(pt, 0.18))),
          isSelected,
        });
      }

      // Active backend planned A* route (or current position -> target).
      let rawCoords: CellCoord[] = [];
      if (agent.route && agent.route.length >= 2) {
        rawCoords = agent.route;
      } else if (agent.target && (agent.target[0] !== agent.position[0] || agent.target[1] !== agent.position[1])) {
        rawCoords = [agent.position, agent.target];
      }
      if (rawCoords.length >= 2) {
        const points = rawCoords.map((pt) => toPoint(pt, 0.3));
        rList.push({
          agent,
          curve: new THREE.CatmullRomCurve3(points),
          color: getAgentRouteColor(agent),
          isSelected,
          startPos: points[0],
          endPos: points[points.length - 1],
        });
      }
    }
    return { trails: tList, routes: rList };
  }, [agentTrails, agents, heightField, selectedCell, visible]);

  if (!visible || (!trails.length && !routes.length)) return null;
  return (
    <group name="movement-paths-3d">
      {trails.map((trail) => <CompletedTrail key={`trail-${trail.agentId}`} data={trail} />)}
      {routes.map((route) => <ActiveRoute key={`route-${route.agent.agent_id}`} data={route} />)}
    </group>
  );
};
