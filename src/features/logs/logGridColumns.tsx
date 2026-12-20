import React from 'react';
import { Check, Eye, Timer, X } from 'lucide-react';
import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import { columnCommonKey } from '../../core/culture/translations/cultureKeyHelpers';
import type { AppTableGridColumnDef } from '../../shared/lib/appTableGridQuery';
import { gridActionsColumnWidthForOverlayLastColumn } from '../../shared/lib/gridRowActions';
import { formatRecordEventOccurredAt } from '../../shared/lib/formatRecordEventValue';
import { AppGridRowActions, type GridRowActionItem } from '../../shared/ui/AppGridRowActions';
import {
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_SUBTLE_CLASS,
} from '../../shared/ui/neutralTones';
import type { LogLevel, LogSummaryItem } from './types';
import { parseLogParts } from './utils/parseLogParts';

export type LogGridColumnHandlers = {
  onOpenDetail: (id: number) => void;
};

/** Only levels that need attention get a coloured badge; INFO and DEBUG stay quiet text. */
const LEVEL_BADGE_CLASS: Partial<Record<LogLevel, string>> = {
  WARN: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200',
  ERROR: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200',
};

const EmptyValue: React.FC = () => <span className={TEXT_SUBTLE_CLASS}>—</span>;

/** Latin data (ids, paths, names) as an isolated LTR run that truncates at its end in every culture. */
const LtrText: React.FC<{ value: string; className?: string }> = ({ value, className = '' }) => (
  <span dir="ltr" title={value} className={`inline-block max-w-full truncate align-bottom ${className}`}>
    {value}
  </span>
);

const isEmptyPart = (value: string | null | undefined): boolean => !value || value === '-';

export const logRowActions = (
  item: LogSummaryItem,
  handlers: LogGridColumnHandlers,
  t: TranslationFn,
): GridRowActionItem[] => [
  {
    id: 'view-details',
    label: t('actions.viewDetails'),
    icon: <Eye className="h-3.5 w-3.5" aria-hidden="true" />,
    intent: 'view',
    cardLabeled: true,
    onClick: () => handlers.onOpenDetail(item.id),
  },
];

