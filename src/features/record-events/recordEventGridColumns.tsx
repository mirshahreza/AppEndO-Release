import React from 'react';
import { Clock, Eye, ScrollText } from 'lucide-react';
import type { RecordEventPublicRow } from '../../shared/api/contracts/record-events';
import type { AppTableGridColumnDef } from '../../shared/lib/appTableGridQuery';
import { gridActionsColumnWidthForOverlayLastColumn, resolveGridActionSlotCount } from '../../shared/lib/gridRowActions';
import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import { TEXT_MUTED_CLASS, TEXT_SECONDARY_CLASS, TEXT_SUBTLE_CLASS } from '../../shared/ui/neutralTones';
import { AppGridRowActions, type GridRowActionItem } from '../../shared/ui';
import {
  formatRecordEventOccurredAt,
  recordEventActorStackedLabel,
  recordEventReasonStackedLabel,
} from '../../shared/lib/formatRecordEventValue';
import { RecordEventStackedLabelCell } from '../../shared/ui/recordEventHistoryGridColumns';
import { formatRecordEventValue } from './formatRecordEventValue';

export type RecordEventGridHandlers = {
  onOpenDetail: (item: RecordEventPublicRow) => void;
  onViewHttpLog: (requestId: string) => void;
  entityTitles?: Record<string, string>;
  t: TranslationFn;
};

/** Same marker as the Actor / Reason stacked cells, so one log uses one empty glyph. */
const EmptyValue: React.FC = () => (
  <span className={TEXT_SUBTLE_CLASS}>—</span>
);

/** Latin data (model names, ids, field keys, values) stays left-to-right and truncates at its end in every culture. */
const LtrText: React.FC<{ text: string; className?: string; title?: string }> = ({ text, className, title }) => (
  <span dir="ltr" title={title ?? text} className={`inline-block max-w-full truncate align-bottom ${className ?? ''}`}>
    {text}
  </span>
);

function isEmptyRecordEventValue(text: string): boolean {
  return text.trim() === '' || text.trim() === '—' || text.trim() === '-';
}

function recordEventChangeText(item: RecordEventPublicRow): string | null {
  const from = formatRecordEventValue(item.fromValue);
  const to = formatRecordEventValue(item.toValue);
  const fromEmpty = isEmptyRecordEventValue(from);
  const toEmpty = isEmptyRecordEventValue(to);
  if (fromEmpty && toEmpty) return null;
  if (fromEmpty) return `— → ${to}`;
  return `${from} → ${toEmpty ? '—' : to}`;
}

const chipClass = 'inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700';

const outcomeClass: Record<string, string> = {
  denied: 'bg-rose-50 text-rose-700',
  failed: 'bg-amber-50 text-amber-800',
};

const KNOWN_OUTCOMES = new Set(['success', 'denied', 'failed']);

/** Success is the normal case and stays quiet; only denied / failed carry a badge (next to the kind). */
function recordEventOutcomeLabel(outcome: string, t: TranslationFn): string {
  return KNOWN_OUTCOMES.has(outcome) ? t(`recordEvents.outcome.${outcome}`) : outcome;
}

export const recordEventRowActions = (
  item: RecordEventPublicRow,
  handlers: RecordEventGridHandlers,
): GridRowActionItem[] => {
  const actions: GridRowActionItem[] = [
    {
      id: 'view',
      label: handlers.t('recordEvents.list.viewDetails'),
      icon: <Eye className="h-3.5 w-3.5" aria-hidden="true" />,
      intent: 'view',
      onClick: () => handlers.onOpenDetail(item),
    },
  ];
  // Always keep the HTTP-log slot so the view icon stays in the same column on every row.
  actions.push({
    id: 'http-log',
    label: handlers.t('recordEvents.list.viewHttpLog'),
    icon: <ScrollText className="h-3.5 w-3.5" aria-hidden="true" />,
    intent: 'utility',
    disabled: !item.requestId,
    title: item.requestId ? undefined : handlers.t('recordEvents.list.noHttpLog'),
    onClick: () => {
      if (item.requestId) handlers.onViewHttpLog(item.requestId);
    },
  });
  return actions;
};

