import { describe, expect, it } from 'vitest';
import { toClientDiagnosticsRows } from '../clientDiagnosticsGridColumns';

describe('toClientDiagnosticsRows', () => {
  it('merges freezes and server errors, newest first', () => {
    const rows = toClientDiagnosticsRows({
      freezes: [{ route: '/studio/users', durationMs: 2400, name: 'longtask', at: '2026-12-20T01:00:00.000Z' }],
      serverErrors: [{ status: 500, path: '/api/x', message: 'boom', at: '2026-12-20T02:00:00.000Z' }],
    });
    expect(rows.map((row) => [row.kind, row.where, row.measure, row.detail])).toEqual([
      ['serverError', '/api/x', '500', 'boom'],
      ['freeze', '/studio/users', '2400 ms', 'longtask'],
    ]);
  });

  it('shows one row per route with the speeds that were measured', () => {
    const [row] = toClientDiagnosticsRows({
      pageSpeed: [{ route: '/studio/users', visits: 3, lcpMs: null, inpMs: 80, cls: 0, at: '2026-12-20T01:00:00.000Z' }],
    });
    expect(row).toMatchObject({ kind: 'pageSpeed', where: '/studio/users', measure: 'INP 80 ms · CLS 0', visits: 3 });
  });

  it('returns no rows for an empty or missing body', () => {
    expect(toClientDiagnosticsRows(null)).toEqual([]);
    expect(toClientDiagnosticsRows({ success: true })).toEqual([]);
  });
});
