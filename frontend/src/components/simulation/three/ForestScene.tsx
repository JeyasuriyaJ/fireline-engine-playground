import React, { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { Sky } from '@react-three/drei';
import type { AgentState, CellCoord, MapOverlayToggles, SimulationState } from '../../../types/simulation';
import { buildHeightField3D } from './coords';
import { TerrainMesh } from './TerrainMesh';
import { WaterBodies } from './WaterBodies';
import { TreeInstances } from './TreeInstances';
import { VegetationAndRocks } from './VegetationAndRocks';
import { FireEffects } from './FireEffects';
import { RiskOverlay } from './RiskOverlay';
import { AgentModels } from './AgentModels';
import { MovementPaths } from './MovementPaths';
import { WindFlow3D } from './WindFlow3D';
import { AssetAndDepotModels } from './AssetAndDepotModels';
import { DEFAULT_CAMERA_POS, SceneControls, type CameraFocusRequest } from './SceneControls';

interface ForestSceneProps {
  simulation: SimulationState | null;
  overlays: MapOverlayToggles;
  selectedCell: CellCoord | null;
  hoveredCell: CellCoord | null;
  ignitionPoints: CellCoord[];
  agentTrails: Record<number, CellCoord[]>;
  onHoverCell: (coord: CellCoord | null) => void;
  onSelectCell: (coord: CellCoord) => void;
  onSelectAgent: (agent: AgentState) => void;
  zoom: number;
  resetSignal: number;
  topDown?: boolean;
  compact?: boolean;
  isNightMode?: boolean;
  focusTarget?: CameraFocusRequest | null;
}

const SceneContent: React.FC<ForestSceneProps> = ({
  simulation, overlays, selectedCell, hoveredCell, ignitionPoints, agentTrails,
  onHoverCell, onSelectCell, onSelectAgent, zoom, resetSignal, topDown = false,
  isNightMode = false, focusTarget = null,
}) => {
  const heightField = useMemo(
    () => (simulation ? buildHeightField3D(simulation.environment) : null),
    [simulation?.environment],
  );
  if (!simulation || !heightField) return null;

  return (
    <>
      {isNightMode ? (
        <>
          <color attach="background" args={['#09131C']} />
          <fog attach="fog" args={['#0C1822', 78, 175]} />
          <ambientLight intensity={0.22} color="#8BAAC7" />
          <hemisphereLight args={['#3E5F82', '#12211A', 0.34]} />
          <directionalLight
            position={[-42, 58, -32]}
            intensity={0.48}
            color="#A7C7E7"
            castShadow
            shadow-mapSize={[1024, 1024]}
            shadow-camera-left={-40}
            shadow-camera-right={40}
            shadow-camera-top={40}
            shadow-camera-bottom={-40}
            shadow-camera-near={10}
            shadow-camera-far={165}
            shadow-bias={-0.0005}
          />
        </>
      ) : (
        <>
          <color attach="background" args={['#9FC6DC']} />
          <fog attach="fog" args={['#B7D2DE', 82, 185]} />
          <Sky distance={450} sunPosition={[55, 68, -45]} inclination={0.55} azimuth={0.28} turbidity={5} rayleigh={0.9} />
          <ambientLight intensity={0.44} color="#F2F7F0" />
          <hemisphereLight args={['#BFE3FF', '#3A5C32', 0.78]} />
          <directionalLight
            position={[-48, 64, -36]}
            intensity={1.55}
            color="#FFF4DA"
            castShadow
            shadow-mapSize={[1024, 1024]}
            shadow-camera-left={-40}
            shadow-camera-right={40}
            shadow-camera-top={40}
            shadow-camera-bottom={-40}
            shadow-camera-near={10}
            shadow-camera-far={165}
            shadow-bias={-0.0005}
          />
          <directionalLight position={[42, 28, 38]} intensity={0.35} color="#A8CBE3" />
        </>
      )}
      <SceneControls zoom={zoom} resetSignal={resetSignal} topDown={topDown} focusTarget={focusTarget} />
      <TerrainMesh
        simulation={simulation} heightField={heightField} showGridLines={overlays.gridLines}
        selectedCell={selectedCell} hoveredCell={hoveredCell} ignitionPoints={ignitionPoints}
        onHoverCell={onHoverCell} onClickCell={onSelectCell}
      />
      <WaterBodies heightField={heightField} />
      <RiskOverlay simulation={simulation} heightField={heightField} visible={overlays.riskHeatmap} />
      <TreeInstances simulation={simulation} heightField={heightField} />
      <VegetationAndRocks simulation={simulation} heightField={heightField} />
      <AssetAndDepotModels simulation={simulation} heightField={heightField} />
      <FireEffects
        simulation={simulation} heightField={heightField}
        showIntensity={overlays.fireIntensity} isNightMode={isNightMode}
      />
      <MovementPaths
        agents={simulation.agents} heightField={heightField} agentTrails={agentTrails}
        selectedCell={selectedCell}
        visible={overlays.agentMarkers && (overlays.agentRoutes ?? true)}
      />
      <AgentModels
        agents={simulation.agents} heightField={heightField} selectedCell={selectedCell}
        onSelectAgent={onSelectAgent} visible={overlays.agentMarkers}
      />
      <WindFlow3D windDirectionDeg={simulation.environment.wind_direction_deg} windSpeedMps={simulation.environment.wind_speed_mps} />
    </>
  );
};

class WebGLErrorBoundary extends React.Component<
  { fallback: React.ReactNode; onError?: () => void; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch() { this.props.onError?.(); }
  render() { return this.state.hasError ? this.props.fallback : this.props.children; }
}

export const ForestScene: React.FC<ForestSceneProps & { fallback2D?: React.ReactNode; onContextLost?: () => void }> = ({
  fallback2D = null, onContextLost, compact = false, ...props
}) => {
  const unmountedRef = React.useRef(false);
  const cleanupRef = React.useRef<(() => void) | null>(null);
  React.useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  return (
    <WebGLErrorBoundary fallback={fallback2D} onError={onContextLost}>
      <Canvas
        shadows="percentage"
        dpr={compact ? [1, 1.25] : [1, 1.5]}
        camera={{ position: DEFAULT_CAMERA_POS, fov: 40, near: 0.5, far: 400 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        className="h-full w-full"
        onCreated={({ gl }) => {
          const canvas = gl.domElement;
          const handler = (e: Event) => {
            e.preventDefault();
            if (!unmountedRef.current) onContextLost?.();
          };
          canvas.addEventListener('webglcontextlost', handler);
          cleanupRef.current = () => canvas.removeEventListener('webglcontextlost', handler);
        }}
      >
        <SceneContent {...props} compact={compact} />
      </Canvas>
    </WebGLErrorBoundary>
  );
};
