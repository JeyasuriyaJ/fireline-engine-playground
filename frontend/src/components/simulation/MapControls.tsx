import React from 'react';
import {
  Bot,
  Crosshair,
  Flame,
  Grid,
  Maximize2,
  Radar,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { MapOverlayToggles } from '../../types/simulation';

interface MapControlsProps {
  overlays: MapOverlayToggles;
  onToggleOverlay: (key: keyof MapOverlayToggles) => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
  ignitionSelectMode?: boolean;
  onToggleIgnitionSelect?: () => void;
  hasRiskMap?: boolean;
}

export const MapControls: React.FC<MapControlsProps> = ({
  overlays,
  onToggleOverlay,
  zoom,
  onZoomIn,
  onZoomOut,
  onResetView,
  ignitionSelectMode = false,
  onToggleIgnitionSelect,
  hasRiskMap = true,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      {/* Overlay toggles */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onToggleOverlay('fireIntensity')}
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
            overlays.fireIntensity
              ? 'border-fireline-fire/60 bg-fireline-fire/15 text-fireline-fire'
              : 'border-fireline-border bg-fireline-bg text-fireline-muted hover:text-fireline-text'
          }`}
        >
          <Flame className="h-3.5 w-3.5" />
          Intensity
        </button>

        <button
          type="button"
          onClick={() => onToggleOverlay('riskHeatmap')}
          disabled={!hasRiskMap}
          title={hasRiskMap ? 'Toggle predictive risk heatmap (Member 2)' : 'No risk map provided'}
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
            overlays.riskHeatmap && hasRiskMap
              ? 'border-fireline-risk/60 bg-fireline-risk/15 text-fireline-risk'
              : 'border-fireline-border bg-fireline-bg text-fireline-muted hover:text-fireline-text'
          }`}
        >
          <Radar className="h-3.5 w-3.5" />
          Risk Heatmap
        </button>

        <button
          type="button"
          onClick={() => onToggleOverlay('agentMarkers')}
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
            overlays.agentMarkers
              ? 'border-fireline-contain/60 bg-fireline-contain/15 text-fireline-contain'
              : 'border-fireline-border bg-fireline-bg text-fireline-muted hover:text-fireline-text'
          }`}
        >
          <Bot className="h-3.5 w-3.5" />
          Agents
        </button>

        <button
          type="button"
          onClick={() => onToggleOverlay('gridLines')}
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
            overlays.gridLines
              ? 'border-fireline-forest bg-fireline-forest/25 text-fireline-text'
              : 'border-fireline-border bg-fireline-bg text-fireline-muted hover:text-fireline-text'
          }`}
        >
          <Grid className="h-3.5 w-3.5" />
          Grid
        </button>

        {onToggleIgnitionSelect && (
          <button
            type="button"
            onClick={onToggleIgnitionSelect}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              ignitionSelectMode
                ? 'border-fireline-critical bg-fireline-critical/20 text-fireline-critical'
                : 'border-fireline-border bg-fireline-bg text-fireline-muted hover:text-fireline-text'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            {ignitionSelectMode ? 'Click Grid to Set Ignition' : 'Pick Ignition'}
          </button>
        )}
      </div>

      {/* Zoom controls */}
      <div className="flex items-center gap-1 rounded-md border border-fireline-border bg-fireline-bg p-0.5">
        <button
          type="button"
          onClick={onZoomOut}
          aria-label="Zoom out"
          className="rounded p-1.5 text-fireline-muted hover:bg-fireline-panel hover:text-fireline-text"
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
        <span className="min-w-[46px] text-center font-mono text-[11px] text-fireline-text tabular-nums">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={onZoomIn}
          aria-label="Zoom in"
          className="rounded p-1.5 text-fireline-muted hover:bg-fireline-panel hover:text-fireline-text"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onResetView}
          aria-label="Reset map zoom and pan"
          title="Fit grid to view"
          className="rounded p-1.5 text-fireline-muted hover:bg-fireline-panel hover:text-fireline-text"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
