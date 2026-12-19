import React from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import type { SimulationState } from '../../../types/simulation';
import { sampleHeightAtXZ, WORLD_HALF_SPAN, type HeightField3D } from './coords';

/**
 * Low-poly refill depots and optional explicitly labelled vulnerable asset zones.
 * Driven strictly by backend `refill_depots` and `vulnerability_layer`.
 */
export const AssetAndDepotModels: React.FC<{
  simulation: SimulationState;
  heightField: HeightField3D;
}> = ({ simulation, heightField }) => {
  return (
    <group name="assets-and-depots-3d">
      {(simulation.refill_depots ?? []).map((depot, i) => {
        const x = depot.position[1] + 0.5 - WORLD_HALF_SPAN;
        const z = depot.position[0] + 0.5 - WORLD_HALF_SPAN;
        const y = sampleHeightAtXZ(x, z, heightField);
        const stocked = depot.remaining_stock > 0;
        return (
          <group key={`depot-${i}`} position={[x, y, z]}>
            <mesh position={[0, 0.1, 0]} castShadow>
              <boxGeometry args={[0.92, 0.2, 0.92]} />
              <meshStandardMaterial color="#1E293B" roughness={0.75} />
            </mesh>
            <mesh position={[0, 0.55, 0]} castShadow>
              <cylinderGeometry args={[0.34, 0.34, 0.72, 10]} />
              <meshStandardMaterial color={stocked ? '#38BDF8' : '#64748B'} emissive={stocked ? '#0EA5E9' : '#000000'} emissiveIntensity={stocked ? 0.25 : 0} roughness={0.3} metalness={0.25} />
            </mesh>
            <Html position={[0, 1.25, 0]} center zIndexRange={[8, 0]}>
              <div className="pointer-events-none whitespace-nowrap rounded border border-cyan-400/50 bg-[#0B1210]/85 px-1 py-0.5 font-mono text-[7px] font-semibold leading-none text-cyan-200">
                D:{depot.remaining_stock.toFixed(0)}
              </div>
            </Html>
          </group>
        );
      })}

      {(simulation.vulnerability_layer?.assets ?? []).map((asset) => {
        const x = asset.center[1] + 0.5 - WORLD_HALF_SPAN;
        const z = asset.center[0] + 0.5 - WORLD_HALF_SPAN;
        const y = sampleHeightAtXZ(x, z, heightField);
        const ringColor = asset.kind === 'settlement' ? '#FACC15' : asset.kind === 'station' ? '#22D3EE' : '#A78BFA';
        const rad = Math.max(0.9, asset.radius_cells + 0.35);
        const shortLabel = asset.label.replace(/\s*\(Synthetic\)/i, '');
        return (
          <group key={asset.id} position={[x, y, z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.14, 0]}>
              <ringGeometry args={[rad - 0.1, rad + 0.08, 32]} />
              <meshBasicMaterial color={ringColor} side={THREE.DoubleSide} transparent opacity={0.82} />
            </mesh>
            {asset.kind === 'settlement' && (
              <group>
                {[[-0.45, -0.35], [0.42, -0.25], [0, 0.45]].map(([hx, hz], idx) => (
                  <group key={idx} position={[hx, 0, hz]}>
                    <mesh position={[0, 0.28, 0]} castShadow>
                      <boxGeometry args={[0.52, 0.48, 0.46]} />
                      <meshStandardMaterial color="#E5E7EB" roughness={0.7} />
                    </mesh>
                    <mesh position={[0, 0.65, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
                      <coneGeometry args={[0.45, 0.34, 4]} />
                      <meshStandardMaterial color="#B45309" roughness={0.8} />
                    </mesh>
                  </group>
                ))}
              </group>
            )}
            {asset.kind === 'station' && (
              <group>
                <mesh position={[0, 0.36, 0]} castShadow>
                  <boxGeometry args={[0.78, 0.62, 0.68]} />
                  <meshStandardMaterial color="#E0F2FE" roughness={0.5} />
                </mesh>
                <mesh position={[0, 0.72, 0]}>
                  <boxGeometry args={[0.88, 0.12, 0.78]} />
                  <meshStandardMaterial color="#0284C7" roughness={0.4} />
                </mesh>
              </group>
            )}
            {asset.kind === 'corridor' && (
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.16, 0]}>
                <planeGeometry args={[1.6, 0.55]} />
                <meshStandardMaterial color="#475569" roughness={0.95} />
              </mesh>
            )}
            <Html position={[0, 1.35, 0]} center zIndexRange={[8, 0]}>
              <div
                className="pointer-events-none whitespace-nowrap rounded border px-1 py-0.5 text-[7px] font-semibold leading-none shadow"
                style={{ backgroundColor: 'rgba(11,18,16,0.82)', borderColor: ringColor, color: ringColor }}
              >
                {shortLabel} (syn)
              </div>
            </Html>
          </group>
        );
      })}
    </group>
  );
};
