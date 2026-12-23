import React from 'react';
import { Check, ChevronDown, Loader2, Pencil, Play, Plus, Trash2, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { ScheduledTaskGridRow } from '../../shared/api/contracts/scheduler/types';
import {
  AppToast,
  AppButton,
  INSPECTOR_RAIL_ASIDE_CLASS,
  INSPECTOR_RAIL_INNER_CLASS,
  INSPECTOR_RAIL_TITLE_CLASS,
  QueryErrorPanel,
  UiSwitch,
  ToolbarSearchInput,
} from '../../shared/ui';
import { TEXT_SECONDARY_CLASS } from '../../shared/ui/neutralTones';
import { ActionTooltip } from '../../shared/ui/ActionTooltip';
import { useCultureT } from '../../core/culture/CultureContext';
import { operationsKey } from '../../core/culture/translations/cultureKeyHelpers';
import type { useScheduledTasksPage } from '../../features/scheduled-tasks/hooks/useScheduledTasksPage';
import { ScheduledTaskFormModal } from '../../features/scheduled-tasks/components/ScheduledTaskFormModal';
import { ScheduledTaskDeleteModal } from '../../features/scheduled-tasks/components/ScheduledTaskDeleteModal';
import { ACTION_BUTTON_BASE_CLASS } from '../../features/scheduled-tasks/constants';

type ScheduledTasksPageModel = ReturnType<typeof useScheduledTasksPage>;

type ScheduledTasksSchedulesRailProps = {
  page: ScheduledTasksPageModel;
  /** Below lg the rail stacks under the runs: it starts as one header row that opens on request. */
  compact?: boolean;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
};

export const ScheduledTasksSchedulesRail: React.FC<ScheduledTasksSchedulesRailProps> = ({
  page,
  compact = false,
  selectedTaskId,
  onSelectTask,
}) => {
  const t = useCultureT();
  const [opened, setOpened] = React.useState(false);
  const showBody = !compact || opened;
  const tasks = page.presentation.displayItems as ScheduledTaskGridRow[];

  return (
    <aside
      data-testid="background-tasks-schedules-rail"
      className={cn(INSPECTOR_RAIL_ASIDE_CLASS, 'h-full min-h-0 w-full max-w-full')}
    >
      <div className={cn(INSPECTOR_RAIL_INNER_CLASS, 'flex min-h-0 flex-1 flex-col !space-y-3')}>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className={INSPECTOR_RAIL_TITLE_CLASS}>{t('nav.scheduled-tasks')}</h2>
            <span className="flex shrink-0 items-center gap-2">
              <AppButton intent={compact ? 'secondary' : 'create'} size="sm" onClick={page.openCreateModal}>
                <Plus className="h-3.5 w-3.5" aria-hidden />
                {t(operationsKey('scheduler.createSchedule'))}
              </AppButton>
              {compact ? (
                <AppButton
                  intent="utility"
                  size="icon-md"
                  aria-expanded={opened}
                  aria-label={t('nav.scheduled-tasks')}
                  title={t('nav.scheduled-tasks')}
                  onClick={() => setOpened((value) => !value)}
                >
                  <ChevronDown className={cn('h-4 w-4 transition-transform', !opened && 'rotate-180')} aria-hidden />
                </AppButton>
              ) : null}
            </span>
          </div>
          {showBody ? <p className={cn('text-xs', TEXT_SECONDARY_CLASS)}>{t('nav.scheduled-tasks.description')}</p> : null}
        </div>

        {showBody ? (
          <>
        <ToolbarSearchInput
          value={page.searchInput}
          onChange={page.setSearchInput}
          placeholder={t(operationsKey('scheduler.filterPlaceholder'))}
        />

        <UiSwitch
          isSelected={page.scheduler?.enabled ?? false}
          onChange={(checked) => { void page.handleToggleScheduler(checked); }}
          isDisabled={page.isTogglingScheduler}
          label={t(operationsKey('scheduler.enabled'))}
        />

        {page.isError && page.error ? (
          <QueryErrorPanel
            message={t(operationsKey('scheduler.loadFailed'))}
            detail={page.error}
            onRetry={page.retryLoad}
            isRetrying={page.isRefreshing}
          />
        ) : null}

        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto ui-scroll-area-hide-thumb">
          {page.isLoading ? (
            <div className={cn('flex items-center gap-2 py-4 text-xs', TEXT_SECONDARY_CLASS)}>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              {t(operationsKey('scheduler.loading'))}
            </div>
          ) : null}
          {!page.isLoading && !page.isError && tasks.length === 0 ? (
            <p className={cn('py-4 text-xs', TEXT_SECONDARY_CLASS)}>
              {t(operationsKey(page.searchInput.trim() ? 'scheduler.empty' : 'scheduler.emptyNone'))}
            </p>
          ) : null}
          {tasks.map((task) => (
            <ScheduleRailRow
              key={task.id}
              task={task}
              selected={selectedTaskId === task.id}
              isRunning={page.runningTaskId === task.id}
              onSelect={() => onSelectTask(task.id)}
              onEdit={() => page.openEditModal(task)}
              onRunNow={() => { void page.handleRunNow(task); }}
              onDelete={() => page.setDeleteTarget(task)}
              t={t}
            />
          ))}
        </div>
          </>
        ) : null}
      </div>

      <ScheduledTaskFormModal
        open={page.showModal}
        mode={page.modalMode}
        form={page.form}
        functionCatalog={page.functionCatalog}
        schedulerTimezone={page.scheduler?.defaultTimezone || 'UTC'}
        formError={page.formError}
        isSaving={page.isSaving}
        onClose={() => page.setShowModal(false)}
        onSubmit={() => { void page.handleSaveTask(); }}
        onFormChange={page.setForm}
      />

      <ScheduledTaskDeleteModal
        task={page.deleteTarget}
        deleteError={page.deleteError}
        isDeleting={page.isDeleting}
        onCancel={() => page.setDeleteTarget(null)}
        onConfirm={() => { void page.confirmDelete(); }}
      />

      {page.toast ? (
        <AppToast type={page.toast.type} text={page.toast.text} />
      ) : null}
    </aside>
  );
};

type ScheduleRailRowProps = {
  task: ScheduledTaskGridRow;
  selected: boolean;
  isRunning: boolean;
  onSelect: () => void;
  onEdit: () => void;
  onRunNow: () => void;
  onDelete: () => void;
  t: ReturnType<typeof useCultureT>;
};

const ScheduleRailRow: React.FC<ScheduleRailRowProps> = ({
  task,
  selected,
  isRunning,
  onSelect,
  onEdit,
  onRunNow,
  onDelete,
  t,
}) => (
  <div
    className={cn(
      'group rounded-lg border px-2 py-2 transition-colors',
      selected
        ? 'border-cyan-300 bg-cyan-50/80'
        : 'border-transparent hover:border-slate-200 hover:bg-slate-50',
    )}
  >
    <button type="button" className="w-full min-w-0 text-start" onClick={onSelect}>
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{task.name}</span>
        {task.enabled
          ? <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden />
          : <X className="h-3.5 w-3.5 shrink-0 text-rose-700" aria-hidden />}
      </div>
      <span className="mt-0.5 block truncate font-mono text-[11px] text-slate-600">{task.cron}</span>
    </button>
    <div className="mt-1.5 flex items-center justify-end gap-0.5">
      <ActionTooltip content={t('actions.edit')}>
        <button type="button" className={ACTION_BUTTON_BASE_CLASS} onClick={(e) => { e.stopPropagation(); onEdit(); }} aria-label={t('actions.edit')}>
          <Pencil className="h-3.5 w-3.5" />
        </button>
      </ActionTooltip>
      <ActionTooltip content={t('actions.runNow')}>
        <button type="button" className={ACTION_BUTTON_BASE_CLASS} disabled={isRunning} onClick={(e) => { e.stopPropagation(); onRunNow(); }} aria-label={t('actions.runNow')}>
          {isRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
        </button>
      </ActionTooltip>
      <ActionTooltip content={t('actions.delete')}>
        <button type="button" className={ACTION_BUTTON_BASE_CLASS} onClick={(e) => { e.stopPropagation(); onDelete(); }} aria-label={t('actions.delete')}>
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </ActionTooltip>
    </div>
  </div>
);