export function createRecordEventGridColumns(
  handlers: RecordEventGridHandlers,
): AppTableGridColumnDef<RecordEventPublicRow>[] {
  const { t } = handlers;
  return [
    {
      id: 'occurredAt',
      label: t('columns.common.time'),
      width: 112,
      headerClassName: 'text-start',
      cellClassName: `py-1.5 font-mono text-[11px] ${TEXT_MUTED_CLASS} whitespace-nowrap text-start`,
      card: { role: 'title' },
      renderCell: (item) => (
        <span dir="ltr" className="inline-flex items-center gap-1">
          {formatRecordEventOccurredAt(item.occurredAt)}
          {typeof item.clockSkewMinutes === 'number' && item.clockSkewMinutes > 5 ? (
            <Clock className="h-3 w-3 text-amber-700" aria-label={t('recordEvents.list.clockSkew')} />
          ) : null}
        </span>
      ),
      getSortValue: (item) => item.occurredAt,
      sort: { mode: 'server' },
      filter: false,
    },
    {
      id: 'eventKind',
      label: t('recordEvents.list.kind'),
      width: 120,
      headerClassName: 'text-start',
      cellClassName: 'py-1.5 text-start',
      card: { role: 'subtitle' },
      renderCell: (item) => {
        const tone = outcomeClass[item.outcome];
        return (
          <span className="inline-flex max-w-full items-center gap-1">
            <span dir="ltr" className={chipClass}>
              {item.projection === 'auth' ? t('recordEvents.list.signIn') : item.eventKind}
            </span>
            {tone ? (
              <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${tone}`}>
                {recordEventOutcomeLabel(item.outcome, t)}
              </span>
            ) : null}
          </span>
        );
      },
      getSortValue: (item) => item.eventKind,
      sort: { mode: 'server' },
      filter: false,
    },
    {
      id: 'subjectKind',
      label: t('columns.common.model'),
      width: 136,
      headerClassName: 'text-start',
      cellClassName: 'py-1.5 text-start',
      card: { role: 'field', label: t('columns.common.model') },
      renderCell: (item) => {
        const label = handlers.entityTitles?.[item.subjectKind] ?? item.subjectKind;
        return <LtrText text={label} title={item.subjectKind} className="font-mono text-xs" />;
      },
      getSortValue: (item) => item.subjectKind,
      sort: { mode: 'server' },
      filter: false,
    },
    {
      id: 'subjectId',
      label: t('recordEvents.list.record'),
      width: 88,
      headerClassName: 'text-start',
      cellClassName: 'py-1.5 text-start',
      card: { role: 'field', label: t('recordEvents.list.record') },
      renderCell: (item) => <LtrText text={item.subjectId} className="font-mono text-xs" />,
      getSortValue: (item) => item.subjectId,
      sort: { mode: 'server' },
      filter: false,
    },
    {
      id: 'field',
      label: t('recordEvents.list.field'),
      width: 92,
      headerClassName: 'text-start',
      cellClassName: 'py-1.5 text-start',
      card: { role: 'field', label: t('recordEvents.list.field') },
      renderCell: (item) => (
        item.field ? <LtrText text={item.field} className={`font-mono text-xs ${TEXT_MUTED_CLASS}`} /> : <EmptyValue />
      ),
      getSortValue: (item) => item.field ?? '',
      sort: { mode: 'server' },
      filter: false,
    },
    {
      id: 'change',
      label: t('recordEvents.list.change'),
      minWidth: 200,
      headerClassName: 'text-start',
      cellClassName: 'py-1.5 text-start',
      card: { role: 'field', label: t('recordEvents.list.change') },
      renderCell: (item) => {
        const text = recordEventChangeText(item);
        return text ? <LtrText text={text} className={`text-xs ${TEXT_SECONDARY_CLASS}`} /> : <EmptyValue />;
      },
      getSortValue: (item) => formatRecordEventValue(item.toValue),
      sort: false,
      filter: false,
    },
    {
      id: 'actorUserId',
      label: t('columns.common.actor'),
      width: 112,
      headerClassName: 'text-start',
      cellClassName: 'py-1.5 text-start',
      wrap: true,
      card: { role: 'field', label: t('columns.common.actor') },
      renderCell: (item) => <RecordEventStackedLabelCell view={recordEventActorStackedLabel(item, t)} />,
      getSortValue: (item) => {
        const view = recordEventActorStackedLabel(item, t);
        return [view.title, view.subtitle].filter(Boolean).join(' ');
      },
      sort: { mode: 'server' },
      filter: false,
    },
    {
      id: 'reason',
      label: t('recordEvents.list.reason'),
      width: 80,
      headerClassName: 'text-start',
      cellClassName: 'py-1.5 text-start',
      wrap: true,
      card: { role: 'field', label: t('recordEvents.list.reason') },
      hideBelow: 'lg',
      renderCell: (item) => <RecordEventStackedLabelCell view={recordEventReasonStackedLabel(item)} />,
      getSortValue: (item) => {
        const view = recordEventReasonStackedLabel(item);
        return [view.title, view.subtitle].filter(Boolean).join(' ');
      },
      sort: false,
      filter: false,
    },
    {
      id: 'actions',
      label: '',
      layout: { hideable: false, resizable: false },
      headerClassName: 'text-end',
      cellClassName: 'text-end',
      width: gridActionsColumnWidthForOverlayLastColumn(resolveGridActionSlotCount(2, 2)),
      card: { role: 'actions' },
      renderCell: (item) => (
        <AppGridRowActions actions={recordEventRowActions(item, handlers)} maxVisible={2} align="end" />
      ),
      sort: false,
      filter: false,
    },
  ];
}
