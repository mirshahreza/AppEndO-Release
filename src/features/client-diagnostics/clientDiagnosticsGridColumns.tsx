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
type PageSpeedReport = { route: string; visits: number; lcpMs: number | null; inpMs: number | null; cls: number | null; at: string };
type ServerErrorReport = { status: number; path: string; message: string; at: string };

export type ClientDiagnosticsBody = {
  success?: boolean;
  freezes?: FreezeReport[];
  serverErrors?: ServerErrorReport[];
  pageSpeed?: PageSpeedReport[];
};

/** One row per main-thread freeze in a browser and per 5xx answer of the server, and one per route with its page speed. */
export type ClientDiagnosticsRow = {
  key: string;
  kind: 'freeze' | 'serverError' | 'pageSpeed';
  at: string;
  where: string;
  measure: string;
  detail: string;
  /** Page speed only: the number of visits it is made from. */
  visits?: number;
};

/** Merges the report lists into one list, newest first. */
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
  const pageSpeed = (body?.pageSpeed ?? []).map((row): ClientDiagnosticsRow => ({
    key: `speed-${row.route}`,
    kind: 'pageSpeed',
    at: row.at,
    where: row.route,
    measure: [
      row.lcpMs === null ? '' : `LCP ${row.lcpMs} ms`,
      row.inpMs === null ? '' : `INP ${row.inpMs} ms`,
      row.cls === null ? '' : `CLS ${row.cls}`,
    ].filter(Boolean).join(' · '),
    detail: '',
    visits: row.visits,
  }));
  return [...freezes, ...serverErrors, ...pageSpeed].sort((a, b) => b.at.localeCompare(a.at));
}

const KIND_CLASS: Record<ClientDiagnosticsRow['kind'], string> = {
  freeze: 'border-amber-200 bg-amber-50 text-amber-700',
  serverError: 'border-rose-200 bg-rose-50 text-rose-700',
  pageSpeed: 'border-sky-200 bg-sky-50 text-sky-700',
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
      width: 260,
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
      renderCell: (row) => (row.visits === undefined
        ? <LtrText value={row.detail} />
        : t('clientDiagnostics.detail.visits').replace('{count}', String(row.visits))),
      sort: false,
      filter: false,
    },
  ];
}
