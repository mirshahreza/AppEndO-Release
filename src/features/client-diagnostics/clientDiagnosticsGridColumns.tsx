import React from 'react';
import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import type { AppTableGridColumnDef } from '../../shared/lib/appTableGridQuery';
import { formatRecordEventOccurredAt } from '../../shared/lib/formatRecordEventValue';
import {
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_SUBTLE_CLASS,
} from '../../shared/ui/neutralTones';

type FreezeReport = { route: string; durationMs: number; name: string; at: string };
type ServerErrorReport = { status: number; path: string; message: string; at: string };

export type ClientDiagnosticsBody = {
  success?: boolean;
  freezes?: FreezeReport[];
  serverErrors?: ServerErrorReport[];
};

/** One row per report: a main-thread freeze in a browser, or a 5xx answer from the server. */
export type ClientDiagnosticsRow = {
  key: string;
  kind: 'freeze' | 'serverError';
  at: string;
  where: string;
  measure: string;
  detail: string;
};

/** Merges both report lists into one list, newest first. */
export function toClientDiagnosticsRows(body: ClientDiagnosticsBody | null): ClientDiagnosticsRow[] {
  const freezes = (body?.freezes ?? []).map((row, index): ClientDiagnosticsRow => ({
    key: `freeze-${row.at}-${index}`,
    kind: 'freeze',
    at: row.at,
    where: row.route,
    measure: `${row.durationMs} ms`,
    detail: row.name,
  }));
  const serverErrors = (body?.serverErrors ?? []).map((row, index): ClientDiagnosticsRow => ({
    key: `server-${row.at}-${index}`,
    kind: 'serverError',
    at: row.at,
    where: row.path,
    measure: String(row.status),
    detail: row.message,
  }));
  return [...freezes, ...serverErrors].sort((a, b) => b.at.localeCompare(a.at));
}

const KIND_CLASS: Record<ClientDiagnosticsRow['kind'], string> = {
  freeze: 'border-amber-200 bg-amber-50 text-amber-700',
  serverError: 'border-rose-200 bg-rose-50 text-rose-700',
};

const EmptyValue: React.FC = () => <span className={TEXT_SUBTLE_CLASS}>—</span>;

const LtrText: React.FC<{ value: string }> = ({ value }) => (
  value
    ? <span dir="ltr" title={value} className="inline-block max-w-full truncate align-bottom">{value}</span>
    : <EmptyValue />
);

export function createClientDiagnosticsGridColumns(t: TranslationFn): AppTableGridColumnDef<ClientDiagnosticsRow>[] {
  return [
    {
      id: 'kind',
      label: t('clientDiagnostics.list.kind'),
      width: 120,
      card: { role: 'field', priority: -10 },
      renderCell: (row) => (
        <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-xs font-semibold ${KIND_CLASS[row.kind]}`}>
          {t(`clientDiagnostics.kind.${row.kind}`)}
        </span>
      ),
      sort: false,
      filter: false,
    },
    {
      id: 'at',
      label: t('clientDiagnostics.list.time'),
      width: 136,
      cellClassName: `font-mono text-xs tabular-nums ${TEXT_MUTED_CLASS}`,
      card: { role: 'subtitle' },
      renderCell: (row) => <span dir="ltr">{formatRecordEventOccurredAt(row.at)}</span>,
      sort: false,
      filter: false,
    },
    {
      id: 'where',
      label: t('clientDiagnostics.list.where'),
      minWidth: 200,
      cellClassName: `font-semibold ${TEXT_DEFAULT_CLASS}`,
      card: { role: 'title' },
      renderCell: (row) => <LtrText value={row.where} />,
      sort: false,
      filter: false,
    },
    {
      id: 'measure',
      label: t('clientDiagnostics.list.measure'),
      width: 140,
      headerClassName: 'text-end pe-4',
      cellClassName: `text-end pe-4 font-mono text-xs tabular-nums ${TEXT_DEFAULT_CLASS}`,
      card: { role: 'field', label: t('clientDiagnostics.list.measure') },
      renderCell: (row) => <span dir="ltr">{row.measure}</span>,
      sort: false,
      filter: false,
    },
    {
      id: 'detail',
      label: t('clientDiagnostics.list.detail'),
      minWidth: 200,
      cellClassName: TEXT_SECONDARY_CLASS,
      card: { role: 'field', label: t('clientDiagnostics.list.detail') },
      renderCell: (row) => <LtrText value={row.detail} />,
      sort: false,
      filter: false,
    },
  ];
}
