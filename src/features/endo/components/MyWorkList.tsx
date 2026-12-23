import React, { useState } from 'react';
import { Ban, Pause, Play, Trash2 } from 'lucide-react';
import { useCulture } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import {
  scheduleEventTitleKey,
  type MyBackgroundTask,
  type MyScheduledAction,
  type ScheduledActionStatus,
  type ScheduledRun,
  type ScheduledRunStatus,
} from '../../../shared/api/contracts/ai/scheduledAction';
import { isWorkDoneNote, workReasonTextKey } from '../../../shared/api/contracts/ai/workReason';
import {
  useChangeMyWorkMutation,
  useMyBackgroundTasksQuery,
  useMyScheduleQuery,
  useMySchedulesQuery,
  type MyWorkChange,
} from '../../../shared/api/queries/mySchedules';
import { AppButton, ConfirmDialogShell, DestructiveConfirmBody, QueryErrorPanel } from '../../../shared/ui';
import { BORDER_DEFAULT_CLASS, DIVIDE_SUBTLE_CLASS, TEXT_MUTED_CLASS, TEXT_STRONG_CLASS } from '../../../shared/ui/neutralTones';
import { formatScheduleTimes } from '../lib/scheduleText';

/**
 * #203 — the work the user left for later or for the background: when it comes next, why it waits,
 * what came of it; pause, resume, end or delete it.
 */

const STATUS_CLASS: Record<ScheduledActionStatus, string> = {
  active: 'text-emerald-700', paused: 'text-amber-700', done: 'text-sky-700', stopped: 'text-rose-600',
};
const RUN_CLASS: Record<ScheduledRunStatus, string> = {
  pending: 'text-sky-700',
  running: 'text-sky-700',
  waiting_approval: 'text-amber-700',
  completed: 'text-emerald-700',
  failed: 'text-rose-600',
  stopped: 'text-rose-600',
  skipped: 'text-amber-700',
};
const OPEN_TASK = new Set<MyBackgroundTask['status']>(['pending', 'running', 'waiting_approval']);
const LIST_CLASS = cn('flex flex-col divide-y rounded border', DIVIDE_SUBTLE_CLASS, BORDER_DEFAULT_CLASS);

/** Work that changed nothing, or only part of it, is not called done. */
const RunStatus: React.FC<{ run: { status: ScheduledRunStatus; reason: string | null } }> = ({ run }) => {
  const { t } = useCulture();
  const note = run.status === 'completed' && isWorkDoneNote(run.reason) ? run.reason : null;
  return <span className={note ? 'text-amber-700' : RUN_CLASS[run.status]}>{t(`endo.work.run.${note ?? run.status}`)}</span>;
};

