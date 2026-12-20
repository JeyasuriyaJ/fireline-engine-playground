import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type { AgentState, AgentStatus, CellCoord } from '../../../types/simulation';
import { sampleHeightAtXZ, WORLD_HALF_SPAN, type HeightField3D } from './coords';

const STATUS_COLOR: Record<AgentStatus, string> = {
  available: '#22C55E',
  moving: '#00E5FF',
  suppressing: '#38BDF8',
  refilling: '#F59E0B',
  cooling_down: '#94A39A',
  unavailable: '#EF4444',
};

/** Animated water suppression arc strictly shown when last_action is 'suppress'. */
const WaterArc: React.FC<{
  from: [number, number, number];
  to: [number, number, number];
}> = ({ from, to }) => {
  const dropRefs = useRef<Array<THREE.Mesh | null>>([]);
  const curve = useMemo(() => {
    const midX = (from[0] + to[0]) / 2;
    const midZ = (from[2] + to[2]) / 2;
    const midY = Math.max(from[1], to[1]) + 1.45;
    return new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(from[0], from[1] + 0.8, from[2]),
      new THREE.Vector3(midX, midY, midZ),
      new THREE.Vector3(to[0], to[1] + 0.25, to[2]),
    );
  }, [from, to]);

  const tubeGeo = useMemo(() => new THREE.TubeGeometry(curve, 18, 0.085, 6, false), [curve]);
  useEffect(() => () => tubeGeo.dispose(), [tubeGeo]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    for (let i = 0; i < 4; i++) {
      const m = dropRefs.current[i];
      if (!m) continue;
      const u = (t * 1.45 + i * 0.25) % 1;
      m.position.copy(curve.getPointAt(u));
    }
  });

  return (
    <group>
      <mesh geometry={tubeGeo} renderOrder={6}>
        <meshBasicMaterial color="#7DD3FC" transparent opacity={0.82} />
      </mesh>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} ref={(el) => { dropRefs.current[i] = el; }} renderOrder={7}>
          <sphereGeometry args={[0.14, 8, 8]} />
          <meshBasicMaterial color="#E0F2FE" />
        </mesh>
      ))}
    </group>
  );
};

