import { renderForest } from './forest';
import { ForestScene } from './three/ForestScene';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CELL_STATE_COLORS,
  CellState,
  GRID_COLS,
  GRID_ROWS,
  type AgentState,
  type AgentStatus,
  type CellCoord,
  type MapOverlayToggles,
  type SimulationState,
} from '../../types/simulation';
import { WindIndicator } from './WindIndicator';
import { MapCompass } from './MapCompass';
import { MiniMap } from './MiniMap';
import { WORLD_HALF_SPAN } from './three/coords';
import type { CameraFocusRequest } from './three/SceneControls';

interface SimulationMapProps {
  simulation: SimulationState | null;
  focusedAgent?: number;
  onSelectAgent?: (position: CellCoord, id: number) => void;
  forestMode?: boolean;
  overlays: MapOverlayToggles;
  selectedCell: CellCoord | null;
  onSelectCell: (coord: CellCoord) => void;
  ignitionPoints?: CellCoord[];
  ignitionSelectMode?: boolean;
  onAddOrToggleIgnition?: (coord: CellCoord) => void;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  pan: { x: number; y: number };
  onPanChange: (pan: { x: number; y: number }) => void;
  title?: string;
  badge?: string;
  heightClass?: string;
  showWindOverlay?: boolean;
  renderMode?: '3d' | '2d';
  compact3D?: boolean;
}

const AGENT_STATUS_FILL: Record<AgentStatus, string> = {
  available: '#22C55E',
  moving: '#22D3EE',
  suppressing: '#3B82F6',
  refilling: '#F59E0B',
  cooling_down: '#94A39A',
  unavailable: '#EF4444',
};

function interpolateColor(t: number): string {
  const v = Math.max(0, Math.min(1, t));
  if (v < 0.5) {
    // Orange (#FF6B35) -> Critical Red (#EF4444)
    const k = v * 2;
    const r = Math.round(255 + (239 - 255) * k);
    const g = Math.round(107 + (68 - 107) * k);
    const b = Math.round(53 + (68 - 53) * k);
    return `rgb(${r},${g},${b})`;
  }
  // Critical Red (#EF4444) -> Hot Yellow (#FDE047)
  const k = (v - 0.5) * 2;
  const r = Math.round(239 + (253 - 239) * k);
  const g = Math.round(68 + (224 - 68) * k);
  const b = Math.round(68 + (71 - 68) * k);
  return `rgb(${r},${g},${b})`;
}

