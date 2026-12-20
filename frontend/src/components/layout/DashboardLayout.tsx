import React, { useState } from 'react';
import type {
  ActiveNavSection,
  BackendConnectionStatus,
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
  connection: BackendConnectionStatus;
  onRetryConnection: () => void;
  presentationMode: boolean;
  onTogglePresentation: () => void;
  children: React.ReactNode;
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
  connection,
  onRetryConnection,
  presentationMode,
  onTogglePresentation,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-fireline-bg text-fireline-text">
      {!presentationMode && (
        <Sidebar
          activeSection={activeSection}
          onSelectSection={onSelectSection}
          activeFireCells={activeFireCells}
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar
          onOpenMobileMenu={() => setMobileOpen(true)}
          title={title}
          subtitle={subtitle}
          activeSection={activeSection}
          onSelectSection={onSelectSection}
          lifecycleStatus={lifecycleStatus}
          elapsedMinutes={elapsedMinutes}
          step={step}
          maxSteps={maxSteps}
          connection={connection}
          onRetryConnection={onRetryConnection}
          presentationMode={presentationMode}
          onTogglePresentation={onTogglePresentation}
        />

        <main className="flex-1 overflow-y-auto px-4 py-3 lg:px-5 lg:py-4">
          <div className="mx-auto max-w-[1720px] space-y-4">{children}</div>
        </main>
      </div>
    </div>
  );
};