/** Ground firefighter character model (red helmet, turnout gear, SCBA tank). */
const FirefighterUnit3D: React.FC<{
  agent: AgentState;
  heightField: HeightField3D;
  isSelected: boolean;
  onSelect: () => void;
}> = ({ agent, heightField, isSelected, onSelect }) => {
  const unitRef = useRef<THREE.Group | null>(null);
  const beaconRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const [ar, ac] = agent.position;
  const x = ac + 0.5 - WORLD_HALF_SPAN;
  const z = ar + 0.5 - WORLD_HALF_SPAN;
  const groundY = sampleHeightAtXZ(x, z, heightField);
  const isFailed = agent.status === 'unavailable';
  const statusColor = STATUS_COLOR[agent.status];
  const yaw = agent.target ? Math.atan2(agent.target[1] - ac, agent.target[0] - ar) : 0;

  const suppressTo = useMemo<[number, number, number] | null>(() => {
    if (isFailed || agent.last_action?.action_type !== 'suppress') return null;
    const [tr, tc] = agent.last_action.target;
    const tx = tc + 0.5 - WORLD_HALF_SPAN;
    const tz = tr + 0.5 - WORLD_HALF_SPAN;
    return [tx, sampleHeightAtXZ(tx, tz, heightField), tz];
  }, [agent.last_action, heightField]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (beaconRef.current) {
      beaconRef.current.emissiveIntensity = Math.sin(t * 6 + agent.agent_id * 2) > 0 ? 1.5 : 0.45;
    }
    if (unitRef.current) {
      // Smooth slight breathing / alert bob when active.
      unitRef.current.position.y = groundY + (agent.status === 'moving' ? Math.abs(Math.sin(t * 7 + agent.agent_id)) * 0.08 : 0);
    }
  });

  const handleClick = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    onSelect();
  };

  return (
    <group>
      {suppressTo && <WaterArc from={[x, groundY, z]} to={suppressTo} />}
      <group position={[x, 0, z]}>
        {/* Ground status / selection ring */}
        <mesh position={[0, groundY + 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]} onClick={handleClick}>
          <ringGeometry args={[isSelected ? 0.66 : 0.5, isSelected ? 0.92 : 0.7, 24]} />
          <meshBasicMaterial color={isSelected ? '#22D3EE' : statusColor} side={THREE.DoubleSide} transparent opacity={isSelected ? 0.95 : 0.8} />
        </mesh>

        {/* Ground-crew firefighter figure */}
        <group ref={unitRef} position={[0, groundY, 0]} rotation={[0, yaw, 0]} onClick={handleClick} scale={1.15}>
          {/* Boots / legs */}
          <mesh position={[-0.14, 0.24, 0]} castShadow>
            <boxGeometry args={[0.16, 0.46, 0.2]} />
            <meshStandardMaterial color="#1E293B" roughness={0.85} />
          </mesh>
          <mesh position={[0.14, 0.24, 0]} castShadow>
            <boxGeometry args={[0.16, 0.46, 0.2]} />
            <meshStandardMaterial color="#1E293B" roughness={0.85} />
          </mesh>
          {/* High-vis turnout coat with reflective stripe */}
          <mesh position={[0, 0.72, 0]} castShadow>
            <boxGeometry args={[0.52, 0.56, 0.34]} />
            <meshStandardMaterial color={isFailed ? '#475569' : '#F97316'} roughness={0.55} />
          </mesh>
          <mesh position={[0, 0.64, 0]}>
            <boxGeometry args={[0.54, 0.08, 0.36]} />
            <meshStandardMaterial color={isFailed ? '#EF4444' : '#FDE047'} emissive={isFailed ? '#EF4444' : '#FACC15'} emissiveIntensity={isFailed ? 0.8 : 0.28} />
          </mesh>
          {/* SCBA air tank backpack */}
          <mesh position={[0, 0.74, -0.24]} castShadow>
            <cylinderGeometry args={[0.12, 0.12, 0.44, 8]} />
            <meshStandardMaterial color="#E2E8F0" roughness={0.35} metalness={0.35} />
          </mesh>
          {/* Head & iconic red helmet */}
          <mesh position={[0, 1.15, 0]} castShadow>
            <sphereGeometry args={[0.18, 10, 10]} />
            <meshStandardMaterial color="#F1C27D" roughness={0.65} />
          </mesh>
          <mesh position={[0, 1.24, -0.02]} castShadow>
            <cylinderGeometry args={[0.2, 0.27, 0.17, 10]} />
            <meshStandardMaterial color={isFailed ? '#64748B' : '#DC2626'} roughness={0.35} metalness={0.15} />
          </mesh>
          {isFailed && (
            <group position={[0, 1.72, 0]}>
              <mesh rotation={[0, 0, Math.PI / 4]}>
                <boxGeometry args={[0.72, 0.14, 0.14]} />
                <meshStandardMaterial color="#EF4444" emissive="#EF4444" emissiveIntensity={1.4} />
              </mesh>
              <mesh rotation={[0, 0, -Math.PI / 4]}>
                <boxGeometry args={[0.72, 0.14, 0.14]} />
                <meshStandardMaterial color="#EF4444" emissive="#EF4444" emissiveIntensity={1.4} />
              </mesh>
            </group>
          )}
          {/* Compact nozzle / hose held forward */}
          <mesh position={[0.3, 0.68, 0.28]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.045, 0.055, 0.42, 6]} />
            <meshStandardMaterial color="#38BDF8" roughness={0.3} metalness={0.4} />
          </mesh>
          {/* Subtle top visibility beacon */}
          <mesh position={[0, 1.5, 0]}>
            <sphereGeometry args={[0.085, 8, 8]} />
            <meshStandardMaterial ref={beaconRef} color={statusColor} emissive={statusColor} emissiveIntensity={1.1} />
          </mesh>
        </group>

        {/* Compact pill badge (ID + remaining resource) */}
        <Html position={[0, groundY + 2.05, 0]} center zIndexRange={[20, 0]}>
          <div className="pointer-events-none flex flex-col items-center gap-0.5">
            <div
              className="flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 font-mono text-[8px] font-bold leading-none text-[#F1F5F2] shadow"
              style={{
                backgroundColor: 'rgba(11,18,16,0.88)',
                borderColor: isSelected ? '#22D3EE' : statusColor,
              }}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: statusColor }} />
              {isFailed
                ? `F${agent.agent_id} · FAILED`
                : isSelected
                  ? `F${agent.agent_id} · ${agent.remaining_resources}/${agent.max_resources}`
                  : `F${agent.agent_id}`}
            </div>
            {isSelected && (
              <div className="w-40 rounded-lg border border-cyan-400/60 bg-[#0B1210]/95 p-1.5 text-left text-[9px] text-[#F1F5F2] shadow-xl">
                <div className="font-semibold text-cyan-300">
                  F{agent.agent_id} · [{agent.position[0]}, {agent.position[1]}] · {agent.remaining_resources}/{agent.max_resources}
                </div>
                <div className="text-[#94A39A] uppercase">{agent.status}</div>
                {agent.last_action?.reason && (
                  <div className="mt-0.5 border-t border-[#23382F] pt-0.5 leading-tight text-[#D2DCD6]">
                    {agent.last_action.reason}
                  </div>
                )}
              </div>
            )}
          </div>
        </Html>
      </group>
    </group>
  );
};

export const AgentModels: React.FC<{
  agents: AgentState[];
  heightField: HeightField3D;
  selectedCell: CellCoord | null;
  onSelectAgent: (agent: AgentState) => void;
  visible: boolean;
}> = ({ agents, heightField, selectedCell, onSelectAgent, visible }) => {
  if (!visible || !agents.length) return null;
  return (
    <group name="agent-models-3d">
      {agents.map((agent) => (
        <FirefighterUnit3D
          key={agent.agent_id}
          agent={agent}
          heightField={heightField}
          isSelected={
            selectedCell !== null &&
            selectedCell[0] === agent.position[0] &&
            selectedCell[1] === agent.position[1]
          }
          onSelect={() => onSelectAgent(agent)}
        />
      ))}
    </group>
  );
};
