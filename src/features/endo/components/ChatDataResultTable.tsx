import React, { useMemo } from 'react';
import { Table2 } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import type { ToolResultTableAttachment } from '../../../shared/api/contracts/ai/agentTypes';
import type { AppTableGridColumnDef } from '../../../shared/lib/appTableGridQuery';
import { AppTableGrid } from '../../../shared/ui/AppTableGrid';

/** Most rows drawn in the chat; the tool's own row limit still applies first. */
export const CHAT_DATA_RESULT_MAX_ROWS = 500;

/** A tool step of an assistant turn, as far as the result table needs it. */
export type ChatDataResultToolStep = {
  id: string;
  status: 'running' | 'done' | 'error';
  result?: { ok: boolean; uiAttachment?: ToolResultTableAttachment };
};

type ResultRow = { rowKey: number; values: Record<string, unknown> };

/** The chat panel is narrow: columns keep a readable width and the table scrolls sideways. */
const COLUMN_WIDTH_PX = 140;

const isEmptyCell = (value: unknown): boolean => value === null || value === undefined || value === '';

const cellText = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

const ResultTable: React.FC<{ attachment: ToolResultTableAttachment }> = ({ attachment }) => {
  const t = useCultureT();
  const shownRows = useMemo<ResultRow[]>(
    () => attachment.rows.slice(0, CHAT_DATA_RESULT_MAX_ROWS).map((values, index) => ({ rowKey: index, values })),
    [attachment.rows],
  );
  const columns = useMemo<Array<AppTableGridColumnDef<ResultRow>>>(
    () => attachment.columns
      .filter((column) => shownRows.length === 0 || shownRows.some((row) => !isEmptyCell(row.values[column])))
      .map((column) => ({
        id: column,
        label: column,
        width: COLUMN_WIDTH_PX,
        minWidth: COLUMN_WIDTH_PX,
        textDirection: 'ltr',
        renderCell: (row) => cellText(row.values[column]),
      })),
    [attachment.columns, shownRows],
  );
  const cut = attachment.truncated || attachment.rows.length > shownRows.length;

  return (
    <section className="mt-2 min-w-0 rounded-lg border border-slate-200 bg-white" data-testid="endo-data-result">
      <header className="flex items-center gap-1.5 border-b border-slate-100 px-2 py-1 text-[11px] text-slate-600">
        <Table2 className="h-3.5 w-3.5 text-sky-600" aria-hidden />
        <span className="font-semibold text-slate-700">{t('endo.dataResult.title')}</span>
        <span>· {t('endo.dataResult.rowCount').replace('{count}', String(attachment.rowCount))}</span>
      </header>
      {shownRows.length > 0 ? (
        <div className="max-h-80 overflow-auto">
          <AppTableGrid
            chrome="classic"
            size="xs"
            ariaLabel={t('endo.dataResult.title')}
            scrollOwner="panel"
            presentation="table-scroll"
            stickyHeader={false}
            columns={columns}
            rows={shownRows}
            getRowKey={(row) => row.rowKey}
          />
        </div>
      ) : (
        <p className="px-2 py-1.5 text-[11px] text-slate-500">{t('endo.dataResult.empty')}</p>
      )}
      {cut ? (
        <p className="border-t border-slate-100 px-2 py-1 text-[11px] text-amber-700" role="note">
          {t('endo.dataResult.truncated')}
        </p>
      ) : null}
    </section>
  );
};

/**
 * #31 decision 17 — the rows a data tool returned (query_readonly, run_operation lists,
 * query_dashboard_domain), shown to the user as tables under the answer. The model got only a
 * summary of them unless it asked for the rows.
 */
export const ChatDataResultTables: React.FC<{ toolSteps?: readonly ChatDataResultToolStep[] }> = ({ toolSteps }) => {
  const attachments = (toolSteps ?? []).flatMap((step) => (
    step.status === 'done' && step.result?.ok && step.result.uiAttachment?.kind === 'table'
      ? [{ id: step.id, attachment: step.result.uiAttachment }]
      : []
  ));
  if (attachments.length === 0) return null;
  return (
    <>
      {attachments.map(({ id, attachment }) => <ResultTable key={id} attachment={attachment} />)}
    </>
  );
};
