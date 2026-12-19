import React from 'react';
import {
  FastForward,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  StepForward,
} from 'lucide-react';
import type {
  ScenarioPreset,
  SimulationLifecycleStatus,
  StrategyType,
} from '../../types/simulation';

interface SimulationControlsProps {
  scenarios: ScenarioPreset[];
  selectedScenarioId: string;
  onSelectScenario: (id: string) => void;
  strategy: StrategyType;
  onSelectStrategy: (strategy: StrategyType) => void;
  lifecycleStatus: SimulationLifecycleStatus;
  isPlaying: boolean;
  isBusy: boolean;
  playbackSpeedMs: number;
  onChangeSpeed: (ms: number) => void;
  onStart: () => void;
  onPause: () => void;
  onStepOnce: () => void;
  onReset: () => void;
  onInitializeNew: () => void;
  hasUnsavedConfig: boolean;
}

const SPEED_OPTIONS = [
  { label: '0.5×', ms: 1400 },
  { label: '1×', ms: 850 },
  { label: '2×', ms: 420 },
  { label: '4×', ms: 200 },
];

export const SimulationControls: React.FC<SimulationControlsProps> = ({
  scenarios,
  selectedScenarioId,
  onSelectScenario,
  strategy,
  onSelectStrategy,
  lifecycleStatus,
  isPlaying,
  isBusy,
  playbackSpeedMs,
  onChangeSpeed,
  onStart,
  onPause,
  onStepOnce,
  onReset,
  onInitializeNew,
  hasUnsavedConfig,
}) => {
  const isCompleted = lifecycleStatus === 'completed';
  const activeScenario = scenarios.find((s) => s.id === selectedScenarioId);

  return (
    <div className="rounded-xl border border-fireline-border bg-fireline-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-fireline-border pb-3">
        <div>
          <h2 className="text-sm font-semibold text-fireline-text">Simulation Controls</h2>
          <p className="text-[11px] text-fireline-muted">
            {lifecycleStatus === 'running'
              ? 'Active sequential playback — one backend step request at a time.'
              : lifecycleStatus === 'paused'
                ? 'Simulation paused — step manually, resume, or reset.'
                : lifecycleStatus === 'completed'
                  ? 'Simulation completed — reset or configure a new run.'
                  : 'Configure parameters and start a simulation through the adapter.'}
          </p>
        </div>
        <span className="rounded-md border border-fireline-border bg-fireline-bg px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-fireline-muted">
          {lifecycleStatus}
        </span>
      </div>

      {/* Scenario & Strategy row */}
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="scenario-select"
            className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-fireline-muted"
          >
            Scenario Preset
          </label>
          <select
            id="scenario-select"
            value={selectedScenarioId}
            onChange={(e) => onSelectScenario(e.target.value)}
            disabled={isPlaying}
            className="w-full rounded-lg border border-fireline-border bg-fireline-bg px-3 py-2 text-xs text-fireline-text focus:border-fireline-forest focus:outline-none disabled:opacity-50"
          >
            {scenarios.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.name}
              </option>
            ))}
          </select>
          {activeScenario && (
            <p className="mt-1 text-[11px] text-fireline-muted/85">{activeScenario.terrain_label}</p>
          )}
        </div>

        <div>
          <span className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-fireline-muted">
            Active Strategy
          </span>
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-fireline-border bg-fireline-bg p-1">
            <button
              type="button"
              onClick={() => onSelectStrategy('baseline')}
              disabled={isPlaying}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                strategy === 'baseline'
                  ? 'bg-fireline-panel text-fireline-text ring-1 ring-fireline-border-strong'
                  : 'text-fireline-muted hover:text-fireline-text'
              }`}
            >
              Baseline
            </button>
            <button
              type="button"
              onClick={() => onSelectStrategy('optimised')}
              disabled={isPlaying}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                strategy === 'optimised'
                  ? 'bg-fireline-forest text-fireline-text ring-1 ring-fireline-success/40'
                  : 'text-fireline-muted hover:text-fireline-text'
              }`}
            >
              Optimised
            </button>
          </div>
          <p className="mt-1 text-[11px] text-fireline-muted/85">
            Passed to backend on initialization.
          </p>
        </div>
      </div>

      {/* Transport buttons */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {isPlaying ? (
          <button
            type="button"
            onClick={onPause}
            className="inline-flex items-center gap-1.5 rounded-lg bg-fireline-warning px-4 py-2 text-xs font-semibold text-fireline-bg transition hover:brightness-110"
          >
            <Pause className="h-3.5 w-3.5" />
            Pause
          </button>
        ) : (
          <button
            type="button"
            onClick={onStart}
            disabled={isBusy || isCompleted}
            className="inline-flex items-center gap-1.5 rounded-lg bg-fireline-fire px-4 py-2 text-xs font-semibold text-white transition hover:bg-fireline-critical disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Play className="h-3.5 w-3.5" />
            {lifecycleStatus === 'paused' ? 'Resume' : 'Start'}
          </button>
        )}

        <button
          type="button"
          onClick={onStepOnce}
          disabled={isPlaying || isBusy || isCompleted}
          className="inline-flex items-center gap-1.5 rounded-lg border border-fireline-border-strong bg-fireline-bg px-3 py-2 text-xs font-medium text-fireline-text transition hover:bg-fireline-panel-hover disabled:cursor-not-allowed disabled:opacity-45"
        >
          <StepForward className="h-3.5 w-3.5 text-fireline-risk" />
          Step +1 (10m)
        </button>

        <button
          type="button"
          onClick={onReset}
          disabled={isBusy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-fireline-border bg-fireline-bg px-3 py-2 text-xs font-medium text-fireline-muted transition hover:border-fireline-border-strong hover:text-fireline-text disabled:cursor-not-allowed disabled:opacity-45"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>

        <button
          type="button"
          onClick={onInitializeNew}
          disabled={isPlaying || isBusy}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
            hasUnsavedConfig
              ? 'border-fireline-risk bg-fireline-risk/15 text-fireline-risk hover:bg-fireline-risk/25'
              : 'border-fireline-forest bg-fireline-forest/20 text-fireline-text hover:bg-fireline-forest/35'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          {hasUnsavedConfig ? 'Apply Config & New Run' : 'New Run'}
        </button>
      </div>

      {/* Playback speed selector */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-fireline-border pt-3">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-fireline-muted">
          <FastForward className="h-3.5 w-3.5 text-fireline-risk" />
          Playback Speed
        </div>
        <div className="flex items-center gap-1 rounded-md border border-fireline-border bg-fireline-bg p-0.5">
          {SPEED_OPTIONS.map((opt) => (
            <button
              key={opt.ms}
              type="button"
              onClick={() => onChangeSpeed(opt.ms)}
              className={`rounded px-2.5 py-1 font-mono text-[11px] font-medium transition-colors tabular-nums ${
                playbackSpeedMs === opt.ms
                  ? 'bg-fireline-forest text-fireline-text'
                  : 'text-fireline-muted hover:text-fireline-text'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
