import React from 'react';
import { ListPageShell } from '../../../shared/ui';
import { useJobsPage, type UseJobsPageOptions } from '../hooks/useJobsPage';
import { JobsRunsPanel } from './JobsRunsPanel';

export type JobsPageModel = ReturnType<typeof useJobsPage>;

export type JobsWorkspaceProps = {
  embedded?: boolean;
  page?: JobsPageModel;
  jobsPageOptions?: UseJobsPageOptions;
  scheduleFilter?: { id: string; name: string } | null;
  onClearScheduleFilter?: () => void;
};

export const JobsWorkspace: React.FC<JobsWorkspaceProps> = ({
  embedded = false,
  page: pageProp,
  jobsPageOptions,
  scheduleFilter,
  onClearScheduleFilter,
}) => {
  const pageFromHook = useJobsPage(jobsPageOptions ?? {});
  const page = pageProp ?? pageFromHook;

  const panel = (
    <JobsRunsPanel
      page={page}
      scheduleFilter={scheduleFilter}
      onClearScheduleFilter={onClearScheduleFilter}
    />
  );

  if (embedded) {
    return panel;
  }

  return (
    <ListPageShell onGridScroll={page.onGridScroll}>
      {panel}
    </ListPageShell>
  );
};