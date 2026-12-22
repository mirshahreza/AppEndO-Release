import { describe, expect, it } from 'vitest';
import {
  buildDrillDownPivotSpec,
  buildWidgetPivotSpec,
  encodeDashboardCrossFilter,
  formatDashboardCrossFilterLabel,
  pivotResultToChartRows,
  sanitizeCanvasPersonalization,
} from '../dashboardCanvas';
import { emptyDashboardCanvasPersonalization, type DashboardUserWidget } from '../../api/contracts/dashboard-canvas';

const config = {
  personalizable: true,
  domain: [{ id: 'jobs', kind: 'dataApi', exposedFields: ['status', 'created_at', 'locked'] }],
} as unknown as Parameters<typeof buildWidgetPivotSpec>[1];

const widget = (fieldMapping: unknown): DashboardUserWidget => ({
  id: 'w1', kind: 'chart', domainEntryId: 'jobs', fieldMapping, gridPosition: { x: 0, y: 0, w: 6, h: 4 },
});

const resultOf = (field: string, members: Array<{ key: string; labels: unknown[] }>) => ({
  rowAxis: { fields: [field], members },
  colAxis: { fields: [], members: [{ key: '__all__', labels: [] }] },
  measures: [{ field, aggregation: 'count' as const }],
  cells: members.map((member) => ({ rowKey: member.key, colKey: '__all__', values: [2] })),
});

describe('dashboard chart click filter', () => {
  it('filters by the stored value, not the shown label', () => {
    const [status] = pivotResultToChartRows(resultOf('status', [{ key: 'IN_PROGRESS', labels: ['IN_PROGRESS'] }]));
    expect(status).toMatchObject({ label: 'In Progress', member: 'IN_PROGRESS' });
    const [locked] = pivotResultToChartRows(resultOf('locked', [{ key: '1', labels: [1] }]));
    expect(locked).toMatchObject({ label: 'Locked', member: '1' });
    const [bin] = pivotResultToChartRows(resultOf('status', [{ key: 'bin:0', labels: ['0.0–5.0'] }]));
    expect(bin.member).toBe('');

    const query = { filters: {}, crossFilter: { status: encodeDashboardCrossFilter('IN_PROGRESS') } };
    expect(buildWidgetPivotSpec(widget({ dimension: 'status', metric: 'status', aggregation: 'count' }), config, query)?.spec.filters)
      .toEqual({ status: { eq: 'IN_PROGRESS' } });
    // "Failed jobs" keeps counting failed jobs.
    const failed = widget({ metric: 'status', aggregation: 'count', filters: { status: { eq: 'failed' } } });
    expect(buildWidgetPivotSpec(failed, config, query)?.spec.filters).toEqual({ status: { eq: 'failed' } });
    expect(formatDashboardCrossFilterLabel('status', 'IN_PROGRESS')).toBe('In Progress');
  });

  it('turns a clicked day or month into a range', () => {
    const day = encodeDashboardCrossFilter('2026-12-31T00:00:00.000Z', 'day');
    const base = { rows: [], columns: [], measures: [{ field: 'status', aggregation: 'count' as const }] };
    expect(buildDrillDownPivotSpec(base, 'created_at', day, ['status', 'created_at']).filters)
      .toEqual({ created_at: { gte: '2026-12-31T00:00:00.000Z', lt: '2027-01-01T00:00:00.000Z' } });
    expect(buildDrillDownPivotSpec(base, 'created_at', encodeDashboardCrossFilter('2026-12', 'month'), []).filters)
      .toEqual({ created_at: { gte: '2026-12-01T00:00:00.000Z', lt: '2027-01-01T00:00:00.000Z' } });
    expect(buildDrillDownPivotSpec(base, 'created_at', encodeDashboardCrossFilter('2026-12-31T23', 'hour'), []).filters)
      .toEqual({ created_at: { gte: '2026-12-31T23:00:00.000Z', lt: '2027-01-01T00:00:00.000Z' } });
    expect(formatDashboardCrossFilterLabel('created_at', day)).not.toContain('day:');
  });

  it('includes the whole last day of a date range', () => {
    const chart = widget({ dimension: 'status', metric: 'status', aggregation: 'count' });
    const ranged = {
      ...config,
      filters: [{ id: 'range', label: 'Dates', domainEntryId: 'jobs', field: 'created_at', controlType: 'dateRange' as const }],
    };
    const filtersOf = (range: string) => buildWidgetPivotSpec(chart, ranged, { filters: { range } })?.spec.filters;
    expect(filtersOf('2026-12-15..2026-12-31')).toEqual({ created_at: { gte: '2026-12-15T00:00:00.000Z', lt: '2027-01-01T00:00:00.000Z' } });
    expect(filtersOf('..2026-12-31T10:00')).toEqual({ created_at: { lte: '2026-12-31T10:00' } });
  });

  it('drops the date grain when the user breaks down by another field', () => {
    const chart = widget({ dimension: 'created_at', dimensionGrain: 'day', metric: 'status', aggregation: 'count' });
    expect(buildWidgetPivotSpec(chart, config, { filters: {} })?.spec.rows).toEqual([{ field: 'created_at', grain: 'day' }]);
    expect(buildWidgetPivotSpec(chart, config, { filters: {}, drillBy: { w1: 'status' } })?.spec.rows).toEqual([{ field: 'status' }]);
  });
});

describe('dashboard widget positions', () => {
  it('keeps the dragged position of known widgets', () => {
    const saved = { ...emptyDashboardCanvasPersonalization(), positions: { a: { x: 6, y: 3 }, gone: { x: 0, y: 0 } } };
    expect(sanitizeCanvasPersonalization(config, saved, new Set(['a'])).positions).toEqual({ a: { x: 6, y: 3 } });
  });
});
