import * as React from 'react';
import type { PivotResult, PivotSpec } from '../../shared/api/contracts/data-api';
import type {
  DashboardCanvasPageConfig,
  DashboardUserWidget,
} from '../../shared/api/contracts/dashboard-canvas';
import {
  applyNumericBinning,
  applyPivotTableCalculation,
  applyReferenceLineToRows,
  buildWidgetPivotSpec,
  collectPivotFilters,
  dashboardChartRowsAreEmpty,
  DASHBOARD_SERIES_COLOR,
  dashboardKpiValueClass,
  mergeComboPivotResults,
  parseDashboardWidgetFieldMapping,
  parseDashboardWidgetVizConfig,
  pivotResultToChartRows,
  resolveDashboardSliceColor,
  unwrapPivotApiResult,
  type DashboardCanvasQueryState,
} from '../../shared/lib/dashboardCanvas';
import { ECHARTS_AXIS_STRONG } from '../../shared/ui/echarts/echartsTheme';
import { apiPost } from '../../shared/api/client';
import { AppTableGrid } from '../../shared/ui';
import { resolveChartDataPointClickPayload } from './bindingChartEngine';
import {
  DesignerVizBarChart,
  DesignerVizLineChart,
  DesignerVizPieChart,
} from './DesignerRuntimeCharts';
import { DesignerUniversalStatTrend } from './DesignerRuntimeUniversalWidgets';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { translateDashboardCanvasText, translateDashboardCanvasValue } from './dashboardCanvasText';

type QueuedDashboardPivot = {
  pageId: string;
  domainEntryId: string;
  spec: PivotSpec;
  widgetNodeId: string;
  resolve: (value: PivotResult | null) => void;
  reject: (error: unknown) => void;
};

const dashboardPivotQueue: QueuedDashboardPivot[] = [];
let dashboardPivotFlushScheduled = false;

const flushDashboardPivotQueue = async (): Promise<void> => {
  dashboardPivotFlushScheduled = false;
  const batch = dashboardPivotQueue.splice(0, dashboardPivotQueue.length);
  const byPage = new Map<string, QueuedDashboardPivot[]>();
  for (const item of batch) {
    const list = byPage.get(item.pageId) ?? [];
    list.push(item);
    byPage.set(item.pageId, list);
  }
  await Promise.all([...byPage.entries()].map(async ([pageId, items]) => {
    try {
      const { data } = await apiPost<{ results?: unknown[] }>(
        `/api/dashboard-canvas/pages/${encodeURIComponent(pageId)}/pivots`,
        {
          pageId,
          widgets: items.map((item) => ({
            domainEntryId: item.domainEntryId,
            spec: item.spec,
            widgetNodeId: item.widgetNodeId,
          })),
        },
      );
      const results = Array.isArray(data?.results) ? data.results : [];
      items.forEach((item, index) => {
        const entry = results[index] as { ok?: boolean; result?: unknown; error?: string } | undefined;
        if (entry && entry.ok === false) {
          item.reject(new Error(entry.error || 'Pivot failed.'));
          return;
        }
        item.resolve(unwrapPivotApiResult(entry && 'result' in entry ? entry.result : entry));
      });
    } catch (error) {
      items.forEach((item) => item.reject(error));
    }
  }));
};

/** Widgets mounted together share one POST per dashboard. */
export const requestDashboardCanvasPivot = (
  pageId: string,
  domainEntryId: string,
  spec: PivotSpec,
  widgetNodeId: string,
): Promise<PivotResult | null> => new Promise((resolve, reject) => {
  dashboardPivotQueue.push({ pageId, domainEntryId, spec, widgetNodeId, resolve, reject });
  if (dashboardPivotFlushScheduled) return;
  dashboardPivotFlushScheduled = true;
  queueMicrotask(() => {
    void flushDashboardPivotQueue();
  });
});

type DesignerRuntimeDashboardUserWidgetProps = {
  pageId: string;
  widget: DashboardUserWidget;
  config: DashboardCanvasPageConfig;
  query: DashboardCanvasQueryState;
  refreshNonce?: number;
  /** Height of the widget body, so a chart fills its card. */
  chartHeight?: number;
  onResult: (widgetId: string, result: PivotResult | null) => void;
  /** `member` is the stored value ('' when it cannot be filtered), `label` the shown one. */
  onDataPoint: (widget: DashboardUserWidget, member: string, label: string) => void;
};