/** What came of one run: why it did not happen or go well, and its answer. */
const Outcome: React.FC<{ run: Pick<ScheduledRun, 'reason' | 'result' | 'error'> }> = ({ run }) => {
  const { t } = useCulture();
  const reasonKey = workReasonTextKey(run.reason);
  return (
    <>
      {reasonKey ? <p className="text-amber-700">{t(reasonKey)}</p> : null}
      {run.error && (!reasonKey || run.reason === 'partly_done') ? <p className="break-words text-rose-600" dir="auto">{run.error}</p> : null}
      {run.result ? <p className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words" dir="auto">{run.result}</p> : null}
    </>
  );
};

const LastRuns: React.FC<{ action: MyScheduledAction }> = ({ action }) => {
  const { t, locale, calendar } = useCulture();
  const query = useMyScheduleQuery(action.id);
  if (query.isLoading) return <p className={TEXT_MUTED_CLASS}>{t('endo.grants.loading')}</p>;
  if (query.isError) return <QueryErrorPanel message={t('endo.work.loadFailed')} onRetry={() => { void query.refetch(); }} isRetrying={query.isFetching} />;
  const runs = query.data?.runs ?? [];
  if (runs.length === 0) return <p className={TEXT_MUTED_CLASS}>{t('endo.work.noResults')}</p>;
  return (
    <ul className="mt-1 flex flex-col gap-1.5">
      {runs.map((run) => (
        <li key={run.id} data-testid="my-work-run">
          <p className={TEXT_MUTED_CLASS}>
            <bdi>{formatScheduleTimes([run.dueAt], action.schedule.timeZone, locale, calendar)}</bdi>
            {' · '}<RunStatus run={run} />
          </p>
          <Outcome run={run} />
        </li>
      ))}
    </ul>
  );
};

type Asked = MyWorkChange & { title: string };
type Ask = (change: Asked) => void;

const IconAction: React.FC<{ change: Asked; onAsk: Ask; disabled: boolean }> = ({ change, onAsk, disabled }) => {
  const { t } = useCulture();
  const name = change.action === 'stopTask' ? 'stop' : change.action;
  const icon = {
    pause: <Pause className="h-3.5 w-3.5 text-amber-600" />,
    resume: <Play className="h-3.5 w-3.5 text-emerald-600" />,
    stop: <Ban className="h-3.5 w-3.5 text-rose-600" />,
    delete: <Trash2 className="h-3.5 w-3.5 text-rose-600" />,
  }[name];
  return (
    <AppButton
      intent="secondary"
      size="icon-sm"
      aria-label={t(`endo.work.${name}Named`).replace('{title}', () => change.title)}
      title={t(`endo.work.${name}`)}
      disabled={disabled}
      onClick={() => onAsk(change)}
    >
      {icon}
    </AppButton>
  );
};

const PlannedRow: React.FC<{ action: MyScheduledAction; onAsk: Ask; busy: boolean }> = ({ action, onAsk, busy }) => {
  const { t, locale, calendar } = useCulture();
  const [open, setOpen] = useState(false);
  const { schedule, lastRun } = action;
  const time = (at: string) => <bdi>{formatScheduleTimes([at], schedule.timeZone, locale, calendar)}</bdi>;
  const reasonKey = workReasonTextKey(action.statusReason);
  const actions: MyWorkChange['action'][] = [
    ...(action.status === 'active' ? ['pause' as const] : []),
    ...(action.status === 'paused' ? ['resume' as const] : []),
    ...(action.status === 'active' || action.status === 'paused' ? ['stop' as const] : []),
    'delete',
  ];
  return (
    <li className="flex items-start gap-2 px-3 py-2" data-testid="my-work-row">
      <div className={cn('min-w-0 flex-1 text-xs', TEXT_STRONG_CLASS)}>
        <p className="break-words text-sm font-semibold" dir="auto">{action.title}</p>
        <p className={TEXT_MUTED_CLASS}>
          <span className={STATUS_CLASS[action.status]}>{t(`endo.work.status.${action.status}`)}</span>
          {' · '}{t(`endo.work.kind.${action.kind}`)}
          {schedule.kind === 'cron' ? ` · ${t('endo.work.repeats')}` : null}
        </p>
        {reasonKey ? <p className="text-amber-700">{t(reasonKey)}</p> : null}
        {schedule.kind === 'event' ? <p>{t('endo.schedule.event')} {t(scheduleEventTitleKey(schedule.eventType))}</p> : null}
        {action.nextRunAt ? <p>{t('endo.work.next')} {time(action.nextRunAt)}</p> : null}
        {lastRun ? (
          <p>
            {t('endo.work.last')} {time(lastRun.dueAt)}
            {' · '}<RunStatus run={lastRun} />
          </p>
        ) : null}
        {lastRun ? (
          <AppButton intent="utility" size="sm" className="mt-1" aria-expanded={open} onClick={() => setOpen(!open)}>
            {t(open ? 'endo.work.hideResults' : 'endo.work.showResults')}
          </AppButton>
        ) : null}
        {open ? <LastRuns action={action} /> : null}
      </div>
      {actions.map((name) => <IconAction key={name} change={{ id: action.id, action: name, title: action.title }} onAsk={onAsk} disabled={busy} />)}
    </li>
  );
};

const TaskRow: React.FC<{ task: MyBackgroundTask; onAsk: Ask; busy: boolean }> = ({ task, onAsk, busy }) => {
  const { t, locale, calendar, timezone } = useCulture();
  return (
    <li className="flex items-start gap-2 px-3 py-2" data-testid="my-task-row">
      <div className={cn('min-w-0 flex-1 text-xs', TEXT_STRONG_CLASS)}>
        <p className="break-words text-sm font-semibold" dir="auto">{task.title}</p>
        <p className={TEXT_MUTED_CLASS}>
          <RunStatus run={task} />
          {' · '}{t('endo.work.started')} <bdi>{formatScheduleTimes([task.startedAt], timezone ?? 'UTC', locale, calendar)}</bdi>
        </p>
        <Outcome run={task} />
      </div>
      {OPEN_TASK.has(task.status) ? <IconAction change={{ id: task.id, action: 'stopTask', title: task.title }} onAsk={onAsk} disabled={busy} /> : null}
    </li>
  );
};

export const MyWorkList: React.FC = () => {
  const { t } = useCulture();
  const planned = useMySchedulesQuery();
  const tasks = useMyBackgroundTasksQuery();
  const change = useChangeMyWorkMutation();
  /** Ending and deleting cannot be undone, so they are asked first. */
  const [asked, setAsked] = useState<Asked | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (input: Asked): Promise<void> => {
    setError(null);
    try {
      await change.mutateAsync({ id: input.id, action: input.action });
      setAsked(null);
    } catch {
      setError(t('endo.work.changeFailed'));
    }
  };
  const onAsk: Ask = (input) => {
    setError(null);
    if (input.action === 'pause' || input.action === 'resume') void run(input);
    else setAsked(input);
  };

  if (planned.isLoading || tasks.isLoading) return <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('endo.grants.loading')}</p>;
  if (planned.isError || tasks.isError) {
    return (
      <QueryErrorPanel
        message={t('endo.work.loadFailed')}
        onRetry={() => { void planned.refetch(); void tasks.refetch(); }}
        isRetrying={planned.isFetching || tasks.isFetching}
      />
    );
  }
  const actions = planned.data ?? [];
  const once = tasks.data ?? [];
  const word = asked?.action === 'delete' ? 'delete' : 'stop';

  return (
    <div className="flex flex-col gap-3">
      {error && !asked ? <p className="text-xs text-rose-600" role="alert">{error}</p> : null}
      {actions.length === 0 && once.length === 0 ? <p className={cn('text-xs', TEXT_MUTED_CLASS)}>{t('endo.work.empty')}</p> : null}
      {actions.length > 0 ? (
        <section aria-label={t('endo.work.planned')}>
          <p className={cn('mb-1 text-xs font-semibold', TEXT_MUTED_CLASS)}>{t('endo.work.planned')}</p>
          <ul className={LIST_CLASS}>
            {actions.map((action) => <PlannedRow key={action.id} action={action} onAsk={onAsk} busy={change.isPending} />)}
          </ul>
        </section>
      ) : null}
      {once.length > 0 ? (
        <section aria-label={t('endo.work.tasks')}>
          <p className={cn('mb-1 text-xs font-semibold', TEXT_MUTED_CLASS)}>{t('endo.work.tasks')}</p>
          <ul className={LIST_CLASS}>
            {once.map((task) => <TaskRow key={task.id} task={task} onAsk={onAsk} busy={change.isPending} />)}
          </ul>
        </section>
      ) : null}
      {asked ? (
        <ConfirmDialogShell
          size="sm"
          title={t(`endo.work.${word}`)}
          icon={word === 'delete' ? <Trash2 className="h-4 w-4" /> : <Ban className="h-4 w-4" />}
          confirmIntent="destructive"
          cancelLabel={t('actions.cancel')}
          confirmLabel={t(`endo.work.${word}`)}
          confirmingLabel={t('endo.work.changing')}
          isConfirming={change.isPending}
          error={error}
          onConfirm={() => { void run(asked); }}
          onClose={() => { setError(null); setAsked(null); }}
        >
          <DestructiveConfirmBody question={t(`endo.work.${word}Question`)} warning={t(`endo.work.${word}Warning`)} entityName={asked.title} />
        </ConfirmDialogShell>
      ) : null}
    </div>
  );
};
