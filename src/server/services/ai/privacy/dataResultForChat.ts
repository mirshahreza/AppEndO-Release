import type { ToolResultTableAttachment } from '../../../../shared/api/contracts/ai/agentTypes';
import { pivotResultSchema } from '../../../../shared/api/contracts/data-api/pivot';

/**
 * #31 decision 17 — results go to the UI; the model gets a summary when it does not need the rows.
 * A data tool hands its rows to the chat as a table attachment (`ToolResult.uiAttachment`) and
 * gives the model a short summary, unless the model asked for the rows (`includeRowsForModel`).
 * Rows the model gets are masked like any other tool result on the way to a cloud model.
 */

export const INCLUDE_ROWS_FOR_MODEL_ARG = 'includeRowsForModel';

/** Shared parameter text: the model asks for rows only when it must read specific values. */
export const INCLUDE_ROWS_FOR_MODEL_PARAMETER = {
  type: 'boolean',
  description: 'Default false: the user sees all returned rows as a table under your answer and you get a summary (row count, columns, the first rows, numeric min/max/sum). Set true only when you must compute with or quote specific values the summary does not give; personal values stay masked.',
} as const;

export const parseIncludeRowsForModel = (value: unknown): boolean => (
  value === true || (typeof value === 'string' && value.trim().toLowerCase() === 'true')
);

const PREVIEW_ROWS = 3;
const MAX_COLUMNS = 100;

const isPlainRecord = (value: unknown): value is Record<string, unknown> => (
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
);

const ROW_LIST_KEYS = ['items', 'rows', 'data', 'records', 'results', 'list'] as const;

/** The rows of a result: an array of objects, or one under a usual list key. Null when it has none. */
export const findTableRows = (value: unknown): Array<Record<string, unknown>> | null => {
  const asRows = (candidate: unknown) => (
    Array.isArray(candidate) && candidate.every(isPlainRecord) ? candidate as Array<Record<string, unknown>> : null
  );
  const direct = asRows(value);
  if (direct) return direct;
  if (!isPlainRecord(value)) return null;
  for (const key of ROW_LIST_KEYS) {
    const nested = asRows(value[key]);
    if (nested) return nested;
  }
  return null;
};

/** A pivot result as flat rows: the row and column labels by field, then one value per measure. */
export const pivotResultToRows = (value: unknown): Array<Record<string, unknown>> | null => {
  const parsed = pivotResultSchema.safeParse(value);
  if (!parsed.success) return null;
  const { rowAxis, colAxis, measures, cells } = parsed.data;
  const rowLabels = new Map(rowAxis.members.map((member) => [member.key, member.labels]));
  const colLabels = new Map(colAxis.members.map((member) => [member.key, member.labels]));
  return cells.map((cell) => {
    const row: Record<string, unknown> = {};
    rowAxis.fields.forEach((field, index) => { row[field] = rowLabels.get(cell.rowKey)?.[index] ?? null; });
    colAxis.fields.forEach((field, index) => { row[field] = colLabels.get(cell.colKey)?.[index] ?? null; });
    measures.forEach((measure, index) => { row[`${measure.aggregation}(${measure.field})`] = cell.values[index] ?? null; });
    return row;
  });
};

export const columnsOfRows = (rows: ReadonlyArray<Record<string, unknown>>): string[] => {
  const columns: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (seen.has(key)) continue;
      seen.add(key);
      columns.push(key);
      if (columns.length >= MAX_COLUMNS) return columns;
    }
  }
  return columns;
};

type NumericSummary = { min: number; max: number; sum: number };

const numericSummaries = (rows: ReadonlyArray<Record<string, unknown>>, columns: readonly string[]): Record<string, NumericSummary> => {
  const summaries: Record<string, NumericSummary> = {};
  for (const column of columns) {
    let summary: NumericSummary | null = null;
    let numeric = true;
    for (const row of rows) {
      const value = row[column];
      if (value === null || value === undefined) continue;
      if (typeof value !== 'number' || !Number.isFinite(value)) { numeric = false; break; }
      summary = summary
        ? { min: Math.min(summary.min, value), max: Math.max(summary.max, value), sum: summary.sum + value }
        : { min: value, max: value, sum: value };
    }
    if (numeric && summary) summaries[column] = summary;
  }
  return summaries;
};

/** What the model gets instead of the rows. */
export type TableSummaryForModel = {
  rowCount: number;
  truncated: boolean;
  columns: string[];
  previewRows: Array<Record<string, unknown>>;
  numericColumns?: Record<string, NumericSummary>;
  rowsShownToUser: true;
  note: string;
};

export const summarizeRowsForModel = (
  rows: ReadonlyArray<Record<string, unknown>>,
  truncated: boolean,
): TableSummaryForModel => {
  const columns = columnsOfRows(rows);
  const numericColumns = numericSummaries(rows, columns);
  return {
    rowCount: rows.length,
    truncated,
    columns,
    previewRows: rows.slice(0, PREVIEW_ROWS),
    ...(Object.keys(numericColumns).length > 0 ? { numericColumns } : {}),
    rowsShownToUser: true,
    note: 'The user already sees every returned row as a table under your answer: do not repeat the rows. Answer from this summary; call again with includeRowsForModel=true only if you must read specific values.',
  };
};

export const tableAttachmentOf = (
  rows: ReadonlyArray<Record<string, unknown>>,
  truncated: boolean,
): ToolResultTableAttachment => ({
  kind: 'table',
  columns: columnsOfRows(rows),
  rows: [...rows],
  rowCount: rows.length,
  truncated,
});

/**
 * Splits rows between the user and the model: the attachment always carries every row; the model
 * gets the rows themselves only with `includeRowsForModel`, otherwise their summary.
 */
export const splitRowsForChat = (
  rows: ReadonlyArray<Record<string, unknown>>,
  options: { truncated: boolean; includeRowsForModel: boolean },
): { forModel: { rows: Array<Record<string, unknown>> } | { rowsSummary: TableSummaryForModel }; uiAttachment: ToolResultTableAttachment } => ({
  forModel: options.includeRowsForModel
    ? { rows: [...rows] }
    : { rowsSummary: summarizeRowsForModel(rows, options.truncated) },
  uiAttachment: tableAttachmentOf(rows, options.truncated),
});
