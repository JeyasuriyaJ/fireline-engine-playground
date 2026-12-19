import React from 'react';
import {
  Compass,
  Crosshair,
  Droplets,
  Thermometer,
  Trash2,
  Wind,
} from 'lucide-react';
import type { CellCoord, EnvironmentConfig } from '../../types/simulation';
import { formatCompassDirection } from '../../utils/comparison';

interface EnvironmentSettingsProps {
  config: EnvironmentConfig;
  onChangeConfig: (next: EnvironmentConfig) => void;
  ignitionPoints: CellCoord[];
  onRemoveIgnition: (coord: CellCoord) => void;
  ignitionSelectMode: boolean;
  onToggleIgnitionSelect: () => void;
  seed: number;
  onChangeSeed: (seed: number) => void;
  disabled?: boolean;
  hasUnsavedConfig: boolean;
}

export const EnvironmentSettings: React.FC<EnvironmentSettingsProps> = ({
  config,
  onChangeConfig,
  ignitionPoints,
  onRemoveIgnition,
  ignitionSelectMode,
  onToggleIgnitionSelect,
  seed,
  onChangeSeed,
  disabled = false,
  hasUnsavedConfig,
}) => {
  const update = <K extends keyof EnvironmentConfig>(key: K, value: EnvironmentConfig[K]) => {
    onChangeConfig({ ...config, [key]: value });
  };

  return (
    <div className="rounded-xl border border-fireline-border bg-fireline-panel p-4">
      <div className="flex items-center justify-between gap-2 border-b border-fireline-border pb-3">
        <div>
          <h2 className="text-sm font-semibold text-fireline-text">Environment & Ignition</h2>
          <p className="text-[11px] text-fireline-muted">
            New-run configuration forwarded to the backend simulation API.
          </p>
        </div>
        {hasUnsavedConfig && (
          <span className="rounded-full border border-fireline-risk/40 bg-fireline-risk/15 px-2 py-0.5 text-[10px] font-semibold text-fireline-risk">
            Unapplied
          </span>
        )}
      </div>

      <div className="mt-3 space-y-3.5">
        {/* Temperature */}
        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-fireline-muted">
              <Thermometer className="h-3.5 w-3.5 text-fireline-fire" />
              Temperature
            </span>
            <span className="font-mono font-semibold text-fireline-text tabular-nums">
              {config.temperature_c.toFixed(0)} °C
            </span>
          </div>
          <input
            type="range"
            min={5}
            max={50}
            step={1}
            value={config.temperature_c}
            disabled={disabled}
            onChange={(e) => update('temperature_c', Number(e.target.value))}
            className="fireline-slider w-full"
          />
        </div>

        {/* Humidity */}
        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-fireline-muted">
              <Droplets className="h-3.5 w-3.5 text-fireline-contain" />
              Relative Humidity
            </span>
            <span className="font-mono font-semibold text-fireline-text tabular-nums">
              {config.humidity_pct.toFixed(0)} %
            </span>
          </div>
          <input
            type="range"
            min={5}
            max={95}
            step={1}
            value={config.humidity_pct}
            disabled={disabled}
            onChange={(e) => update('humidity_pct', Number(e.target.value))}
            className="fireline-slider blue w-full"
          />
        </div>

        {/* Wind Speed */}
        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-fireline-muted">
              <Wind className="h-3.5 w-3.5 text-fireline-risk" />
              Wind Speed
            </span>
            <span className="font-mono font-semibold text-fireline-text tabular-nums">
              {config.wind_speed_mps.toFixed(1)} m/s
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={30}
            step={0.5}
            value={config.wind_speed_mps}
            disabled={disabled}
            onChange={(e) => update('wind_speed_mps', Number(e.target.value))}
            className="fireline-slider cyan w-full"
          />
        </div>

        {/* Wind Direction */}
        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-fireline-muted">
              <Compass className="h-3.5 w-3.5 text-fireline-risk" />
              Wind Direction (FROM)
            </span>
            <span className="font-mono font-semibold text-fireline-risk tabular-nums">
              {Math.round(config.wind_direction_deg)}° {formatCompassDirection(config.wind_direction_deg)}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={355}
            step={5}
            value={config.wind_direction_deg}
            disabled={disabled}
            onChange={(e) => update('wind_direction_deg', Number(e.target.value))}
            className="fireline-slider cyan w-full"
          />
          <p className="mt-1 text-[10px] text-fireline-muted/80">
            Meteorological origin: 0° N, 90° E, 180° S, 270° W.
          </p>
        </div>

        {/* Seed */}
        <div className="flex items-center justify-between gap-3 rounded-lg border border-fireline-border bg-fireline-bg/75 px-3 py-2">
          <label htmlFor="sim-seed" className="text-xs text-fireline-muted">
            Random Seed (paired)
          </label>
          <input
            id="sim-seed"
            type="number"
            min={0}
            max={999999}
            value={seed}
            disabled={disabled}
            onChange={(e) => onChangeSeed(Math.max(0, Number(e.target.value) || 0))}
            className="w-24 rounded border border-fireline-border bg-fireline-secondary px-2 py-1 text-right font-mono text-xs text-fireline-text tabular-nums focus:border-fireline-forest focus:outline-none disabled:opacity-50"
          />
        </div>

        {/* Ignition points */}
        <div className="border-t border-fireline-border pt-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-fireline-text">
              Ignition Coordinates ({ignitionPoints.length})
            </span>
            <button
              type="button"
              onClick={onToggleIgnitionSelect}
              disabled={disabled}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition disabled:opacity-45 ${
                ignitionSelectMode
                  ? 'border-fireline-critical bg-fireline-critical/20 text-fireline-critical'
                  : 'border-fireline-border bg-fireline-bg text-fireline-muted hover:text-fireline-text'
              }`}
            >
              <Crosshair className="h-3 w-3" />
              {ignitionSelectMode ? 'Selecting…' : 'Pick on Map'}
            </button>
          </div>
          {ignitionPoints.length === 0 ? (
            <p className="mt-2 rounded-md border border-dashed border-fireline-border px-2.5 py-2 text-[11px] text-fireline-muted">
              No ignition point selected. Click &ldquo;Pick on Map&rdquo; to place one.
            </p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {ignitionPoints.map(([r, c]) => (
                <span
                  key={`${r}-${c}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-fireline-fire/40 bg-fireline-fire/10 px-2 py-1 font-mono text-[11px] text-fireline-fire tabular-nums"
                >
                  [{r}, {c}]
                  <button
                    type="button"
                    disabled={disabled || ignitionPoints.length <= 1}
                    onClick={() => onRemoveIgnition([r, c])}
                    aria-label={`Remove ignition at row ${r} column ${c}`}
                    title={
                      ignitionPoints.length <= 1
                        ? 'Keep at least one ignition point'
                        : 'Remove ignition point'
                    }
                    className="rounded hover:bg-white/10 disabled:opacity-35"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
