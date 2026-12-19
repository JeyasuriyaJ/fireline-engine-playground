import React from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  Flame,
  GitCompareArrows,
  LayoutDashboard,
  Map,
  Plug,
  X,
} from 'lucide-react';
import type { ActiveNavSection, DataSourceMode } from '../../types/simulation';

interface SidebarProps {
  activeSection: ActiveNavSection;
  onSelectSection: (section: ActiveNavSection) => void;
  mode: DataSourceMode;
  activeFireCells: number | null;
  agentCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: ActiveNavSection;
  label: string;
  sublabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', sublabel: 'Live ops dashboard', icon: LayoutDashboard },
  { id: 'map', label: 'Fire map', sublabel: '64×64 simulation grid', icon: Map },
  { id: 'agents', label: 'Field units', sublabel: 'Member 3 units', icon: Bot },
  { id: 'charts', label: 'Run history', sublabel: 'History & curves', icon: BarChart3 },
  { id: 'comparison', label: 'Comparison', sublabel: 'Baseline vs Optimised', icon: GitCompareArrows },
  { id: 'integration', label: 'Data & AI', sublabel: 'Preprocessing & models', icon: Plug },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  mode,
  activeFireCells,
  agentCount,
  mobileOpen,
  onCloseMobile,
}) => {
  const content = (
    <div className="flex h-full w-64 flex-col border-r border-fireline-border bg-fireline-secondary">
      {/* Brand identity */}
      <div className="flex items-center justify-between border-b border-fireline-border px-4 py-4">
        <div className="flex items-center gap-3">
          <div className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-fireline-forest bg-fireline-bg shadow-inner">
            <Flame className="h-5 w-5 text-fireline-fire" />
            
          </div>
          <div>
            <div className="text-sm font-bold tracking-wider text-fireline-text">THE FIRELINE</div>
            <div className="text-[10px] font-medium uppercase tracking-[0.16em] text-fireline-muted">
              Ooty Hacks 2026
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="rounded-md p-1 text-fireline-muted hover:bg-fireline-panel hover:text-fireline-text lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation links */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Main Navigation">
        <div className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-fireline-muted/80">
          Operations
        </div>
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
              className={`group flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-all ${
                isActive
                  ? 'border-fireline-forest bg-fireline-panel text-fireline-text shadow-sm'
                  : 'border-transparent text-fireline-muted hover:border-fireline-border hover:bg-fireline-panel/50 hover:text-fireline-text'
              }`}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition-colors ${
                  isActive
                    ? 'border-fireline-fire/50 bg-fireline-fire/15 text-fireline-fire'
                    : 'border-fireline-border bg-fireline-bg text-fireline-muted group-hover:text-fireline-text'
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{item.label}</div>
                <div className="truncate text-[11px] text-fireline-muted/80">{item.sublabel}</div>
              </div>
              {item.id === 'map' && activeFireCells !== null && activeFireCells > 0 && (
                <span className="rounded bg-fireline-fire/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-fireline-fire tabular-nums">
                  {activeFireCells}
                </span>
              )}
              {item.id === 'agents' && agentCount > 0 && (
                <span className="rounded bg-fireline-contain/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-fireline-contain tabular-nums">
                  {agentCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Grid spec & source footer */}
      <div className="border-t border-fireline-border p-3">
        <div className="rounded-lg border border-fireline-border bg-fireline-bg/80 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-fireline-text">
              <Activity className="h-3.5 w-3.5 text-fireline-risk" />
              Grid Contract
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                mode === 'mock'
                  ? 'bg-fireline-warning/15 text-fireline-warning'
                  : 'bg-fireline-success/15 text-fireline-success'
              }`}
            >
              {mode === 'mock' ? 'Mock' : 'Live API'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-y-1.5 font-mono text-[11px] text-fireline-muted tabular-nums">
            <span>Dimensions</span>
            <span className="text-right text-fireline-text">64 × 64</span>
            <span>Resolution</span>
            <span className="text-right text-fireline-text">100 m / cell</span>
            <span>Step Interval</span>
            <span className="text-right text-fireline-text">10 min</span>
            <span>Cell Area</span>
            <span className="text-right text-fireline-text">1.0 ha</span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden h-full shrink-0 lg:block">{content}</aside>

      {/* Mobile slide-over drawer */}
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
