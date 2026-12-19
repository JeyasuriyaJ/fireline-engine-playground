import React from 'react';
import {
  AlertTriangle,
  Menu,
  Radio,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import type {
  BackendConnectionStatus,
  DataSourceMode,
  SimulationLifecycleStatus,
} from '../../types/simulation';
import { formatDurationMinutes } from '../../utils/comparison';

interface TopBarProps {
  onOpenMobileMenu: () => void;
  title: string;
  subtitle: string;
  lifecycleStatus: SimulationLifecycleStatus;
  elapsedMinutes: number | null;
  step: number | null;
  maxSteps?: number;
  connection: BackendConnectionStatus;
  mode: DataSourceMode;
  onChangeMode: (mode: DataSourceMode) => void;
  onRetryConnection: () => void;
}

const STATUS_STYLES: Record<
  SimulationLifecycleStatus,
  { label: string; className: string; dot: string }
> = {
  idle: {
    label: 'Idle',
    className: 'border-fireline-border bg-fireline-bg text-fireline-muted',
    dot: 'bg-fireline-muted',
  },
  configured: {
    label: 'Configured',
    className: 'border-fireline-risk/40 bg-fireline-risk/10 text-fireline-risk',
    dot: 'bg-fireline-risk',
  },
  running: {
    label: 'Running',
    className: 'border-fireline-fire/50 bg-fireline-fire/15 text-fireline-fire',
    dot: 'bg-fireline-fire animate-pulse-dot',
  },
  paused: {
    label: 'Paused',
    className: 'border-fireline-warning/40 bg-fireline-warning/10 text-fireline-warning',
    dot: 'bg-fireline-warning',
  },
  completed: {
    label: 'Completed',
    className: 'border-fireline-success/40 bg-fireline-success/10 text-fireline-success',
    dot: 'bg-fireline-success',
  },
  error: {
    label: 'Error',
    className: 'border-fireline-critical/50 bg-fireline-critical/15 text-fireline-critical',
    dot: 'bg-fireline-critical',
  },
};

export const TopBar: React.FC<TopBarProps> = ({
  onOpenMobileMenu,
  title,
  subtitle,
  lifecycleStatus,
  elapsedMinutes,
  step,
  maxSteps,
  connection,
  mode,
  onRetryConnection,
}) => {
  const statusInfo = STATUS_STYLES[lifecycleStatus];

  return (
    <header className="sticky top-0 z-30 border-b border-fireline-border bg-fireline-secondary/95 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="rounded-lg border border-fireline-border bg-fireline-panel p-2 text-fireline-text hover:bg-fireline-panel-hover lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold tracking-tight text-fireline-text sm:text-lg">
              {title}
            </h1>
            <p className="truncate text-xs text-fireline-muted">{subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Simulation status pill */}
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${statusInfo.className}`}
          >
            <span className={`h-2 w-2 rounded-full ${statusInfo.dot}`} />
            <span>{statusInfo.label}</span>
            {step !== null && (
              <span className="border-l border-current/25 pl-2 font-mono text-[11px] tabular-nums">
                Step {step}
                {maxSteps ? `/${maxSteps}` : ''} · {formatDurationMinutes(elapsedMinutes)}
              </span>
            )}
          </div>

          {/* Live connection badge */}
          <div
            className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs sm:inline-flex ${
              connection.state === 'connected'
                ? 'border-fireline-success/40 bg-fireline-success/10 text-fireline-success'
                : connection.state === 'mock'
                  ? 'border-fireline-warning/40 bg-fireline-warning/10 text-fireline-warning'
                  : connection.state === 'checking'
                    ? 'border-fireline-risk/40 bg-fireline-risk/10 text-fireline-risk'
                    : 'border-fireline-critical/40 bg-fireline-critical/10 text-fireline-critical'
            }`}
            title={connection.message}
          >
            {connection.state === 'connected' ? (
              <Radio className="h-3.5 w-3.5" />
            ) : connection.state === 'mock' ? (
              <AlertTriangle className="h-3.5 w-3.5" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" />
            )}
            <span className="max-w-[160px] truncate font-medium">
              {connection.state === 'connected'
                ? 'Backend Connected'
                : connection.state === 'mock'
                  ? 'Fixture Data'
                  : connection.state === 'checking'
                    ? 'Checking API…'
                    : 'Disconnected'}
            </span>
            {mode === 'backend' && (
              <button
                type="button"
                onClick={onRetryConnection}
                title="Retry backend connection"
                className="ml-0.5 rounded p-0.5 hover:bg-white/10"
              >
                <RefreshCw
                  className={`h-3 w-3 ${connection.state === 'checking' ? 'animate-spin' : ''}`}
                />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Transparent data provenance banner */}
      {mode === 'mock' && (
        <div className="flex items-center justify-between gap-2 border-t border-fireline-warning/25 bg-fireline-warning/10 px-4 py-1.5 text-[11px] text-fireline-warning lg:px-6">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              <strong>MOCK MODE ACTIVE:</strong> Displaying deterministic synthetic UI fixture data — not live fire physics (Member 1), AI risk predictions (Member 2), or autonomous agent optimisation (Member 3).
            </span>
          </div>
          <span className="hidden shrink-0 font-mono text-[10px] uppercase tracking-wider opacity-80 xl:inline">
            Switch to Real API when FastAPI is running
          </span>
        </div>
      )}
    </header>
  );
};