export const SimulationMap: React.FC<SimulationMapProps> = ({
  simulation,
  focusedAgent,
  onSelectAgent,
  forestMode = true,
  overlays,
  selectedCell,
  onSelectCell,
  ignitionPoints = [],
  ignitionSelectMode = false,
  onAddOrToggleIgnition,
  zoom,
  onZoomChange,
  pan,
  onPanChange,
  title,
  badge,
  heightClass = 'h-[480px] sm:h-[540px] xl:h-[580px]',
  showWindOverlay = true,
  renderMode,
  compact3D = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [internalMode, setInternalMode] = useState<'3d' | '2d'>('3d');
  const [webglFailed, setWebglFailed] = useState(false);
  const [topDown, setTopDown] = useState(false);
  const [isNightMode, setIsNightMode] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [focusTarget, setFocusTarget] = useState<CameraFocusRequest | null>(null);
  const focusKeyRef = useRef(0);
  const activeMode: '3d' | '2d' = webglFailed ? '2d' : (renderMode ?? internalMode);
  const focusCameraOnCell = useCallback((coord: CellCoord) => {
    focusKeyRef.current += 1;
    setFocusTarget({
      x: coord[1] + 0.5 - WORLD_HALF_SPAN,
      y: 1.5,
      z: coord[0] + 0.5 - WORLD_HALF_SPAN,
      key: focusKeyRef.current,
    });
    onSelectCell(coord);
  }, [onSelectCell]);
  useEffect(() => {
    if (renderMode === '3d') setWebglFailed(false);
  }, [renderMode]);
  const trailsRef = useRef<{ runId: string; trails: Record<number, CellCoord[]> }>({ runId: '', trails: {} });
  const agentTrails = useMemo(() => {
    if (!simulation) return {};
    if (trailsRef.current.runId !== simulation.id || simulation.step === 0) {
      trailsRef.current = { runId: simulation.id, trails: {} };
    }
    for (const a of simulation.agents) {
      const list = trailsRef.current.trails[a.agent_id] ?? [];
      const last = list[list.length - 1];
      if (!last || last[0] !== a.position[0] || last[1] !== a.position[1]) {
        trailsRef.current.trails[a.agent_id] = [...list.slice(-11), a.position];
      }
    }
    return { ...trailsRef.current.trails };
  }, [simulation]);
  const handleSelect3DCell = useCallback((coord: CellCoord) => {
    if (ignitionSelectMode && onAddOrToggleIgnition) onAddOrToggleIgnition(coord);
    onSelectCell(coord);
  }, [ignitionSelectMode, onAddOrToggleIgnition, onSelectCell]);
  const handleSelect3DAgent = useCallback((agent: AgentState) => {
    if (onSelectAgent) onSelectAgent(agent.position, agent.agent_id);
    focusCameraOnCell(agent.position);
  }, [onSelectAgent, focusCameraOnCell]);
  const terrain = useMemo(() => simulation && forestMode && !overlays.riskHeatmap ? renderForest(simulation) : null, [simulation, forestMode, overlays.riskHeatmap]);
  const hotCells = useMemo(() => simulation?.cell_states.flatMap((row, r) =>
    row.flatMap((cell, c) => cell === CellState.BURNING ? [{r, c, intensity: simulation.fire_intensity[r][c]}] : [])) ?? [], [simulation]);
  const [sprite, setSprite] = useState<HTMLImageElement>();
  const [motion, setMotion] = useState(1);
  useEffect(() => {
    const image = new Image();
    image.onload = () => setSprite(image);
    image.src = `${import.meta.env.BASE_URL}firefighter.svg`;
    return () => { image.onload = null; };
  }, []);
  useEffect(() => {
    if (!simulation?.step || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setMotion(1);
      return;
    }
    const start = performance.now();
    let frame = 0;
    setMotion(0);
    const animate = (now: number) => {
      const progress = Math.min(1, (now - start) / 600);
      setMotion(progress);
      if (progress < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [simulation?.id, simulation?.step]);
  const [containerSize, setContainerSize] = useState({ width: 640, height: 520 });
  const [hoveredCell, setHoveredCell] = useState<CellCoord | null>(null);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    startPanX: 0,
    startPanY: 0,
  });

  // Track container size cleanly via ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setContainerSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Compute grid screen projection geometry
  const getGridMetrics = useCallback(() => {
    const pad = 16;
    const baseSize = Math.max(
      128,
      Math.min(containerSize.width - pad * 2, containerSize.height - pad * 2)
    );
    const gridPx = baseSize * zoom;
    const cellPx = gridPx / GRID_COLS;
    const originX = (containerSize.width - gridPx) / 2 + pan.x;
    const originY = (containerSize.height - gridPx) / 2 + pan.y;
    return { gridPx, cellPx, originX, originY };
  }, [containerSize.height, containerSize.width, pan.x, pan.y, zoom]);

  const clientToCell = useCallback(
    (clientX: number, clientY: number): CellCoord | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const { originX, originY, cellPx } = getGridMetrics();
      const col = Math.floor((x - originX) / cellPx);
      const row = Math.floor((y - originY) / cellPx);
      if (row >= 0 && row < GRID_ROWS && col >= 0 && col < GRID_COLS) {
        return [row, col];
      }
      return null;
    },
    [getGridMetrics]
  );

  // Main Canvas draw loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.floor(containerSize.width * dpr));
    const height = Math.max(1, Math.floor(containerSize.height * dpr));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Backdrop
    ctx.fillStyle = '#070D0B';
    ctx.fillRect(0, 0, containerSize.width, containerSize.height);

    const { gridPx, cellPx, originX, originY } = getGridMetrics();

    if (!simulation) {
      // Render subtle empty 64x64 grid frame when no simulation snapshot loaded
      ctx.strokeStyle = '#1E322A';
      ctx.lineWidth = 1;
      ctx.strokeRect(originX, originY, gridPx, gridPx);
      ctx.fillStyle = '#94A39A';
      ctx.font = '13px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        'No simulation snapshot loaded — configure & initialize a run',
        containerSize.width / 2,
        containerSize.height / 2
      );
      return;
    }

    const { cell_states, fire_intensity, environment, risk_map, agents } = simulation;

    if (terrain) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(terrain, originX, originY, gridPx, gridPx);
      for (const {r, c, intensity} of hotCells) {
        const x = originX + (c + .5) * cellPx;
        const y = originY + (r + .75) * cellPx;
        const tip = cellPx * (.55 + intensity * .35 + .12 * Math.sin(motion * Math.PI * 6 + r + c));
        ctx.fillStyle = 'rgba(147, 153, 153, .26)';
        ctx.beginPath();
        ctx.arc(x + cellPx * .22, y - tip, cellPx * .28, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ed7131';
        ctx.beginPath();
        ctx.moveTo(x - cellPx * .36, y);
        ctx.quadraticCurveTo(x - cellPx * .48, y - tip * .5, x, y - tip);
        ctx.quadraticCurveTo(x + cellPx * .5, y - tip * .42, x + cellPx * .36, y);
        ctx.fill();
        ctx.fillStyle = '#ffca65';
        ctx.fillRect(x - cellPx * .12, y - tip * .42, cellPx * .24, tip * .42);
      }
    } else for (let r = 0; r < GRID_ROWS; r++) {
      const y = originY + r * cellPx;
      if (y + cellPx < 0 || y > containerSize.height) continue;

      for (let c = 0; c < GRID_COLS; c++) {
        const x = originX + c * cellPx;
        if (x + cellPx < 0 || x > containerSize.width) continue;

        const state = cell_states[r][c];
        if (state === CellState.UNBURNED) {
          // Subtle vegetation shading within forest green family
          const veg = environment.vegetation_density[r]?.[c] ?? 0.5;
          const g = Math.round(62 + veg * 38);
          const red = Math.round(20 + veg * 12);
          const b = Math.round(44 + veg * 18);
          ctx.fillStyle = `rgb(${red},${g},${b})`;
        } else {
          ctx.fillStyle = CELL_STATE_COLORS[state];
        }
        ctx.fillRect(x, y, cellPx + 0.35, cellPx + 0.35);

        // 2. Predictive risk heatmap overlay (Member 2)
        if (overlays.riskHeatmap && risk_map && state !== CellState.NON_BURNABLE) {
          const score = risk_map.scores[r]?.[c] ?? 0;
          if (score > 0.12) {
            if (score < 0.65) {
              const alpha = 0.12 + score * 0.48;
              ctx.fillStyle = `rgba(34, 211, 238, ${alpha.toFixed(3)})`;
            } else {
              const alpha = 0.28 + (score - 0.65) * 0.72;
              ctx.fillStyle = `rgba(245, 158, 11, ${Math.min(0.68, alpha).toFixed(3)})`;
            }
            ctx.fillRect(x, y, cellPx + 0.35, cellPx + 0.35);
          }
        }

        // 3. Fire intensity thermal overlay
        if (overlays.fireIntensity && state === CellState.BURNING) {
          const intensity = fire_intensity[r]?.[c] ?? 0.5;
          ctx.fillStyle = interpolateColor(intensity);
          ctx.fillRect(x, y, cellPx + 0.35, cellPx + 0.35);
        }
      }
    }

    // 4. Grid boundaries (explicit when zoomed in or toggled on)
    const shouldDrawGrid = overlays.gridLines || zoom >= 1.75;
    if (shouldDrawGrid && cellPx >= 4.5) {
      ctx.strokeStyle =
        zoom >= 2.0 ? 'rgba(148, 163, 154, 0.20)' : 'rgba(148, 163, 154, 0.10)';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      for (let i = 0; i <= GRID_COLS; i++) {
        const vx = originX + i * cellPx;
        ctx.moveTo(vx, originY);
        ctx.lineTo(vx, originY + gridPx);
      }
      for (let i = 0; i <= GRID_ROWS; i++) {
        const hy = originY + i * cellPx;
        ctx.moveTo(originX, hy);
        ctx.lineTo(originX + gridPx, hy);
      }
      ctx.stroke();
    }

    // Outer tactical perimeter frame
    ctx.strokeStyle = '#2D4D3F';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(originX, originY, gridPx, gridPx);

    // 4b. Optional synthetic/organiser vulnerability asset overlay
    if (simulation.vulnerability_layer?.assets?.length) {
      for (const asset of simulation.vulnerability_layer.assets) {
        const ax = originX + (asset.center[1] + 0.5) * cellPx;
        const ay = originY + (asset.center[0] + 0.5) * cellPx;
        const rad = Math.max(cellPx * 0.6, (asset.radius_cells + 0.35) * cellPx);
        ctx.save();
        ctx.fillStyle = asset.kind === 'settlement'
          ? 'rgba(250, 204, 21, 0.16)'
          : asset.kind === 'station'
            ? 'rgba(34, 211, 238, 0.16)'
            : 'rgba(167, 139, 250, 0.16)';
        ctx.strokeStyle = asset.kind === 'settlement'
          ? 'rgba(250, 204, 21, 0.85)'
          : asset.kind === 'station'
            ? 'rgba(34, 211, 238, 0.85)'
            : 'rgba(167, 139, 250, 0.85)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(ax, ay, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        // Crisp minimal asset glyph
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(ax, ay, Math.max(5, cellPx * 0.45), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.font = '600 9px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fefce8';
        const tag = asset.kind === 'settlement' ? 'V' : asset.kind === 'station' ? 'C' : 'R';
        ctx.fillText(tag, ax, ay + 3);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
        const shortLabel = asset.label.replace(/\s*\(Synthetic\)/i, '');
        ctx.strokeText(shortLabel, ax, ay - rad - 3);
        ctx.fillStyle = '#fde68a';
        ctx.fillText(shortLabel, ax, ay - rad - 3);
        ctx.restore();
      }
    }

    // 5. Configured ignition location markers
    for (const [ir, ic] of ignitionPoints) {
      const cx = originX + (ic + 0.5) * cellPx;
      const cy = originY + (ir + 0.5) * cellPx;
      const rad = Math.max(4, cellPx * 0.62);
      ctx.save();
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - rad - 3, cy);
      ctx.lineTo(cx + rad + 3, cy);
      ctx.moveTo(cx, cy - rad - 3);
      ctx.lineTo(cx, cy + rad + 3);
      ctx.stroke();
      ctx.restore();
    }

    // 6. Selected cell crosshair highlight
    if (selectedCell) {
      const [sr, sc] = selectedCell;
      const x = originX + sc * cellPx;
      const y = originY + sr * cellPx;
      ctx.strokeStyle = '#22D3EE';
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 0.5, y - 0.5, cellPx + 1, cellPx + 1);
    }

    // 7. Hover highlight
    if (hoveredCell) {
      const [hr, hc] = hoveredCell;
      const x = originX + hc * cellPx;
      const y = originY + hr * cellPx;
      ctx.strokeStyle = ignitionSelectMode ? '#EF4444' : 'rgba(241, 245, 242, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, cellPx, cellPx);
    }

    for (const depot of simulation.refill_depots ?? []) {
      const x = originX + (depot.position[1] + .5) * cellPx;
      const y = originY + (depot.position[0] + .5) * cellPx;
      const size = Math.max(6, Math.min(11, cellPx));
      ctx.fillStyle = depot.remaining_stock > 0 ? '#87def9' : '#627281';
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
      ctx.fillStyle = '#124458';
      ctx.fillRect(x - size / 4, y - 1, size / 2, 2);
    }
    if (overlays.agentMarkers) {
      const size = Math.max(14, Math.min(24, cellPx * 1.65));
      const center = ([row, col]: CellCoord) => [originX + (col + .5) * cellPx, originY + (row + .5) * cellPx] as const;
      for (const agent of agents) {
        const [x, y] = center(agent.position);
        const route = agent.route ?? [];
        const moved = agent.last_action?.action_type === 'move' && route.length >= 2
          && route[1][0] === agent.position[0] && route[1][1] === agent.position[1]
          && Math.abs(route[0][0] - route[1][0]) + Math.abs(route[0][1] - route[1][1]) === 1;
        const [fromX, fromY] = moved ? center(route[0]) : [x, y];
        const cx = fromX + (x - fromX) * motion;
        const cy = fromY + (y - fromY) * motion;
        ctx.save();
        if (overlays.agentRoutes && (focusedAgent === undefined || focusedAgent === agent.agent_id)) {
          ctx.strokeStyle = focusedAgent === agent.agent_id ? '#fadc84' : '#a9d8f7';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          for (const coord of route.slice(moved ? 1 : 0)) ctx.lineTo(...center(coord));
          ctx.stroke();
          ctx.setLineDash([]);
          if (agent.target) {
            const [tx, ty] = center(agent.target);
            ctx.strokeRect(tx-cellPx*.45, ty-cellPx*.45, cellPx*.9, cellPx*.9);
          }
        }
        if (agent.last_action?.action_type === 'suppress') {
          const [tx, ty] = center(agent.last_action.target);
          ctx.save();
          ctx.strokeStyle = '#8cddff';
          ctx.globalAlpha = 1 - motion * 0.55;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          if (cx !== tx || cy !== ty) {
            ctx.moveTo(cx, cy);
            ctx.quadraticCurveTo((cx + tx) / 2, Math.min(cy, ty) - size * .65, tx, ty);
          }
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(tx, ty, Math.max(3, cellPx * (.28 + .2 * motion)), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        ctx.save();
        ctx.translate(cx, cy);
        if (moved && x < fromX) ctx.scale(-1, 1);
        if (agent.status === 'unavailable') ctx.globalAlpha = 0.55;
        if (sprite) ctx.drawImage(sprite, -size/2, -size/2, size, size);
        ctx.restore();
        if (agent.status === 'unavailable') {
          ctx.save();
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(cx - size * 0.42, cy - size * 0.42);
          ctx.lineTo(cx + size * 0.42, cy + size * 0.42);
          ctx.moveTo(cx + size * 0.42, cy - size * 0.42);
          ctx.lineTo(cx - size * 0.42, cy + size * 0.42);
          ctx.stroke();
          ctx.restore();
        }
        ctx.font = '600 10px system-ui';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#101418';
        const tag = agent.status === 'unavailable' ? `F${agent.agent_id} ✕` : `F${agent.agent_id}`;
        ctx.strokeText(tag, cx, cy-size/2-2);
        ctx.fillStyle = agent.status === 'unavailable' ? '#FCA5A5' : '#fff';
        ctx.fillText(tag, cx, cy-size/2-2);
        ctx.fillStyle = '#101418';
        ctx.fillRect(cx-size/2, cy+size/2+1, size, 4);
        ctx.fillStyle = AGENT_STATUS_FILL[agent.status];
        ctx.fillRect(cx-size/2+1, cy+size/2+2, (size-2)*Math.min(1, agent.remaining_resources/agent.max_resources), 2);
        ctx.restore();
      }
    }
  }, [
    focusedAgent,
    terrain,
    hotCells,
    motion,
    sprite,
    containerSize.height,
    containerSize.width,
    getGridMetrics,
    hoveredCell,
    ignitionPoints,
    ignitionSelectMode,
    overlays,
    selectedCell,
    simulation,
    zoom,
    activeMode,
  ]);

  const zoomRef = useRef(zoom);
  const onZoomChangeRef = useRef(onZoomChange);
  zoomRef.current = zoom;
  onZoomChangeRef.current = onZoomChange;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      const nextZoom = Math.max(0.85, Math.min(6, Number((zoomRef.current * factor).toFixed(2))));
      onZoomChangeRef.current(nextZoom);
    };
    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, [activeMode]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cell = clientToCell(e.clientX, e.clientY);
    setHoveredCell(cell);

    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 4) {
      dragRef.current.moved = true;
    }
    if (dragRef.current.moved) {
      onPanChange({
        x: dragRef.current.startPanX + dx,
        y: dragRef.current.startPanY + dy,
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore release errors when pointer wasn't captured
    }

    if (!wasMoved) {
      const cell = clientToCell(e.clientX, e.clientY);
      if (cell) {
        if (ignitionSelectMode && onAddOrToggleIgnition) {
          onAddOrToggleIgnition(cell);
        }
        if (!ignitionSelectMode && overlays.agentMarkers && onSelectAgent) {
          const agent = simulation?.agents.find(unit => unit.position[0] === cell[0] && unit.position[1] === cell[1]);
          if (agent) onSelectAgent(agent.position, agent.agent_id);
        }
        onSelectCell(cell);
      }
    }
  };

  const canvas2D = (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={() => {
        dragRef.current.active = false;
        setHoveredCell(null);
      }}
      className={`h-full w-full touch-none ${
        ignitionSelectMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
      }`}
      aria-label={title ?? 'Interactive 64 by 64 wildfire simulation grid'}
    />
  );

  return (
    <div
      ref={containerRef}
      className={`relative w-full overflow-hidden rounded-xl border border-fireline-border bg-[#070D0B] ${heightClass}`}
    >
      {activeMode === '3d' && simulation ? (
        <ForestScene
          simulation={simulation}
          overlays={overlays}
          selectedCell={selectedCell}
          hoveredCell={hoveredCell}
          ignitionPoints={ignitionPoints}
          agentTrails={agentTrails}
          onHoverCell={setHoveredCell}
          onSelectCell={handleSelect3DCell}
          onSelectAgent={handleSelect3DAgent}
          zoom={zoom}
          resetSignal={resetSignal}
          topDown={topDown}
          isNightMode={isNightMode}
          focusTarget={focusTarget}
          compact={compact3D}
          fallback2D={canvas2D}
          onContextLost={() => setWebglFailed(true)}
        />
      ) : (
        canvas2D
      )}

      {/* Optional top-left title badge */}
      {(title || badge) && (
        <div className={`pointer-events-none absolute left-3 top-3 flex max-w-[calc(100%-130px)] items-center gap-2 rounded-lg border border-fireline-border-strong bg-fireline-bg/90 px-2.5 py-1.5 backdrop-blur-sm`}>
          {title && <span className="truncate text-xs font-semibold text-fireline-text">{title}</span>}
          {badge && (
            <span className="shrink-0 rounded bg-fireline-card px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-fireline-risk">
              {badge}
            </span>
          )}
        </div>
      )}

      {/* Wind indicator overlay */}
      {showWindOverlay && simulation && (
        <div className="pointer-events-none absolute right-3 top-3">
          <WindIndicator
            windDirectionDeg={simulation.environment.wind_direction_deg}
            windSpeedMps={simulation.environment.wind_speed_mps}
            compact
          />
        </div>
      )}

      {/* Live coordinate readout + schematic compass */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex max-w-[calc(100%-160px)] items-center gap-2">
        <div className="flex min-w-0 items-center gap-2 truncate rounded-md border border-fireline-border bg-fireline-bg/90 px-2.5 py-1 font-mono text-[11px] text-fireline-muted backdrop-blur-sm tabular-nums">
          <span className="shrink-0">{activeMode === '3d' ? '3D · 64×64' : '2D · 64×64'}</span>
          {!compact3D && <span className="text-fireline-border-strong">|</span>}
          {!compact3D && (
            <span className="truncate">
              {hoveredCell
                ? `Sector [${hoveredCell[0]}, ${hoveredCell[1]}]`
                : selectedCell
                  ? `Selected [${selectedCell[0]}, ${selectedCell[1]}]`
                  : activeMode === '3d'
                    ? 'Drag rotate · Right-drag pan · Scroll zoom'
                    : 'Scroll zoom · Drag pan'}
            </span>
          )}
        </div>
        {!compact3D && <MapCompass />}
      </div>

      {/* Tactical Mini-Map (primary 3D viewport) */}
      {!compact3D && activeMode === '3d' && simulation && (
        <div className="absolute bottom-12 left-3">
          <MiniMap
            simulation={simulation}
            selectedCell={selectedCell}
            onSelectCoord={focusCameraOnCell}
          />
        </div>
      )}

      {/* View mode & camera controls */}
      <div className="absolute bottom-3 right-3 flex items-center gap-1 rounded-md border border-fireline-border-strong bg-fireline-bg/90 p-1 text-[10px] font-semibold backdrop-blur-sm">
        {!renderMode && (
          <>
            <button
              type="button"
              onClick={() => { setWebglFailed(false); setInternalMode('3d'); }}
              className={`rounded px-2 py-0.5 ${activeMode === '3d' ? 'bg-fireline-forest text-white' : 'text-fireline-muted hover:text-fireline-text'}`}
            >
              3D
            </button>
            <button
              type="button"
              onClick={() => setInternalMode('2d')}
              className={`rounded px-2 py-0.5 ${activeMode === '2d' ? 'bg-fireline-forest text-white' : 'text-fireline-muted hover:text-fireline-text'}`}
            >
              2D
            </button>
          </>
        )}
        {activeMode === '3d' && (
          <>
            <button
              type="button"
              onClick={() => setIsNightMode((v) => !v)}
              className={`rounded border border-fireline-border px-2 py-0.5 ${isNightMode ? 'bg-amber-500/20 text-amber-200' : 'text-fireline-muted hover:text-fireline-text'}`}
              title="Toggle visual Day/Night lighting (does not alter simulation physics)"
            >
              {isNightMode ? 'Day' : 'Night'}
            </button>
            <button
              type="button"
              onClick={() => setTopDown((v) => !v)}
              className="rounded border border-fireline-border px-2 py-0.5 text-fireline-muted hover:text-fireline-text"
            >
              {topDown ? 'Iso' : 'Top'}
            </button>
            <button
              type="button"
              onClick={() => { setTopDown(false); setResetSignal((n) => n + 1); }}
              className="rounded border border-fireline-border px-2 py-0.5 text-fireline-muted hover:text-fireline-text"
            >
              Cam
            </button>
          </>
        )}
      </div>

      {/* Ignition selection hint */}
      {ignitionSelectMode && (
        <div className="pointer-events-none absolute bottom-12 right-3 rounded-md border border-fireline-critical/60 bg-fireline-critical/20 px-2.5 py-1 text-[11px] font-semibold text-fireline-critical backdrop-blur-sm">
          Click any cell to add/remove ignition
        </div>
      )}
    </div>
  );
};
