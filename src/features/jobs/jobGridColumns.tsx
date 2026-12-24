import React from 'react';
import { DisplayDate } from '../../core/culture/displayDate';
import { Ban, RotateCcw } from 'lucide-react';
import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import { columnCommonKey } from '../../core/culture/translations/cultureKeyHelpers';
import { formatJobStatusLabel } from '../../shared/operations/operationsI18n';
import type { AppTableGridColumnDef } from '../../shared/lib/appTableGridQuery';
import type { JobGridRow } from '../../shared/api/contracts/jobs/types';
import { gridActionsColumnWidthForOverlayLastColumn } from '../../shared/lib/gridRowActions';
import { AppGridRowActions, type GridRowActionItem } from '../../shared/ui/AppGridRowActions';
import {
  canCancelJob,
  canRetryJob,
  isJobActive,
} from '../../shared/lib/jobPayload';

/** Date-only cells (yyyy-mm-dd): wide enough for the value, not the 150px audit width. */
const JOB_DATE_COLUMN_WIDTH = 92;
const JOB_STATUS_COLUMN_WIDTH = 104;

const JobDateCell: React.FC<{ value: string | null }> = ({ value }) => (
  <span className="whitespace-nowrap text-slate-600"><DisplayDate value={value} /></span>
);

const statusClassName = (status: string) => {
  switch (status) {
    case 'pending':
      return 'text-amber-700 bg-amber-50 border-amber-200';
    case 'running':
      return 'text-cyan-700 bg-cyan-50 border-cyan-200';
    case 'completed':
      return 'text-emerald-700 bg-emerald-50 border-emerald-200';
    case 'failed':
      return 'text-rose-700 bg-rose-50 border-rose-200';
    case 'cancelled':
      return 'text-slate-600 bg-slate-100 border-slate-200';
    default:
      return 'text-slate-600 bg-slate-100 border-slate-200';
  }
};

