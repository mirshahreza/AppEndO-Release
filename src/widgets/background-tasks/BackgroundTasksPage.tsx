
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '../../lib/utils';
import { JobsWorkspace } from '../../features/jobs/components/JobsWorkspace';
import { useJobsPage } from '../../features/jobs/hooks/useJobsPage';
import { useScheduledTasksPage } from '../../features/scheduled-tasks/hooks/useScheduledTasksPage';
import { useViewportTier } from '../../shared/lib/useViewportTier';
import { isCompactChromeTier } from '../../shared/lib/viewportTokens';
import {
  INSPECTOR_RAIL_DEFAULT_WIDTH_PX,
  INSPECTOR_RAIL_MAX_WIDTH_PX,
  INSPECTOR_RAIL_MIN_WIDTH_PX,
  ListPageShell,
  WORKSPACE_SPLIT_PANEL_KEYS,
  WorkspaceVerticalSplitHandle,
  useWorkspaceVerticalSplitPanel,
} from '../../shared/ui';
import { ScheduledTasksSchedulesRail } from './ScheduledTasksSchedulesRail';

function resolveRailWidthPx(size: number): number {
  return size < INSPECTOR_RAIL_MIN_WIDTH_PX ? INSPECTOR_RAIL_DEFAULT_WIDTH_PX : size;
}

function useDocumentRtl(): boolean {
  const [rtl, setRtl] = useState(() => (
    typeof document !== 'undefined' && document.documentElement.getAttribute('dir') === 'rtl'
  ));
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const root = document.documentElement;
    const sync = () => setRtl(root.getAttribute('dir') === 'rtl');
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['dir'] });
    return () => observer.disconnect();
  }, []);
  return rtl;
}

export const BackgroundTasksPage: React.FC = () => {
  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(null);
  const schedulesPage = useScheduledTasksPage();
  const jobsPage = useJobsPage({ scheduledTaskIdFilter: selectedScheduleId });
  const compactChrome = isCompactChromeTier(useViewportTier());
  const rtl = useDocumentRtl();

  const selectedSchedule = useMemo(() => {
    if (!selectedScheduleId) return null;
    const task = schedulesPage.scheduler?.tasks.find((row) => row.id === selectedScheduleId);
    return task ? { id: task.id, name: task.name } : null;
  }, [schedulesPage.scheduler?.tasks, selectedScheduleId]);

  const handleSelectSchedule = useCallback((taskId: string) => {
    setSelectedScheduleId((current) => (current === taskId ? null : taskId));
  }, []);

  const containerRef = useRef<HTMLDivElement>(null);
  const railSplit = useWorkspaceVerticalSplitPanel({
    panelKey: WORKSPACE_SPLIT_PANEL_KEYS.backgroundTasksSchedules,
    defaultSize: INSPECTOR_RAIL_DEFAULT_WIDTH_PX,
    minSize: INSPECTOR_RAIL_MIN_WIDTH_PX,
    maxSize: INSPECTOR_RAIL_MAX_WIDTH_PX,
    measure: rtl ? 'leading' : 'trailing',
    containerRef,
    side: rtl ? 'start' : 'end',
    collapsible: false,
    persist: true,
    displayClassName: 'hidden lg:block',
  });
  const railWidthPx = resolveRailWidthPx(railSplit.size);

  const railColumn = (
    <div
      className={cn('min-h-0 shrink-0 overflow-hidden', compactChrome ? 'max-h-[45%] w-full' : '')}
      style={compactChrome ? undefined : { width: railWidthPx, flex: '0 0 auto' }}
    >
      <ScheduledTasksSchedulesRail
        page={schedulesPage}
        selectedTaskId={selectedScheduleId}
        onSelectTask={handleSelectSchedule}
      />
    </div>
  );

  const runsColumn = (
    <div className="min-h-0 min-w-0 flex-1 overflow-hidden">
      <JobsWorkspace
        embedded
        page={jobsPage}
        scheduleFilter={selectedSchedule}
        onClearScheduleFilter={() => setSelectedScheduleId(null)}
      />
    </div>
  );

  const splitHandle = (
    <WorkspaceVerticalSplitHandle
      {...railSplit.splitHandleProps}
      appearance="ghost"
      displayClassName="hidden lg:block"
    />
  );

  return (
    <ListPageShell onGridScroll={jobsPage.onGridScroll} data-testid="background-tasks-page">
      <div
        ref={containerRef}
        className={cn(
          'flex min-h-0 flex-1 flex-col lg:flex-row lg:items-stretch',
          railSplit.isResizing && 'select-none',
        )}
      >
        {/* Desktop RTL puts the rail first; compact always stacks runs first, then schedules. */}
        {rtl && !compactChrome ? (
          <>
            {railColumn}
            {splitHandle}
            {runsColumn}
          </>
        ) : (
          <>
            {runsColumn}
            {splitHandle}
            {railColumn}
          </>
        )}
      </div>
    </ListPageShell>
  );
};
