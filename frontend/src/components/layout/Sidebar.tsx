import React from 'react';
import {
  Activity,
  BarChart3,
  BrainCircuit,
  Flame,
  GitCompareArrows,
  LayoutDashboard,
  Wind,
  X,
} from 'lucide-react';
import type { ActiveNavSection } from '../../types/simulation';

interface SidebarProps {
  activeSection: ActiveNavSection;
  onSelectSection: (section: ActiveNavSection) => void;
  activeFireCells: number | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: ActiveNavSection;
  label: string;
  sublabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'command', label: 'Command Centre', sublabel: 'Live 3D simulation', icon: LayoutDashboard },
  { id: 'comparison', label: 'Strategy Comparison', sublabel: 'Side-by-side results', icon: GitCompareArrows },
  { id: 'emergency', label: 'Emergency Replanning', sublabel: 'Wind shift response', icon: Wind },
  { id: 'intelligence', label: 'Predictive Intelligence', sublabel: 'Data & model review', icon: BrainCircuit },
  { id: 'analytics', label: 'Performance Analytics', sublabel: 'Metrics & trends', icon: BarChart3 },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  activeFireCells,
  mobileOpen,
  onCloseMobile,
}) => {
  const content = (
    <div className="flex h-full w-64 flex-col border-r border-fireline-border bg-fireline-panel">
      {/* Brand identity */}
      <div className="flex items-center justify-between border-b border-fireline-border px-4 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-fireline-fire/40 bg-fireline-card">
            <Flame className="h-5 w-5 text-fireline-fire" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-wider text-fireline-text">THE FIRELINE</div>
            <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-fireline-muted">
              Wildfire Intelligence
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="rounded-md p-1 text-fireline-muted hover:bg-fireline-card hover:text-fireline-text lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation links */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Main Navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              className={`group flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                isActive
                  ? 'border-fireline-risk/40 bg-fireline-card text-fireline-text'
                  : 'border-transparent text-fireline-muted hover:bg-fireline-card/60 hover:text-fireline-text'
              }`}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition-colors ${
                  isActive
                    ? 'border-fireline-fire/40 bg-fireline-fire/15 text-fireline-fire'
                    : 'border-fireline-border bg-fireline-bg text-fireline-muted group-hover:text-fireline-text'
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">{item.label}</div>
                <div className="truncate text-[10px] text-fireline-muted/80">{item.sublabel}</div>
              </div>
              {item.id === 'command' && activeFireCells !== null && activeFireCells > 0 && (
                <span className="rounded bg-fireline-fire/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-fireline-fire tabular-nums">
                  {activeFireCells}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Compact operational scale footer */}
      <div className="border-t border-fireline-border p-3">
        <div className="rounded-lg border border-fireline-border bg-fireline-card/60 px-3 py-2.5">
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-fireline-text">
            <Activity className="h-3.5 w-3.5 text-fireline-risk" />
            Simulation Scale
          </div>
          <div className="grid grid-cols-2 gap-y-1 text-[11px] text-fireline-muted tabular-nums">
            <span>Grid</span>
            <span className="text-right font-mono text-fireline-text">64 × 64</span>
            <span>Resolution</span>
            <span className="text-right font-mono text-fireline-text">100 m / cell</span>
            <span>Interval</span>
            <span className="text-right font-mono text-fireline-text">10 min / step</span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden h-full shrink-0 lg:block">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full shadow-2xl">{content}</div>
        </div>
      )}
    </>
  );
};
