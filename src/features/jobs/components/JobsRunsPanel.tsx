import React, { useMemo } from 'react';
import { Plus } from 'lucide-react';
import {
  AppTableGrid,
  AppToast,
  GridPagingFooter,
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  QueryErrorPanel,
  ToolbarActionGroupWithRefresh,
  ToolbarFilterSelect,
  ToolbarSearchInput,
  ListPageToolbarFrame,
} from '../../../shared/ui';
import type { JobGridRow } from '../../../shared/api/contracts/jobs/types';
import { useCultureT } from '../../../core/culture/CultureContext';
import { operationsKey } from '../../../core/culture/translations/cultureKeyHelpers';
import { getJobSortOptions, getJobStatusOptions, interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import type { JobsPageModel } from './JobsWorkspace';
import { APP_LIST_PREFERENCE_KEYS } from '../../../shared/lib/listPreferenceKeys';
import { JobCancelModal } from './JobCancelModal';
import { JobEnqueueModal } from './JobEnqueueModal';

export type JobsRunsPanelProps = {
  page: JobsPageModel;
  scheduleFilter?: { id: string; name: string } | null;
  onClearScheduleFilter?: () => void;
};

export const JobsRunsPanel: React.FC<JobsRunsPanelProps> = ({
  page,
  scheduleFilter,
  onClearScheduleFilter,
}) => {
  const t = useCultureT();
  const stats = page.stats;
  // Live counts ride on the status options, so the narrow runs toolbar keeps one row.
  const statusOptions = useMemo(() => getJobStatusOptions(t).map((option) => {
    const count = option.value === 'running' ? stats?.running : option.value === 'pending' ? stats?.pending : undefined;
    return count == null ? option : { ...option, label: `${option.label} (${count})` };
  }), [stats?.pending, stats?.running, t]);
  const sortOptions = useMemo(() => getJobSortOptions(t), [t]);

  return (
    <>
      <ListPageToolbarFrame>
        <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
          <ToolbarSearchInput
            value={page.searchInput}
            onChange={page.setSearchInput}
            placeholder={t(operationsKey('jobs.filterPlaceholder'))}
          />
          <ToolbarFilterSelect
            value={page.statusFilter}
            options={statusOptions}
            onChange={page.setStatusFilter}
            ariaLabel={t(operationsKey('jobs.filterStatusAria'))}
            allLabel={t(operationsKey('jobs.status.all'))}
            allOptionPrefixWithAriaLabel={false}
          />
          {scheduleFilter && onClearScheduleFilter ? (
            <button
              type="button"
              className="max-w-full truncate rounded-md border border-cyan-200 bg-cyan-50 px-2 py-1 text-xs font-medium text-cyan-800 hover:bg-cyan-100"
              onClick={onClearScheduleFilter}
              title={t(operationsKey('jobs.clearScheduleFilter'))}
            >
              {interpolateOperationsTemplate(t(operationsKey('jobs.filterBySchedule')), {
                name: scheduleFilter.name,
              })}
            </button>
          ) : null}
        </div>
        <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
          <ToolbarActionGroupWithRefresh
            onRefresh={page.retryLoad}
            isRefreshing={page.isRefreshing}
            actions={[
              {
                id: 'enqueue-job',
                label: t(operationsKey('jobs.enqueue')),
                icon: <Plus className="h-3.5 w-3.5" aria-hidden="true" />,
                intent: 'create',
                priority: 'always',
                onClick: page.openEnqueueModal,
              },
            ]}
          />
        </div>
      </ListPageToolbarFrame>

      <AppTableGrid
        presentation="auto"
        persistListKey={APP_LIST_PREFERENCE_KEYS.jobs}
        columns={page.gridColumns}
        getCardRowActions={page.getCardRowActions}
        rows={page.presentation.displayItems}
        getRowKey={(job: JobGridRow) => job.id}
        compact={{ tablet: { cardsPerRow: 2 } }}
        isLoading={page.isLoading}
        loadingMessage={t(operationsKey('jobs.loading'))}
        errorContent={
          page.isError && page.error ? (
            <QueryErrorPanel
              message={t(operationsKey('jobs.loadFailed'))}
              detail={page.error}
              onRetry={page.retryLoad}
              isRetrying={page.isRefreshing}
            />
          ) : undefined
        }
        isEmpty={!page.isLoading && !page.isError && page.presentation.displayItems.length === 0}
        emptyMessage={t(operationsKey('jobs.empty'))}
        footer={(
          <GridPagingFooter
            totalCount={page.presentation.totalCount}
            safePage={page.presentation.safePage}
            pageSize={page.pageSize}
            onPageSizeChange={page.setPageSize}
            sortBy="created_at"
            sortOptions={sortOptions}
            onSortByChange={() => undefined}
            sortDirection="desc"
            onToggleSortDirection={() => undefined}
            showSortControls={false}
            totalPages={page.presentation.totalPages}
            pageNumbers={page.presentation.pageNumbers}
            onPageChange={page.presentation.setPage}
            listMode={page.listMode}
            onListModeChange={page.setListMode}
            visibleInfiniteCount={page.presentation.visibleInfiniteCount}
          />
        )}
      />

      <JobEnqueueModal
        open={page.showEnqueueModal}
        form={page.enqueueForm}
        functionCatalog={page.functionCatalog}
        formError={page.enqueueError}
        isSaving={page.isEnqueueing}
        onClose={() => page.setShowEnqueueModal(false)}
        onSubmit={() => { void page.handleEnqueue(); }}
        onFormChange={page.setEnqueueForm}
      />

      <JobCancelModal
        job={page.cancelTarget}
        cancelError={page.cancelError}
        isCancelling={page.isCancelling}
        onCancel={() => page.setCancelTarget(null)}
        onConfirm={() => { void page.confirmCancel(); }}
      />

      {page.toast ? (
        <AppToast type={page.toast.type} text={page.toast.text} />
      ) : null}
    </>
  );
};