import React from 'react';
import { Menu, Minimize2, Presentation, RefreshCw } from 'lucide-react';
import type {
  ActiveNavSection,
  BackendConnectionStatus,
  SimulationLifecycleStatus,
} from '../../types/simulation';
import { formatDurationMinutes } from '../../utils/comparison';

interface TopBarProps {
  onOpenMobileMenu: () => void;
  title: string;
  subtitle: string;
  activeSection: ActiveNavSection;
  onSelectSection: (section: ActiveNavSection) => void;
  lifecycleStatus: SimulationLifecycleStatus;
  elapsedMinutes: number | null;
  step: number | null;
  maxSteps?: number;
  connection: BackendConnectionStatus;
  onRetryConnection: () => void;
  presentationMode: boolean;
  onTogglePresentation: () => void;
}

const STATUS_STYLES: Record<
  SimulationLifecycleStatus,
  { label: string; className: string; dot: string }
> = {
  idle: {
    label: 'Ready',
    className: 'border-fireline-border bg-fireline-card text-fireline-muted',
    dot: 'bg-fireline-muted',
  },
  configured: {
    label: 'Ready',
    className: 'border-fireline-risk/30 bg-fireline-risk/10 text-fireline-risk',
    dot: 'bg-fireline-risk',
  },
  running: {
    label: 'Active',
    className: 'border-fireline-fire/40 bg-fireline-fire/15 text-fireline-fire',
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
    label: 'Alert',
    className: 'border-fireline-critical/40 bg-fireline-critical/15 text-fireline-critical',
    dot: 'bg-fireline-critical',
  },
};

export const TopBar: React.FC<TopBarProps> = ({
  onOpenMobileMenu,
  title,
  subtitle,
  activeSection,
  onSelectSection,
  lifecycleStatus,
  elapsedMinutes,
  step,
  maxSteps,
  connection,
  onRetryConnection,
  presentationMode,
  onTogglePresentation,
}) => {
  const statusInfo = STATUS_STYLES[lifecycleStatus];
  const connDot =
    connection.state === 'connected'
      ? 'bg-fireline-success'
      : connection.state === 'checking'
        ? 'bg-fireline-warning animate-pulse-dot'
        : 'bg-fireline-critical';
  const connLabel =
    connection.state === 'connected'
      ? 'System Online'
      : connection.state === 'checking'
        ? 'Connecting'
        : 'Disconnected';

  return (
    <header className="sticky top-0 z-30 border-b border-fireline-border bg-fireline-panel/95 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 lg:px-5">
        <div className="flex min-w-0 items-center gap-3">
          {!presentationMode && (
            <button
              type="button"
              onClick={onOpenMobileMenu}
              aria-label="Open navigation menu"
              className="rounded-lg border border-fireline-border bg-fireline-card p-1.5 text-fireline-text hover:bg-fireline-panel-hover lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold tracking-tight text-fireline-text">
              {presentationMode ? 'THE FIRELINE — Live Demonstration' : title}
            </h1>
            {!presentationMode && (
              <p className="truncate text-[11px] text-fireline-muted">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Quick switch between Simulation and Comparison in Presentation Mode */}
          {presentationMode && (
            <div className="flex rounded-lg border border-fireline-border bg-fireline-bg p-0.5 text-xs">
              <button
                type="button"
                onClick={() => onSelectSection('command')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  activeSection === 'command'
                    ? 'bg-fireline-card text-fireline-text'
                    : 'text-fireline-muted hover:text-fireline-text'
                }`}
              >
                Simulation
              </button>
              <button
                type="button"
                onClick={() => onSelectSection('comparison')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  activeSection === 'comparison'
                    ? 'bg-fireline-card text-fireline-text'
                    : 'text-fireline-muted hover:text-fireline-text'
                }`}
              >
                Comparison
              </button>
            </div>
          )}

          {/* Simulation clock & status pill */}
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-medium ${statusInfo.className}`}
          >
            <span className={`h-2 w-2 rounded-full ${statusInfo.dot}`} />
            <span>{statusInfo.label}</span>
            {step !== null && (
              <span className="border-l border-current/25 pl-2 font-mono tabular-nums">
                Step {step}
                {maxSteps ? `/${maxSteps}` : ''} · {formatDurationMinutes(elapsedMinutes)}
              </span>
            )}
          </div>

          {/* Compact System Online indicator */}
          <div
            className="inline-flex items-center gap-1.5 rounded-full border border-fireline-border bg-fireline-card px-2.5 py-1 text-[11px] font-medium text-fireline-text"
            title={connection.state === 'disconnected' ? connection.message : connLabel}
          >
            <span className={`h-2 w-2 rounded-full ${connDot}`} />
            <span className="hidden sm:inline">{connLabel}</span>
            {connection.state === 'disconnected' && (
              <button
                type="button"
                onClick={onRetryConnection}
                title="Reconnect"
                className="ml-0.5 rounded p-0.5 text-fireline-muted hover:text-fireline-text"
              >
                <RefreshCw className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* Presentation Mode button */}
          <button
            type="button"
            onClick={onTogglePresentation}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              presentationMode
                ? 'border-fireline-fire/50 bg-fireline-fire/15 text-fireline-fire hover:bg-fireline-fire/25'
                : 'border-fireline-border bg-fireline-card text-fireline-text hover:border-fireline-risk/50'
            }`}
          >
            {presentationMode ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" />
                Exit Presentation
              </>
            ) : (
              <>
                <Presentation className="h-3.5 w-3.5 text-fireline-risk" />
                <span className="hidden md:inline">Presentation Mode</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