const ProgressCell: React.FC<{ row: JobGridRow }> = ({ row }) => {
  const progress = Math.max(0, Math.min(100, Number(row.progress) || 0));
  const active = isJobActive(row.status);

  return (
    <div className="flex min-w-0 items-center gap-2" title={row.progress_message || undefined}>
      <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full transition-all ${active ? 'bg-cyan-500' : 'bg-slate-400'}`}
          style={{ width: `${progress}%` }}
        />
      </div>
      <bdi dir="ltr" className="w-9 shrink-0 text-end text-xs tabular-nums text-slate-500">{progress}%</bdi>
    </div>
  );
};

export type JobGridActions = {
  onCancel: (job: JobGridRow) => void;
  onRetry: (job: JobGridRow) => void;
  pendingActionJobId?: number | null;
};

export const jobRowActions = (
  row: JobGridRow,
  actions: JobGridActions,
  t: TranslationFn,
): GridRowActionItem[] => {
  const isPendingAction = actions.pendingActionJobId === row.id;
  return [
    {
      id: 'retry',
      label: t('actions.retryJob'),
      icon: <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />,
      intent: 'utility',
      cardLabeled: true,
      disabled: !canRetryJob(row.status) || isPendingAction,
      onClick: () => actions.onRetry(row),
    },
    {
      id: 'cancel',
      label: t('actions.cancelJob'),
      icon: <Ban className="h-3.5 w-3.5" aria-hidden="true" />,
      intent: 'delete',
      disabled: !canCancelJob(row.status) || isPendingAction,
      onClick: () => actions.onCancel(row),
    },
  ];
};

const jobSourceLabel = (t: TranslationFn, source: string): string => (
  t(source === 'Scheduled' ? 'operations.jobs.source.scheduled' : 'operations.jobs.source.manual')
);

export const createJobGridColumns = (
  actions: JobGridActions,
  t: TranslationFn,
): AppTableGridColumnDef<JobGridRow>[] => [
  {
    id: 'title',
    label: t(columnCommonKey('title')),
    card: { role: 'title' },
    minWidth: 96,
    sort: { mode: 'client' },
    filter: { mode: 'client', type: 'text' },
    getSortValue: (row) => row.id,
    getFilterValue: (row) => `${row.id} ${row.title} ${row.functionId}`,
    renderCell: (row) => {
      const idLabel = `#${row.id}`;
      return (
        <div className="flex min-w-0 flex-col items-start">
          <span className="flex min-w-0 max-w-full items-baseline gap-1.5">
            <bdi dir="ltr" className="shrink-0 font-mono text-xs text-slate-500">{idLabel}</bdi>
            {row.title && row.title !== idLabel ? (
              <span className="truncate font-semibold text-slate-800">{row.title}</span>
            ) : null}
          </span>
          {row.functionId && row.functionId !== '-' ? (
            <span dir="ltr" className="max-w-full truncate font-mono text-xs text-slate-500">{row.functionId}</span>
          ) : null}
        </div>
      );
    },
  },
  {
    id: 'status',
    label: t(columnCommonKey('status')),
    card: { role: 'subtitle' },
    sort: { mode: 'client' },
    filter: { mode: 'client', type: 'text' },
    width: JOB_STATUS_COLUMN_WIDTH,
    getSortValue: (row) => row.status,
    getFilterValue: (row) => row.status,
    renderCell: (row) => (
      <span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold capitalize ${statusClassName(row.status)}`}>
        {formatJobStatusLabel(t, row.status)}
      </span>
    ),
  },
  {
    id: 'progress',
    label: t(columnCommonKey('progress')),
    card: { role: 'field', label: t(columnCommonKey('progress')) },
    minWidth: 96,
    sort: { mode: 'client' },
    filter: false,
    getSortValue: (row) => row.progress,
    renderCell: (row) => <ProgressCell row={row} />,
  },
  {
    id: 'sourceLabel',
    label: t(columnCommonKey('source')),
    card: { role: 'field', label: t(columnCommonKey('source')) },
    minWidth: 80,
    sort: { mode: 'client' },
    filter: { mode: 'client', type: 'text' },
    getSortValue: (row) => row.sourceLabel,
    getFilterValue: (row) => jobSourceLabel(t, row.sourceLabel),
    renderCell: (row) => <span className="text-xs text-slate-600">{jobSourceLabel(t, row.sourceLabel)}</span>,
  },
  {
    id: 'started_at',
    label: t(columnCommonKey('started')),
    card: { role: 'field', label: t(columnCommonKey('started')) },
    sort: { mode: 'client' },
    filter: false,
    width: JOB_DATE_COLUMN_WIDTH,
    getSortValue: (row) => row.started_at || '',
    renderCell: (row) => <JobDateCell value={row.started_at} />,
  },
  {
    id: 'finished_at',
    label: t(columnCommonKey('finished')),
    card: { role: 'field', label: t(columnCommonKey('finished')) },
    sort: { mode: 'client' },
    filter: false,
    width: JOB_DATE_COLUMN_WIDTH,
    getSortValue: (row) => row.finished_at || '',
    renderCell: (row) => <JobDateCell value={row.finished_at} />,
  },
  {
    id: 'created_at',
    label: t(columnCommonKey('created')),
    sort: { mode: 'client' },
    filter: false,
    width: JOB_DATE_COLUMN_WIDTH,
    card: { role: 'meta', label: t(columnCommonKey('created')), priority: 10 },
    hideBelow: 'lg',
    getSortValue: (row) => row.created_at,
    renderCell: (row) => <JobDateCell value={row.created_at} />,
  },
  {
    id: 'actions',
    label: '',
    // Pinned to the inline end so the actions stay in view when the narrow runs pane scrolls sideways.
    layout: { hideable: false, resizable: false, reorderable: false, pinned: 'right' },
    width: gridActionsColumnWidthForOverlayLastColumn(2),
    sort: false,
    filter: false,
    card: { role: 'actions' },
    renderCell: (row) => <AppGridRowActions actions={jobRowActions(row, actions, t)} align="end" />,
  },
];