export const DesignerRuntimeDashboardUserWidget: React.FC<DesignerRuntimeDashboardUserWidgetProps> = ({
  pageId,
  widget,
  config,
  query,
  refreshNonce = 0,
  chartHeight = 280,
  onResult,
  onDataPoint,
}) => {
  const t = useOptionalCultureT();
  const mapping = React.useMemo(() => parseDashboardWidgetFieldMapping(widget.fieldMapping), [widget.fieldMapping]);
  const viz = React.useMemo(() => parseDashboardWidgetVizConfig(widget.vizConfig), [widget.vizConfig]);
  const [result, setResult] = React.useState<PivotResult | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState(false);
  const onResultRef = React.useRef(onResult);
  onResultRef.current = onResult;

  React.useEffect(() => {
    if (widget.kind === 'text') {
      onResultRef.current(widget.id, null);
      return;
    }
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError(false);
      try {
        let next: PivotResult | null = null;
        if (widget.kind === 'combo' && widget.comboRef) {
          const filtersA = collectPivotFilters(
            config,
            { id: widget.id, domainEntryId: widget.comboRef.domainEntryIdA },
            query.filters,
            query.crossFilter,
          );
          const filtersB = collectPivotFilters(
            config,
            { id: widget.id, domainEntryId: widget.comboRef.domainEntryIdB },
            query.filters,
            query.crossFilter,
          );
          const metricA = mapping.metric
            ?? config.domain.find((entry) => entry.id === widget.comboRef?.domainEntryIdA)?.exposedFields[0];
          const metricB = mapping.metricB
            ?? config.domain.find((entry) => entry.id === widget.comboRef?.domainEntryIdB)?.exposedFields[0];
          if (!metricA || !metricB) {
            throw new Error('Combo widget is missing metrics.');
          }
          const [left, right] = await Promise.all([
            requestDashboardCanvasPivot(pageId, widget.comboRef.domainEntryIdA, {
              rows: [{ field: widget.comboRef.fieldA }],
              columns: [],
              measures: [{ field: metricA, aggregation: mapping.aggregation ?? 'sum' }],
              filters: filtersA,
            }, widget.id),
            requestDashboardCanvasPivot(pageId, widget.comboRef.domainEntryIdB, {
              rows: [{ field: widget.comboRef.fieldB }],
              columns: [],
              measures: [{ field: metricB, aggregation: mapping.aggregationB ?? 'sum' }],
              filters: filtersB,
            }, widget.id),
          ]);
          if (left && right) {
            next = mergeComboPivotResults(left, right, widget.comboRef.fieldA, widget.comboRef.fieldB);
          }
        } else {
          const built = buildWidgetPivotSpec(widget, config, query);
          if (built) {
            next = await requestDashboardCanvasPivot(pageId, built.domainEntryId, built.spec, widget.id);
            if (!next) {
              throw new Error('Pivot returned no result.');
            }
          }
        }
        if (cancelled) return;
        if (next && viz.binning) {
          next = applyNumericBinning(next, viz.binning);
        }
        if (next && viz.tableCalculation) {
          next = applyPivotTableCalculation(next, viz.tableCalculation);
        }
        setResult(next);
        onResultRef.current(widget.id, next);
      } catch {
        if (!cancelled) {
          setError(true);
          onResultRef.current(widget.id, null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [pageId, widget, config, query, mapping, viz, refreshNonce]);

  const handlePointClick = (event: Event) => {
    const payload = resolveChartDataPointClickPayload(event);
    if (payload?.category) {
      const shown = String(payload.category);
      const row = (result ? pivotResultToChartRows(result) : [])
        .find((entry) => translateDashboardCanvasValue(t, String(entry.label ?? '')) === shown);
      onDataPoint(widget, String(row?.member ?? ''), String(row?.label ?? shown));
    }
  };

  if (widget.kind === 'text') {
    return (
      <p className="whitespace-pre-wrap text-sm text-slate-700">{viz.text || t('dashboardCanvas.widget.notes')}</p>
    );
  }

  const emptyNote = (message: string) => (
    <p className="flex h-full min-h-[4.5rem] items-center justify-center px-3 text-center text-sm text-slate-600">
      {message}
    </p>
  );

  if (loading) {
    return emptyNote(t('dashboardCanvas.widget.loading'));
  }
  if (error) {
    return (
      <p className="flex h-full min-h-[4.5rem] items-center justify-center px-3 text-center text-sm text-rose-600">
        {t('dashboardCanvas.widget.failed')}
      </p>
    );
  }
  if (!result) {
    if (mapping.metric || mapping.title) {
      return emptyNote(translateDashboardCanvasText(t, viz.emptyText) || t('dashboardCanvas.widget.empty'));
    }
    return emptyNote(t('dashboardCanvas.widget.noMetric'));
  }

  const chartRows = pivotResultToChartRows(result);
  if (widget.kind !== 'kpi' && dashboardChartRowsAreEmpty(chartRows)) {
    return emptyNote(translateDashboardCanvasText(t, viz.emptyText) || t('dashboardCanvas.widget.empty'));
  }
  // Members are shown translated; a click still reports the stored member. Only status colors carry meaning in a bar chart.
  const shownRows = chartRows.map((row): Record<string, unknown> => {
    const member = String(row.label ?? '');
    const shown = translateDashboardCanvasValue(t, member);
    const color = mapping.chartKind === 'pie' ? row.color : (resolveDashboardSliceColor(member) ?? DASHBOARD_SERIES_COLOR);
    return { ...row, label: shown, storedLabel: member, ...(row.color ? { color } : {}) };
  });
  const lined = applyReferenceLineToRows(shownRows, viz.referenceLine);
  const firstValue = result.cells[0]?.values[0];
  const seriesKeyList = lined.seriesKeys.split(',').map((key) => key.trim()).filter(Boolean);
  const singleSeries = widget.kind !== 'combo' && seriesKeyList.length <= 1;
  const seriesColors = Object.fromEntries(
    seriesKeyList
      .map((key) => {
        const color = resolveDashboardSliceColor(key);
        return color ? [key, color] as const : null;
      })
      .filter((entry): entry is readonly [string, string] => entry != null),
  );

  if (widget.kind === 'kpi') {
    const empty = result.cells.length === 0;
    const display = empty
      ? (mapping.aggregation === 'count' || mapping.aggregation === 'countDistinct' ? '0' : (translateDashboardCanvasText(t, viz.emptyText) || '—'))
      : (firstValue == null ? '—' : String(firstValue));
    return (
      <DesignerUniversalStatTrend
        className="border-0 bg-transparent p-0"
        value={display}
        valueClassName={dashboardKpiValueClass(mapping.title ?? '', display)}
      />
    );
  }

  if (widget.kind === 'table') {
    const columns = [
      {
        id: 'label',
        label: t('dashboardCanvas.drill.member'),
        renderCell: (row: Record<string, unknown>) => String(row.label ?? ''),
        isRowHeader: true,
      },
      {
        id: 'value',
        label: t('dashboardCanvas.drill.value'),
        renderCell: (row: Record<string, unknown>) => (row.value == null ? '—' : String(row.value)),
      },
    ];
    return (
      <AppTableGrid
        chrome="hero"
        fillHeight={false}
        scrollOwner="panel"
        columns={columns}
        rows={shownRows}
        getRowKey={(row) => String(row.label ?? '')}
        ariaLabel={translateDashboardCanvasText(t, mapping.title) || t('dashboardCanvas.kind.table')}
        onRowClick={(row) => onDataPoint(widget, String(row.member ?? ''), String(row.storedLabel ?? ''))}
      />
    );
  }

  // Many or long names do not fit under vertical bars: lay the bars down so every name has its own row.
  const barsLieDown = mapping.chartKind === 'bar'
    && (shownRows.length > 8 || shownRows.some((row) => String(row.label ?? '').length > 24));
  // Long names in one list usually share their start, so the middle is what gets cut.
  const shortName = (name: string) => (name.length > 22 ? `${name.slice(0, 10)}…${name.slice(-11)}` : name);
  const nameAxisLabel = { color: ECHARTS_AXIS_STRONG, fontSize: 12, hideOverlap: true, overflow: 'truncate' as const };
  const valueAxis = { minInterval: 1, axisLabel: { color: ECHARTS_AXIS_STRONG, fontSize: 12 } };

  const chartProps = {
    data: lined.rows,
    seriesKeys: widget.kind === 'combo'
      ? result.measures.map((measure) => `${measure.field}_${measure.aggregation}`).join(',')
      : lined.seriesKeys,
    xAxisKey: 'label',
    height: chartHeight,
    chartListBound: true,
    chartListLoading: loading,
    chartListError: error,
    showLegend: mapping.chartKind === 'pie' || !singleSeries,
    showLabels: mapping.chartKind === 'pie',
    seriesLabels: singleSeries ? { value: translateDashboardCanvasText(t, mapping.title) || t('dashboardCanvas.drill.value') }
      : Object.fromEntries(seriesKeyList.map((key) => [key, translateDashboardCanvasValue(t, key)])),
    seriesColors: Object.keys(seriesColors).length > 0 ? seriesColors : undefined,
    showMarkLine: lined.showMarkLine,
    showMarkPoint: lined.showMarkPoint,
    onDataPointClick: handlePointClick,
    ariaDecal: false,
    option: mapping.chartKind === 'pie'
      ? { aria: { enabled: true, decal: { show: false } } }
      : {
        aria: { enabled: true, decal: { show: false } },
        ...(barsLieDown
          ? { grid: { left: 168 }, xAxis: valueAxis, yAxis: { inverse: true, axisLabel: { ...nameAxisLabel, width: 156, formatter: shortName } } }
          : { yAxis: valueAxis, xAxis: { axisLabel: { ...nameAxisLabel, width: 96 } } }),
      },
    seriesOption: mapping.chartKind === 'bar' ? { barMaxWidth: 72 } : undefined,
  };

  if (mapping.chartKind === 'line') {
    return <DesignerVizLineChart {...chartProps} />;
  }
  if (mapping.chartKind === 'pie') {
    return <DesignerVizPieChart {...chartProps} />;
  }
  return <DesignerVizBarChart {...chartProps} orientation={barsLieDown ? 'horizontal' : 'vertical'} />;
};
