import React, { useState } from 'react';
import type {
  ActiveNavSection,
  BackendConnectionStatus,
  DataSourceMode,
  SimulationLifecycleStatus,
} from '../../types/simulation';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

interface DashboardLayoutProps {
  activeSection: ActiveNavSection;
  onSelectSection: (section: ActiveNavSection) => void;
  title: string;
  subtitle: string;
  lifecycleStatus: SimulationLifecycleStatus;
  elapsedMinutes: number | null;
  step: number | null;
  maxSteps?: number;
  activeFireCells: number | null;
  agentCount: number;
  connection: BackendConnectionStatus;
  mode: DataSourceMode;
  onChangeMode: (mode: DataSourceMode) => void;
  onRetryConnection: () => void;
  children: React.ReactNode;
  runControls?: React.ReactNode;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  activeSection,
  onSelectSection,
  title,
  subtitle,
  lifecycleStatus,
  elapsedMinutes,
  step,
  maxSteps,
  activeFireCells,
  agentCount,
  connection,
  mode,
  onChangeMode,
  onRetryConnection,
  children,
  runControls,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-fireline-bg text-fireline-text">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={onSelectSection}
        mode={mode}
        activeFireCells={activeFireCells}
        agentCount={agentCount}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar
          onOpenMobileMenu={() => setMobileOpen(true)}
          title={title}
          subtitle={subtitle}
          lifecycleStatus={lifecycleStatus}
          elapsedMinutes={elapsedMinutes}
          step={step}
          maxSteps={maxSteps}
          connection={connection}
          mode={mode}
          onChangeMode={onChangeMode}
          onRetryConnection={onRetryConnection}
        />

        {runControls}
        <main className="tactical-grid-bg flex-1 overflow-y-auto px-4 py-4 lg:px-6 lg:py-5">
          <div className="mx-auto max-w-[1600px] space-y-5">{children}</div>
        </main>
      </div>
    </div>
  );
};
