import { describe, expect, it } from 'vitest';
import {
  findTableRows,
  parseIncludeRowsForModel,
  pivotResultToRows,
  splitRowsForChat,
} from '../dataResultForChat';

/** #31 decision 17 — results go to the UI; the model gets a summary unless it needs the rows. */

describe('dataResultForChat', () => {
  it('finds rows in an array or under a usual list key, and nothing in a single record', () => {
    expect(findTableRows([{ a: 1 }])).toEqual([{ a: 1 }]);
    expect(findTableRows({ items: [{ a: 1 }], totalCount: 1 })).toEqual([{ a: 1 }]);
    expect(findTableRows({ data: [] })).toEqual([]);
    expect(findTableRows({ id: 3, name: 'x' })).toBeNull();
    expect(findTableRows([1, 2])).toBeNull();
    expect(findTableRows('[{"a":1}]')).toBeNull();
  });

  it('flattens a pivot result to one row per cell', () => {
    const rows = pivotResultToRows({
      rowAxis: { fields: ['city'], members: [{ key: 'r1', labels: ['Tehran'] }] },
      colAxis: { fields: ['year'], members: [{ key: 'c1', labels: [2026] }] },
      measures: [{ field: 'amount', aggregation: 'sum' }],
      cells: [{ rowKey: 'r1', colKey: 'c1', values: [120] }],
    });
    expect(rows).toEqual([{ city: 'Tehran', year: 2026, 'sum(amount)': 120 }]);
    expect(pivotResultToRows({ rows: [] })).toBeNull();
  });

  it('gives the model a summary by default and the rows only when asked; the UI always gets every row', () => {
    const rows = [{ id: 1, total: 10, name: 'a' }, { id: 2, total: 30, name: 'b' }, { id: 3, total: null, name: 'c' }, { id: 4, total: 5, name: 'd' }];
    const summary = splitRowsForChat(rows, { truncated: true, includeRowsForModel: false });
    expect(summary.uiAttachment).toEqual({ kind: 'table', columns: ['id', 'total', 'name'], rows, rowCount: 4, truncated: true });
    expect(summary.forModel).toEqual({
      rowsSummary: {
        rowCount: 4,
        truncated: true,
        columns: ['id', 'total', 'name'],
        previewRows: rows.slice(0, 3),
        numericColumns: { id: { min: 1, max: 4, sum: 10 }, total: { min: 5, max: 30, sum: 45 } },
        rowsShownToUser: true,
        note: expect.stringContaining('includeRowsForModel=true'),
      },
    });
    expect(splitRowsForChat(rows, { truncated: false, includeRowsForModel: true }).forModel).toEqual({ rows });
    expect(parseIncludeRowsForModel('true')).toBe(true);
    expect(parseIncludeRowsForModel(undefined)).toBe(false);
  });
});