export function createLogGridColumns(
  handlers: LogGridColumnHandlers,
  t: TranslationFn,
): AppTableGridColumnDef<LogSummaryItem>[] {
  return [
    {
      id: 'level',
      label: t('logs.list.level'),
      width: 72,
      headerClassName: 'text-start',
      cellClassName: 'py-1.5 text-start',
      // Card: third unlabelled line under function and time, so a WARN/ERROR badge leads the card.
      card: { role: 'field', priority: -10 },
      renderCell: (item) => {
        const badge = LEVEL_BADGE_CLASS[item.level];
        return badge ? (
          <span className={`inline-flex rounded px-1.5 py-0.5 text-xs font-semibold ${badge}`}>{item.level}</span>
        ) : (
          <span className={`text-xs ${TEXT_MUTED_CLASS}`}>{item.level}</span>
        );
      },
      getSortValue: (item) => item.level,
      sort: { mode: 'server' },
      filter: false,
    },
    {
      id: 'timestamp',
      label: t(columnCommonKey('time')),
      width: 120,
      headerClassName: 'text-start',
      cellClassName: `py-1.5 font-mono text-xs tabular-nums ${TEXT_MUTED_CLASS} whitespace-nowrap text-start`,
      card: { role: 'subtitle' },
      renderCell: (item) => (
        <span dir="ltr" className="inline-block">{formatRecordEventOccurredAt(item.timestamp)}</span>
      ),
      getSortValue: (item) => item.timestamp,
      sort: { mode: 'server' },
      filter: false,
    },
    {
      id: 'actor',
      label: t(columnCommonKey('actor')),
      width: 150,
      headerClassName: 'text-start',
      cellClassName: `py-1.5 text-xs ${TEXT_DEFAULT_CLASS} whitespace-nowrap text-start`,
      card: { role: 'field', label: t(columnCommonKey('actor')) },
      renderCell: (item) => {
        const actor = typeof item.actor === 'string' ? item.actor : '';
        return isEmptyPart(actor) ? <EmptyValue /> : <LtrText value={actor} />;
      },
      getSortValue: (item) => (item.actor ?? '').toLowerCase(),
      sort: { mode: 'server' },
      filter: false,
    },
    {
      id: 'folder',
      label: t(columnCommonKey('folder')),
      width: 120,
      headerClassName: 'text-start',
      cellClassName: `py-1.5 text-xs ${TEXT_DEFAULT_CLASS} whitespace-nowrap text-start`,
      card: { role: 'field', label: t(columnCommonKey('folder')) },
      renderCell: (item) => {
        const { folder } = parseLogParts(item.context, item.message);
        return isEmptyPart(folder) ? <EmptyValue /> : <LtrText value={folder} />;
      },
      getSortValue: (item) => parseLogParts(item.context, item.message).folder.toLowerCase(),
      sort: { mode: 'server' },
      filter: false,
    },
    {
      id: 'functionName',
      label: t(columnCommonKey('function')),
      minWidth: 150,
      headerClassName: 'text-start',
      cellClassName: `py-1.5 pe-3 text-xs font-semibold ${TEXT_DEFAULT_CLASS} whitespace-nowrap text-start`,
      card: { role: 'title' },
      renderCell: (item) => {
        const { functionName } = parseLogParts(item.context, item.message);
        return isEmptyPart(functionName) ? <EmptyValue /> : <LtrText value={functionName} />;
      },
      getSortValue: (item) => parseLogParts(item.context, item.message).functionName.toLowerCase(),
      sort: { mode: 'server' },
      filter: false,
    },
    {
      id: 'key',
      label: t(columnCommonKey('key')),
      width: 96,
      headerClassName: 'text-start',
      cellClassName: `py-1.5 font-mono text-xs ${TEXT_SECONDARY_CLASS} whitespace-nowrap text-start`,
      card: {
        role: 'field',
        label: t(columnCommonKey('key')),
        phoneRole: 'hidden',
        tabletRole: 'hidden',
      },
      renderCell: (item) => {
        const { key } = parseLogParts(item.context, item.message);
        return isEmptyPart(key) ? <EmptyValue /> : <LtrText value={key} />;
      },
      getSortValue: (item) => parseLogParts(item.context, item.message).key.toLowerCase(),
      sort: { mode: 'server' },
      filter: false,
    },
    {
      id: 'durationMs',
      label: (
        <span className={`inline-flex items-center ${TEXT_MUTED_CLASS}`} title={t(columnCommonKey('durationMs'))}>
          <Timer className="h-3.5 w-3.5" aria-label={t(columnCommonKey('durationMs'))} />
        </span>
      ),
      width: 72,
      headerClassName: 'text-start',
      cellClassName: `py-1.5 font-mono text-xs tabular-nums ${TEXT_MUTED_CLASS} whitespace-nowrap text-start`,
      card: { role: 'meta', label: t(columnCommonKey('duration')), priority: 10 },
      hideBelow: 'lg',
      renderCell: (item) => (
        typeof item.durationMs === 'number'
          ? <span dir="ltr" className="inline-block">{`${item.durationMs} ms`}</span>
          : <EmptyValue />
      ),
      getSortValue: (item) => item.durationMs ?? -1,
      sort: { mode: 'server' },
      filter: false,
    },
    {
      id: 'callSuccess',
      label: t(columnCommonKey('success')),
      width: 80,
      headerClassName: 'text-start',
      cellClassName: 'py-1.5 text-xs text-start',
      card: { role: 'field', label: t(columnCommonKey('success')) },
      renderCell: (item) => (
        item.callSuccess === null
          ? <EmptyValue />
          : item.callSuccess
            ? <span className="inline-flex items-center text-emerald-700" title={t('grid.boolean.yes')}><Check className="h-3.5 w-3.5" aria-label={t('grid.boolean.yes')} /></span>
            : <span className="inline-flex items-center text-rose-700" title={t('grid.boolean.no')}><X className="h-3.5 w-3.5" aria-label={t('grid.boolean.no')} /></span>
      ),
      getSortValue: (item) => item.callSuccess,
      sort: { mode: 'server' },
      filter: false,
    },
    {
      id: 'context',
      label: t(columnCommonKey('context')),
      width: 112,
      headerClassName: 'text-start',
      cellClassName: `py-1.5 text-xs ${TEXT_SECONDARY_CLASS} whitespace-nowrap text-start`,
      card: { role: 'hidden' },
      renderCell: (item) => (item.context ? <LtrText value={item.context} /> : <EmptyValue />),
      getSortValue: (item) => (item.context ?? '').toLowerCase(),
      sort: { mode: 'server' },
      filter: false,
    },
    {
      id: 'detail',
      label: '',
      layout: { hideable: false, resizable: false },
      width: gridActionsColumnWidthForOverlayLastColumn(1),
      card: { role: 'actions' },
      renderCell: (item) => <AppGridRowActions actions={logRowActions(item, handlers, t)} align="end" />,
      sort: false,
      filter: false,
    },
  ];
}
