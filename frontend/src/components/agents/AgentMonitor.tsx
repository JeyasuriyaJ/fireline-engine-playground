import React from 'react';
import { Bot, Compass, MapPin, MessageSquareText, Package } from 'lucide-react';
import type { AgentState, AgentStatus, CellCoord } from '../../types/simulation';

interface AgentMonitorProps {
  agents: AgentState[];
  onFocusAgent?: (coord: CellCoord, id: number) => void;
  isMock?: boolean;
}

const STATUS_META: Record<
  AgentStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  available: {
    label: 'Available',
    badgeClass: 'border-fireline-success/40 bg-fireline-success/15 text-fireline-success',
    dotClass: 'bg-fireline-success',
  },
  moving: {
    label: 'Moving',
    badgeClass: 'border-fireline-risk/40 bg-fireline-risk/15 text-fireline-risk',
    dotClass: 'bg-fireline-risk animate-pulse-dot',
  },
  suppressing: {
    label: 'Suppressing',
    badgeClass: 'border-fireline-contain/40 bg-fireline-contain/15 text-fireline-contain',
    dotClass: 'bg-fireline-contain animate-pulse-dot',
  },
  refilling: {
    label: 'Refilling',
    badgeClass: 'border-fireline-warning/40 bg-fireline-warning/15 text-fireline-warning',
    dotClass: 'bg-fireline-warning',
  },
  cooling_down: {
    label: 'Cooling Down',
    badgeClass: 'border-fireline-border-strong bg-fireline-bg text-fireline-muted',
    dotClass: 'bg-fireline-muted',
  },
  unavailable: {
    label: 'Unavailable',
    badgeClass: 'border-fireline-critical/40 bg-fireline-critical/15 text-fireline-critical',
    dotClass: 'bg-fireline-critical',
  },
};

export const AgentMonitor: React.FC<AgentMonitorProps> = ({
  agents,
  onFocusAgent,
  isMock = false,
}) => {
  return (
    <div className="rounded-xl border border-fireline-border bg-fireline-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-fireline-border pb-3">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-fireline-contain" />
          <div>
            <h2 className="text-sm font-semibold text-fireline-text">
              Autonomous Agent Monitor
            </h2>
            <p className="text-[11px] text-fireline-muted">
              Select a position to highlight that firefighter’s route.
            </p>
          </div>
        </div>
        <span className="rounded-md border border-fireline-border bg-fireline-bg px-2 py-0.5 font-mono text-[10px] text-fireline-muted tabular-nums">
          {agents.length} Units {isMock ? '· Fixture' : ''}
        </span>
      </div>

      {agents.length === 0 ? (
        <div className="mt-3 rounded-lg border border-dashed border-fireline-border bg-fireline-bg/50 px-4 py-8 text-center text-xs text-fireline-muted">
          No agent telemetry returned by the active simulation snapshot.
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          {agents.map((agent) => {
            const meta = STATUS_META[agent.status];
            const resPct =
              agent.max_resources > 0
                ? Math.min(100, Math.max(0, (agent.remaining_resources / agent.max_resources) * 100))
                : 0;
            const resBarColor =
              resPct <= 20 ? '#EF4444' : resPct <= 45 ? '#F59E0B' : '#22C55E';

            return (
              <div
                key={agent.agent_id}
                className="flex flex-col justify-between rounded-lg border border-fireline-border bg-fireline-bg/80 p-3.5 transition-colors hover:border-fireline-border-strong"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/25 bg-fireline-contain/20 font-mono text-xs font-bold text-fireline-text">
                        {agent.agent_id}
                      </span>
                      <div>
                        <div className="text-sm font-semibold text-fireline-text">
                          <img className="mr-1 inline h-5 w-5" src={`${import.meta.env.BASE_URL}firefighter.svg`} alt="" />{agent.label ?? `F${agent.agent_id}`}
                        </div>
                        <div className="text-[11px] text-fireline-muted">
                          {agent.assignment ?? 'No active assignment'}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                      {meta.label}
                    </span>
                  </div>

                  {/* Coordinates & target */}
                  <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => onFocusAgent?.(agent.position, agent.agent_id)}
                      className="flex items-center gap-1.5 rounded border border-fireline-border bg-fireline-secondary px-2 py-1.5 text-left font-mono text-fireline-text transition hover:border-fireline-risk/50 tabular-nums"
                      title="Inspect agent's current cell on map"
                    >
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-fireline-risk" />
                      [{agent.position[0]}, {agent.position[1]}]
                    </button>
                    <div className="flex items-center gap-1.5 rounded border border-fireline-border bg-fireline-secondary px-2 py-1.5 font-mono text-fireline-muted tabular-nums">
                      <Compass className="h-3.5 w-3.5 shrink-0 text-fireline-contain" />
                      {agent.target ? `→ [${agent.target[0]}, ${agent.target[1]}]` : 'No target'}
                    </div>
                  </div>

                  {/* Remaining resources bar */}
                  <div className="mt-3">
                    <div className="mb-1 flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1 text-fireline-muted">
                        <Package className="h-3 w-3" />
                        Resources
                      </span>
                      <span className="font-mono text-fireline-text tabular-nums">
                        {agent.remaining_resources} / {agent.max_resources}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-fireline-secondary">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${resPct}%`, backgroundColor: resBarColor }}
                      />
                    </div>
                  </div>
                </div>

                <div className="my-2 text-xs text-fireline-muted">
                  Travel {agent.travel_distance_m ?? '—'} m · ETA {agent.eta_minutes == null ? '—' : `${agent.eta_minutes} min`} · Cooldown {agent.cooldown ?? '—'} steps
                  {!!agent.route?.length && <details className="mt-1"><summary>Planned route</summary>
                    <p>{agent.route.map(coord => coord.join(', ')).join(' → ')}</p>
                  </details>}
                </div>
                {/* Action explanation */}
                <div className="mt-3 rounded-md border border-fireline-border/80 bg-fireline-secondary/80 px-2.5 py-2">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-fireline-muted">
                    <span className="flex items-center gap-1">
                      <MessageSquareText className="h-3 w-3 text-fireline-risk" />
                      Decision Explanation
                    </span>
                    {agent.last_action && (
                      <span className="rounded bg-fireline-panel px-1.5 py-0.5 font-mono text-[9px] text-fireline-risk">
                        {agent.last_action.action_type}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-fireline-text/90">
                    {agent.last_action?.reason ?? 'No action recorded yet.'}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
