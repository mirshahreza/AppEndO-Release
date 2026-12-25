import * as React from 'react';
import { UNSAFE_NavigationContext, useLocation } from 'react-router-dom';
import type { PlatformRuntimeConfig } from '../../shared/api/contracts/platform/types';
import { queryClient } from '../../shared/api/queryClient';
import { platformQueryKeys } from '../../shared/api/queries/platform';
import { useOptionalActiveStudioPageKey } from '../../shared/context/ActiveStudioPageKeyContext';
import { dashboardCanvasOwnsActiveRoute } from './dashboardCanvasQueryLocation';
import {
  DASHBOARD_CANVAS_CONFIG_PROP,
  DASHBOARD_PERSONALIZABLE_PROP,
  DASHBOARD_WIDGET_GRID_PROP,
  parseDashboardCanvasPageConfig,
  type DashboardAccessPermission,
  type DashboardCanvasPageConfig,
  type DashboardCanvasPersonalization,
  type DashboardUserWidget,
  emptyDashboardCanvasPersonalization,
} from '../../shared/api/contracts/dashboard-canvas';
import type { PivotResult } from '../../shared/api/contracts/data-api';
import { PIVOT_AGGREGATIONS } from '../../shared/api/contracts/data-api';
import {
  EMPTY_FUNCTION_ACCESS_CONTROL,
  type FunctionAccessControl,
  type FunctionAccessMode,
} from '../../shared/api/contracts/server-functions/accessControl';
import {
  buildDashboardEmbedHref,
  buildDrillDownPivotSpec,
  encodeDashboardCrossFilter,
  buildWidgetPivotSpec,
  dashboardSnapshotViewerPath,
  isDashboardChromeStrippedView,
  parseDashboardWidgetFieldMapping,
  parseDashboardWidgetVizConfig,
  pivotResultToChartRows,
  readDashboardFilterQuery,
  writeDashboardFilterQuery,
  resolveDashboardFilterDefault,
  scopeDashboardFilters,
  type DashboardCanvasQueryState,
  type DashboardChartKind,
  type PivotTableCalculation,
} from '../../shared/lib/dashboardCanvas';
import type { DesignerNode } from './types';
import type { RuntimeRenderOptions } from './runtimeTypes';
import { UiDashboardCanvas, type UiDashboardCanvasItem } from '../../shared/ui/UiDashboardCanvas';
import {
  AccessControlModal,
  AppButton,
  AppTableGrid,
  ConfirmDialogShell,
  CreateEditModalShell,
  DestructiveConfirmBody,
  FormField,
  FormSection,
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_INNER_ROW_CLASS,
  PAGE_TOOLBAR_MULTI_ROW_CLASS,
  ToolbarActionGroup,
  UiSegmentedControl,
  ToolbarRefreshButton,
  UiInput,
  UiOptionCardGroup,
  UiRadioChoiceList,
  UiSelect,
  UiTextarea,
  showAppFeedbackToast,
} from '../../shared/ui';
import type { ToolbarActionItem, ToolbarActionPriority } from '../../shared/ui/ToolbarActionGroup';
import { ICON_ACTION_BUTTON_BASE_CLASS, ICON_ACTION_CANCEL_CLASS, ICON_ACTION_DELETE_CLASS } from '../../shared/ui/surfaceClasses';
import { useViewportTier } from '../../shared/lib/useViewportTier';
import { isCompactChromeTier } from '../../shared/lib/viewportTokens';
import { cn } from '../../lib/utils';
import { useOptionalCulture, useOptionalCultureT } from '../../core/culture/CultureContext';
import { apiFetch, apiGet, apiPost, apiPut } from '../../shared/api/client';
import { assertMutationAccepted, formatDeleteErrorMessage } from '../../shared/api/mutationErrorMessage';
import { formatLocaleDateTime } from '../../shared/lib/localeDateTime';
import { interpolateOperationsTemplate } from '../../shared/operations/operationsI18n';
import { translateDashboardCanvasField, translateDashboardCanvasText, translateDashboardCanvasValue } from './dashboardCanvasText';
import { QueryErrorPanel } from '../../shared/ui/QueryErrorPanel';
import { Bookmark, Check, Copy, Download, Eye, EyeOff, Globe, GripVertical, KeyRound, LayoutGrid, Link2, ListFilter, Loader2, MessageSquare, Plus, RefreshCw, Send, Share2, Sparkles, Table2, Trash2, UserCheck, X } from 'lucide-react';
import { DesignerRuntimeDashboardUserWidget, requestDashboardCanvasPivot } from './DesignerRuntimeDashboardUserWidget';
import { DesignerRuntimeDashboardFilterBar } from './DesignerRuntimeDashboardFilterBar';
import {
  developerNodeToDashboardWidget,
  downloadDashboardBlob,
  nodeDashboardTabId,
  parseDashboardGrid,
  readNodeVariants,
} from './dashboardCanvasRuntimeHelpers';
import {
  DIVIDE_SUBTLE_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
} from '../../shared/ui/neutralTones';

/** Quiet card tools: the chart stays the loudest thing on its card. */
const WIDGET_TOOL_SIZE_CLASS = 'h-7 w-7 shrink-0 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11';
const WIDGET_ICON_BUTTON_CLASS = cn(ICON_ACTION_BUTTON_BASE_CLASS, ICON_ACTION_CANCEL_CLASS, WIDGET_TOOL_SIZE_CLASS);
const WIDGET_DELETE_BUTTON_CLASS = cn(ICON_ACTION_BUTTON_BASE_CLASS, ICON_ACTION_DELETE_CLASS, WIDGET_TOOL_SIZE_CLASS);

/** The select drops an empty value, so "no choice" needs one of its own to stay in the menu. */
const NO_CHOICE = '__none__';

const readConfig = (options: RuntimeRenderOptions): DashboardCanvasPageConfig => {
  const document = options.designerDocument;
  const root = document?.nodes[document.rootNodeId];
  const parsed = parseDashboardCanvasPageConfig(root?.props?.[DASHBOARD_CANVAS_CONFIG_PROP]);
  return {
    ...parsed,
    personalizable: root?.props?.[DASHBOARD_PERSONALIZABLE_PROP] === true || parsed.personalizable,
  };
};

type DesignerRuntimeDashboardCanvasProps = {
  node: DesignerNode;
  options: RuntimeRenderOptions;
  children: React.ReactNode;
};

/** Icon + text for a dialog header; pass the plain text as `ariaLabel` too. */
const dialogTitle = (icon: React.ReactNode, text: string) => (
  <span className="inline-flex min-w-0 items-center gap-2">
    <span className="inline-flex shrink-0 [&_svg]:h-4 [&_svg]:w-4" aria-hidden>{icon}</span>
    <span className="truncate">{text}</span>
  </span>
);

const DialogErrorLine: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{children}</bdi></p>
);

type DashboardCanvasRouterLocation = {
  pathname: string;
  search: string;
};

const readRuntimeConfig = (): PlatformRuntimeConfig | undefined =>
  queryClient.getQueryData<PlatformRuntimeConfig>(platformQueryKeys.runtimeConfig());

const subscribeRuntimeConfig = (onStoreChange: () => void): (() => void) =>
  queryClient.getQueryCache().subscribe((event) => {
    const key = event.query.queryKey;
    if (key[0] === 'platform' && key[1] === 'runtime-config') {
      onStoreChange();
    }
  });

const DesignerRuntimeDashboardCanvasBody: React.FC<DesignerRuntimeDashboardCanvasProps & {
  location: DashboardCanvasRouterLocation | null;
}> = ({
  node,
  options,
  children,
  location,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const config = React.useMemo(() => readConfig(options), [options.designerDocument]);
  const pageId = options.designerDocument?.id ?? '';
  const childIds = node.children;
  const [personalization, setPersonalization] = React.useState<DashboardCanvasPersonalization>(
    emptyDashboardCanvasPersonalization(),
  );
  const [querySearch, setQuerySearch] = React.useState(
    () => location?.search ?? (typeof window === 'undefined' ? '' : window.location.search),
  );
  const [addOpen, setAddOpen] = React.useState(false);
  const [commentOpen, setCommentOpen] = React.useState<string | null>(null);
  const [comments, setComments] = React.useState<Array<{ id: number; body: string; authorId: number; createdAt?: string }>>([]);
  const [commentBody, setCommentOpenBody] = React.useState('');
  const [commentsState, setCommentsState] = React.useState<'loading' | 'ready' | 'failed'>('ready');
  const [commentError, setCommentError] = React.useState<string | null>(null);
  const [commentSending, setCommentSending] = React.useState(false);
  const [addError, setAddError] = React.useState<string | null>(null);
  const [addSaving, setAddSaving] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const [deleteSaving, setDeleteSaving] = React.useState(false);
  const [accessState, setAccessState] = React.useState<'loading' | 'ready' | 'failed'>('ready');
  const [shareError, setShareError] = React.useState<string | null>(null);
  const [draftKind, setDraftKind] = React.useState<DashboardUserWidget['kind']>('chart');
  const [draftDomain, setDraftDomain] = React.useState(config.domain[0]?.id ?? '');
  const [draftDimension, setDraftDimension] = React.useState('');
  const [draftMetric, setDraftMetric] = React.useState('');
  const [draftAggregation, setDraftAggregation] = React.useState<(typeof PIVOT_AGGREGATIONS)[number]>('sum');
  const [draftChartKind, setDraftChartKind] = React.useState<DashboardChartKind>('bar');
  const [draftComboIndex, setDraftComboIndex] = React.useState(0);
  const [draftMetricB, setDraftMetricB] = React.useState('');
  const [draftPrompt, setDraftPrompt] = React.useState('');
  const [draftText, setDraftText] = React.useState('');
  const [draftBinning, setDraftBinning] = React.useState<'none' | 'fixedCount' | 'fixedWidth' | 'custom'>('none');
  const [draftBinCount, setDraftBinCount] = React.useState('5');
  const [draftBinWidth, setDraftBinWidth] = React.useState('');
  const [draftBreakpoints, setDraftBreakpoints] = React.useState('');
  const [draftCalc, setDraftCalc] = React.useState<PivotTableCalculation | ''>('');
  const [draftGoalKind, setDraftGoalKind] = React.useState<'none' | 'static' | 'average' | 'min' | 'max'>('none');
  const [draftGoalValue, setDraftGoalValue] = React.useState('');
  const [shareOpen, setShareOpen] = React.useState(false);
  const [aclOpen, setAclOpen] = React.useState(false);
  const [accessControl, setAccessControl] = React.useState<FunctionAccessControl>(EMPTY_FUNCTION_ACCESS_CONTROL);
  const [accessPermission, setAccessPermission] = React.useState<DashboardAccessPermission>('view');
  const [embedOrigins, setEmbedOrigins] = React.useState('');
  const [accessSaving, setAccessSaving] = React.useState(false);
  const [snapshotSaving, setSnapshotSaving] = React.useState(false);
  const [snapshotLink, setSnapshotLink] = React.useState('');
  const [draftSaving, setDraftSaving] = React.useState(false);
  const [viewName, setViewName] = React.useState('');
  const [viewOpen, setViewOpen] = React.useState(false);
  const [refreshNonce, setRefreshNonce] = React.useState(0);
  React.useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) setRefreshNonce((value) => value + 1);
    }, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);
  const [pendingDelete, setPendingDelete] = React.useState<string | null>(null);
  const [drill, setDrill] = React.useState<{ title: string; rows: Array<Record<string, unknown>>; loading?: boolean; failed?: boolean } | null>(null);
  const [compactWidgetIds, setCompactWidgetIds] = React.useState<string[]>([]);
  const resultsRef = React.useRef<Record<string, PivotResult>>({});
  const routePathname = location?.pathname
    ?? (typeof window === 'undefined' ? '' : window.location.pathname);
  const chromeStripped = isDashboardChromeStrippedView(routePathname, querySearch);
  const activePageKey = useOptionalActiveStudioPageKey();
  const runtimeConfig = React.useSyncExternalStore(
    subscribeRuntimeConfig,
    readRuntimeConfig,
    () => undefined,
  );
  const ownsRoute = React.useMemo(
    () => dashboardCanvasOwnsActiveRoute({
      pathname: location?.pathname ?? '',
      activePageKey,
      document: options.designerDocument,
      config: runtimeConfig,
    }),
    [activePageKey, location?.pathname, options.designerDocument, runtimeConfig],
  );

  React.useEffect(() => {
    const onPop = () => setQuerySearch(window.location.search);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const filterState = React.useMemo(() => readDashboardFilterQuery(querySearch), [querySearch]);
  const tabs = config.tabs ?? [];
  const activeTab = filterState.tabId && tabs.some((tab) => tab.id === filterState.tabId)
    ? filterState.tabId
    : tabs[0]?.id;

  const commitDashboardQuerySearch = React.useCallback((search: string) => {
    const trimmed = search.trim();
    const normalized = trimmed
      ? (trimmed.startsWith('?') ? trimmed : `?${trimmed}`)
      : '';
    if (ownsRoute && location) {
      const nextUrl = `${location.pathname}${normalized}`;
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (currentUrl !== nextUrl) {
        window.history.replaceState(null, '', nextUrl);
      }
    }
    setQuerySearch(normalized);
  }, [location, ownsRoute]);

  const applyQuery = React.useCallback((next: DashboardCanvasQueryState) => {
    commitDashboardQuerySearch(writeDashboardFilterQuery(next));
  }, [commitDashboardQuerySearch]);

  React.useEffect(() => {
    if (options.mode !== 'runtime' || !(config.filters ?? []).length) {
      return;
    }
    const nextFilters = { ...filterState.filters };
    let changed = false;
    for (const declaration of config.filters ?? []) {
      if (nextFilters[declaration.id]) {
        continue;
      }
      const resolved = resolveDashboardFilterDefault(declaration.defaultValue);
      if (!resolved) {
        continue;
      }
      nextFilters[declaration.id] = resolved;
      changed = true;
    }
    if (changed) {
      applyQuery({ ...filterState, tabId: activeTab, filters: nextFilters });
    }
  }, [applyQuery, config.filters, filterState, activeTab, options.mode]);

  React.useEffect(() => {
    if (!pageId || options.mode !== 'runtime' || !config.personalizable) {
      return;
    }
    void apiGet<{ personalization?: DashboardCanvasPersonalization }>(
      `/api/dashboard-canvas/pages/${encodeURIComponent(pageId)}/personalization`,
    ).then(({ data }) => {
      if (data.personalization) setPersonalization(data.personalization);
    }).catch(() => undefined);
  }, [pageId, config.personalizable, options.mode]);

  const persist = React.useCallback(async (next: DashboardCanvasPersonalization) => {
    setPersonalization(next);
    if (!pageId || options.mode !== 'runtime') return;
    try {
      const { data, response } = await apiPut(`/api/dashboard-canvas/pages/${encodeURIComponent(pageId)}/personalization`, {
        personalization: next,
      });
      assertMutationAccepted(data, response, 'Failed to save the dashboard.');
    } catch {
      showAppFeedbackToast(t('dashboardCanvas.toolbar.saveFailed'), { type: 'error' });
    }
  }, [pageId, options.mode, t]);

  /** For dialogs that must stay open on a failure: saves first, then shows the change. */
  const persistOrThrow = React.useCallback(async (next: DashboardCanvasPersonalization) => {
    if (pageId && options.mode === 'runtime') {
      const { data, response } = await apiPut(`/api/dashboard-canvas/pages/${encodeURIComponent(pageId)}/personalization`, {
        personalization: next,
      });
      assertMutationAccepted(data, response, 'Failed to save the dashboard.');
    }
    setPersonalization(next);
  }, [pageId, options.mode]);

  const layout: UiDashboardCanvasItem[] = React.useMemo(() => {
    const items: UiDashboardCanvasItem[] = [];
    childIds.forEach((id, index) => {
      const child = options.designerDocument?.nodes[id];
      if (tabs.length > 0) {
        const homeTab = nodeDashboardTabId(child) ?? tabs[0]?.id;
        if (homeTab && homeTab !== activeTab) return;
      }
      items.push(parseDashboardGrid(child?.props?.[DASHBOARD_WIDGET_GRID_PROP], {
        i: id,
        x: (index % 2) * 6,
        y: Math.floor(index / 2) * 6,
        w: 6,
        h: 6,
      }));
    });
    for (const widget of personalization.userWidgets) {
      if (activeTab && widget.tabId && widget.tabId !== activeTab) continue;
      items.push({ i: widget.id, ...widget.gridPosition });
    }
    for (const [id, size] of Object.entries(personalization.sizes)) {
      const item = items.find((entry) => entry.i === id);
      if (item) {
        item.w = size.w;
        item.h = size.h;
      }
    }
    for (const [id, position] of Object.entries(personalization.positions)) {
      const item = items.find((entry) => entry.i === id);
      if (item) {
        item.x = position.x;
        item.y = position.y;
      }
    }
    const compact = new Set(compactWidgetIds);
    for (const item of items) {
      if (compact.has(item.i)) {
        const cap = item.w >= 10 ? 3 : 4;
        if (item.h > cap) {
          item.h = cap;
        }
      }
    }
    return items.filter((item) => !personalization.hiddenNodeIds.includes(item.i));
  }, [childIds, options.designerDocument, personalization, activeTab, tabs, compactWidgetIds]);

  /** Grid rows are 48px with a 12px gap; header and padding take 60px, or 88px when a half-width card stacks its header. */
  const chartHeightFor = (id: string): number => {
    const item = layout.find((entry) => entry.i === id);
    const rows = item?.h ?? 6;
    const chrome = (item?.w ?? 6) <= 6 ? 88 : 60;
    return Math.max(160, rows * 48 + (rows - 1) * 12 - chrome);
  };

  const childById = React.useMemo(() => {
    const map = new Map<string, React.ReactNode>();
    React.Children.forEach(children, (child, index) => {
      const id = childIds[index];
      if (id) map.set(id, child);
    });
    return map;
  }, [children, childIds]);

  const visibleDeveloperIds = layout.map((item) => item.i).filter((id) => childById.has(id));
  const visibleUserWidgets = personalization.userWidgets.filter((widget) => (
    (!activeTab || !widget.tabId || widget.tabId === activeTab)
    && !personalization.hiddenNodeIds.includes(widget.id)
  ));
  const visibleFilters = React.useMemo(
    () => scopeDashboardFilters(config.filters ?? [], layout.map((item) => item.i), config.domain),
    [config.filters, config.domain, layout],
  );

  const onUserWidgetResult = React.useCallback((widgetId: string, result: PivotResult | null) => {
    if (result) resultsRef.current[widgetId] = result;
    else delete resultsRef.current[widgetId];
    const empty = !result || result.cells.length === 0;
    setCompactWidgetIds((current) => {
      const has = current.includes(widgetId);
      if (empty === has) {
        return current;
      }
      return empty ? [...current, widgetId] : current.filter((id) => id !== widgetId);
    });
  }, []);

  /** `member` is the stored value; `label` is what the chart shows. Without a member there is nothing to filter by. */
  const handleDataPoint = (widget: DashboardUserWidget, member: string, label: string) => {
    const mapping = parseDashboardWidgetFieldMapping(widget.fieldMapping);
    const field = filterState.drillBy?.[widget.id] || mapping.dimension;
    const grain = field === mapping.dimension ? mapping.dimensionGrain : undefined;
    const category = member ? encodeDashboardCrossFilter(member, grain) : '';
    if (field && category) {
      applyQuery({
        ...filterState,
        tabId: activeTab,
        crossFilter: { ...(filterState.crossFilter ?? {}), [field]: category },
      });
    }
    const title = `${t(`dashboardCanvas.kind.${widget.kind}`)} · ${translateDashboardCanvasValue(t, label)}`;
    setDrill({ title, rows: [], loading: true });
    const built = buildWidgetPivotSpec(widget, config, filterState);
    const entry = config.domain.find((item) => item.id === widget.domainEntryId);
    if (!pageId || !built || !field || !entry || !category) {
      const current = resultsRef.current[widget.id];
      setDrill({
        title,
        rows: current ? pivotResultToChartRows(current).filter((row) => String(row.label ?? '') === label) : [],
        loading: false,
      });
      return;
    }
    void requestDashboardCanvasPivot(
      pageId,
      built.domainEntryId,
      buildDrillDownPivotSpec(built.spec, field, category, entry.exposedFields),
      widget.id,
    ).then((result) => {
      setDrill({
        title,
        rows: result ? pivotResultToChartRows(result) : [],
        loading: false,
      });
    }).catch(() => {
      setDrill({ title, rows: [], loading: false, failed: true });
    });
  };

  const addWidget = async () => {
    if (addSaving) return;
    const pair = (config.joinablePairs ?? [])[draftComboIndex];
    const next: DashboardCanvasPersonalization = {
      ...personalization,
      userWidgets: [...personalization.userWidgets, {
        id: `uw_${Date.now().toString(36)}`,
        tabId: activeTab,
        kind: draftKind,
        domainEntryId: draftKind === 'combo' || draftKind === 'text' ? undefined : draftDomain,
        comboRef: draftKind === 'combo' ? pair : undefined,
        fieldMapping: {
          dimension: draftDimension || undefined,
          metric: draftMetric || undefined,
          aggregation: draftAggregation,
          chartKind: draftChartKind,
          metricB: draftKind === 'combo' ? draftMetricB || undefined : undefined,
        },
        vizConfig: {
          text: draftKind === 'text' ? draftText : undefined,
          tableCalculation: draftCalc || undefined,
          binning: draftBinning === 'none' ? undefined : {
            mode: draftBinning,
            count: Number(draftBinCount) || 5,
            width: Number(draftBinWidth) || undefined,
            breakpoints: draftBreakpoints.split(',').map((item) => Number(item.trim())).filter((item) => Number.isFinite(item)),
          },
          referenceLine: draftGoalKind === 'none' ? undefined : {
            kind: draftGoalKind,
            value: draftGoalKind === 'static' ? Number(draftGoalValue) : undefined,
          },
        },
        gridPosition: { x: 0, y: layout.length * 4, w: 6, h: 4 },
      }],
    };
    setAddError(null);
    setAddSaving(true);
    try {
      await persistOrThrow(next);
    } catch (error) {
      setAddError(formatDeleteErrorMessage(error, t, 'dashboardCanvas.add.failed'));
      return;
    } finally {
      setAddSaving(false);
    }
    setAddOpen(false);
    showAppFeedbackToast(t('dashboardCanvas.add.done'), { type: 'success' });
  };

  const applyWidgetDraft = (widget: Partial<DashboardUserWidget> & { kind?: DashboardUserWidget['kind'] }) => {
    if (widget.kind) setDraftKind(widget.kind);
    if (widget.domainEntryId) setDraftDomain(widget.domainEntryId);
    const mapping = parseDashboardWidgetFieldMapping(widget.fieldMapping);
    if (mapping.dimension) setDraftDimension(mapping.dimension);
    if (mapping.metric) setDraftMetric(mapping.metric);
    if (mapping.aggregation) setDraftAggregation(mapping.aggregation);
    if (mapping.chartKind) setDraftChartKind(mapping.chartKind);
    if (mapping.metricB) setDraftMetricB(mapping.metricB);
    if (widget.comboRef) {
      const index = (config.joinablePairs ?? []).findIndex((pair) => (
        pair.domainEntryIdA === widget.comboRef?.domainEntryIdA
        && pair.fieldA === widget.comboRef.fieldA
        && pair.domainEntryIdB === widget.comboRef.domainEntryIdB
        && pair.fieldB === widget.comboRef.fieldB
      ));
      if (index >= 0) setDraftComboIndex(index);
    }
    const viz = parseDashboardWidgetVizConfig(widget.vizConfig);
    if (viz.text) setDraftText(viz.text);
    if (viz.tableCalculation) setDraftCalc(viz.tableCalculation);
    if (viz.binning?.mode) setDraftBinning(viz.binning.mode);
    if (viz.binning?.count) setDraftBinCount(String(viz.binning.count));
    if (viz.binning?.width) setDraftBinWidth(String(viz.binning.width));
    if (viz.referenceLine?.kind && viz.referenceLine.kind !== 'median') {
      setDraftGoalKind(viz.referenceLine.kind);
    }
    if (viz.referenceLine?.value != null) setDraftGoalValue(String(viz.referenceLine.value));
  };

  const draftWidgetFromPrompt = async () => {
    if (!pageId || !draftPrompt.trim()) {
      setAddError(t('dashboardCanvas.draft.empty'));
      return;
    }
    setAddError(null);
    setDraftSaving(true);
    try {
      const { data, response } = await apiPost<{ widget?: Partial<DashboardUserWidget> & { kind?: DashboardUserWidget['kind'] } }>(
        '/api/dashboard-canvas/draft-widget',
        { pageId, prompt: draftPrompt },
      );
      assertMutationAccepted(data, response, 'Failed to draft the widget.');
      if (!data.widget) {
        setAddError(t('dashboardCanvas.draft.failed'));
        return;
      }
      applyWidgetDraft(data.widget);
      showAppFeedbackToast(t('dashboardCanvas.draft.done'), { type: 'success' });
    } catch (error) {
      setAddError(formatDeleteErrorMessage(error, t, 'dashboardCanvas.draft.failed'));
    } finally {
      setDraftSaving(false);
    }
  };

  const openComments = async (widgetId: string) => {
    setCommentOpen(widgetId);
    setCommentError(null);
    if (widgetId !== commentOpen) {
      setComments([]);
      setCommentOpenBody('');
    }
    if (!pageId) return;
    setCommentsState('loading');
    try {
      const { data, response } = await apiGet<{ items?: Array<{ id: number; body: string; authorId: number; createdAt?: string }> }>(
        `/api/dashboard-canvas/comments?pageId=${encodeURIComponent(pageId)}&widgetNodeId=${encodeURIComponent(widgetId)}`,
      );
      assertMutationAccepted(data, response, 'Failed to load comments.');
      setComments(data.items ?? []);
      setCommentsState('ready');
    } catch {
      setCommentsState('failed');
    }
  };

  const sendComment = async () => {
    if (!commentOpen || !pageId || !commentBody.trim() || commentSending) return;
    setCommentError(null);
    setCommentSending(true);
    try {
      const { data, response } = await apiPost('/api/dashboard-canvas/comments', {
        pageId, widgetNodeId: commentOpen, body: commentBody,
      });
      assertMutationAccepted(data, response, 'Failed to send the comment.');
      setCommentOpenBody('');
      void openComments(commentOpen);
    } catch (error) {
      setCommentError(formatDeleteErrorMessage(error, t, 'dashboardCanvas.comments.sendFailed'));
    } finally {
      setCommentSending(false);
    }
  };

  const loadAccess = async () => {
    if (!pageId) return;
    setShareError(null);
    setAccessState('loading');
    try {
      const { data, response } = await apiGet<{ access?: { accessControl?: FunctionAccessControl | null; accessPermission?: DashboardAccessPermission; embedAllowedOrigins?: string[] } | null }>(
        `/api/dashboard-canvas/pages/${encodeURIComponent(pageId)}/access`,
      );
      assertMutationAccepted(data, response, 'Failed to load sharing.');
      setAccessControl(data.access?.accessControl ?? EMPTY_FUNCTION_ACCESS_CONTROL);
      setAccessPermission(data.access?.accessPermission ?? 'view');
      setEmbedOrigins((data.access?.embedAllowedOrigins ?? []).join(', '));
      setAccessState('ready');
    } catch {
      setAccessState('failed');
    }
  };

  const saveAccess = async () => {
    if (accessSaving || accessState !== 'ready') return;
    setShareError(null);
    setAccessSaving(true);
    try {
      const { data, response } = await apiPut(`/api/dashboard-canvas/pages/${encodeURIComponent(pageId)}/access`, {
        accessControl,
        accessPermission,
        embedAllowedOrigins: embedOrigins.split(',').map((item) => item.trim()).filter(Boolean),
      });
      assertMutationAccepted(data, response, 'Failed to save sharing.');
      showAppFeedbackToast(t('dashboardCanvas.share.done'), { type: 'success' });
      setShareOpen(false);
    } catch (error) {
      setShareError(formatDeleteErrorMessage(error, t, 'dashboardCanvas.share.failed'));
    } finally {
      setAccessSaving(false);
    }
  };

  const copyLink = async (link: string, doneKey: string) => {
    try {
      await navigator.clipboard.writeText(link);
      showAppFeedbackToast(t(doneKey), { type: 'success' });
    } catch {
      showAppFeedbackToast(t('dashboardCanvas.share.copyFailed'), { type: 'error' });
    }
  };

  const saveSnapshot = async () => {
    if (!pageId || snapshotSaving) return;
    setShareError(null);
    setSnapshotSaving(true);
    try {
      const results = Object.entries(resultsRef.current).map(([widgetId, result]) => ({
        widgetId,
        kind: personalization.userWidgets.find((widget) => widget.id === widgetId)?.kind,
        result,
      }));
      const { data, response } = await apiPost<{ snapshot?: { id: string; createdAt?: string } }>(
        `/api/dashboard-canvas/pages/${encodeURIComponent(pageId)}/snapshots`,
        { results },
      );
      assertMutationAccepted(data, response, 'Failed to save the snapshot.');
      if (!data.snapshot?.id) {
        setShareError(t('dashboardCanvas.snapshot.failed'));
        return;
      }
      setSnapshotLink(`${window.location.origin}${dashboardSnapshotViewerPath(data.snapshot.id)}`);
      showAppFeedbackToast(t('dashboardCanvas.snapshot.done'), { type: 'success' });
    } catch (error) {
      setShareError(formatDeleteErrorMessage(error, t, 'dashboardCanvas.snapshot.failed'));
    } finally {
      setSnapshotSaving(false);
    }
  };

  const removeWidget = async () => {
    if (!pendingDelete || deleteSaving) return;
    setDeleteError(null);
    setDeleteSaving(true);
    try {
      await persistOrThrow({
        ...personalization,
        userWidgets: personalization.userWidgets.filter((widget) => widget.id !== pendingDelete),
      });
      setPendingDelete(null);
    } catch (error) {
      setDeleteError(formatDeleteErrorMessage(error, t, 'dashboardCanvas.remove.failed'));
    } finally {
      setDeleteSaving(false);
    }
  };

  const explainWidget = async (widgetId: string) => {
    const result = resultsRef.current[widgetId] ?? {
      cells: [], measures: [], rowAxis: { fields: [], members: [] }, colAxis: { fields: [], members: [] },
    };
    try {
      const { data } = await apiPost<{ explanation?: string }>('/api/dashboard-canvas/explain', {
        pageId, widgetNodeId: widgetId, result,
      });
      if (!data.explanation) throw new Error('No explanation.');
      showAppFeedbackToast(data.explanation, { type: 'info' });
    } catch {
      showAppFeedbackToast(t('dashboardCanvas.widget.explainFailed'), { type: 'error' });
    }
  };

  const openRelatedLink = (link: NonNullable<DashboardCanvasPageConfig['dashboardLinks']>[number]) => {
    if ('url' in link.target) {
      const href = link.forwardFilterState
        ? `${link.target.url}${link.target.url.includes('?') ? '&' : '?'}${window.location.search.replace(/^\?/, '')}`
        : link.target.url;
      window.open(href, '_blank', 'noopener,noreferrer');
      return;
    }
    window.location.assign(`/studio/pages/${link.target.pageId}${window.location.search}`);
  };

  const closeSaveView = () => {
    setViewOpen(false);
    setViewName('');
  };

  const saveView = () => {
    if (!viewName.trim()) return;
    void persist({
      ...personalization,
      savedViews: [...personalization.savedViews, {
        id: `sv_${Date.now().toString(36)}`,
        name: viewName.trim(),
        urlQueryString: window.location.search,
        createdAt: new Date().toISOString(),
      }],
    });
    closeSaveView();
  };

  const exportPage = async (format: 'png' | 'pdf') => {
    const results = Object.entries(resultsRef.current).map(([widgetId, result]) => ({ widgetId, result }));
    try {
      const response = await apiFetch(`/api/dashboard-canvas/pages/${encodeURIComponent(pageId)}/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ results, format }),
      });
      if (!response.ok) throw new Error('Export failed.');
      downloadDashboardBlob(await response.blob(), `dashboard-${pageId || 'canvas'}.${format}`);
      showAppFeedbackToast(interpolateOperationsTemplate(t('dashboardCanvas.toolbar.exportDone'), { format: format.toUpperCase() }), { type: 'success' });
    } catch {
      showAppFeedbackToast(t('dashboardCanvas.toolbar.exportFailed'), { type: 'error' });
    }
  };

  const activeDomain = config.domain.find((entry) => entry.id === draftDomain) ?? config.domain[0];
  const addDisabled = config.domain.length === 0;

  const hasCrossFilter = Boolean(filterState.crossFilter && Object.keys(filterState.crossFilter).length > 0);
  const showDashboardFilterBar = visibleFilters.length > 0 || hasCrossFilter;

  const dashboardRefreshButton = (
    <ToolbarRefreshButton
      onClick={() => setRefreshNonce((value) => value + 1)}
      separatorBefore={false}
    />
  );

  // Below lg only ⋯ and the icon-only create control stay visible, and Refresh moves into ⋯.
  const compactChrome = isCompactChromeTier(useViewportTier());
  const pageActionPriority: ToolbarActionPriority = compactChrome ? 'low' : 'always';
  const showPageActions = config.personalizable && !chromeStripped;
  const refreshInMenu = showPageActions && compactChrome;
  const hiddenWidgetCount = personalization.hiddenNodeIds.length;

  const pageActionItems: ToolbarActionItem[] = [
    ...(['png', 'pdf'] as const).map((format) => ({
      id: `export-${format}`,
      label: interpolateOperationsTemplate(t('dashboardCanvas.toolbar.exportAs'), { format: format.toUpperCase() }),
      icon: <Download className="h-3.5 w-3.5" />,
      onClick: () => { void exportPage(format); },
    })),
    ...(config.dashboardLinks ?? []).map((link, index) => ({
      id: `related-${index}`,
      label: interpolateOperationsTemplate(t('dashboardCanvas.toolbar.openRelated'), { name: translateDashboardCanvasText(t, link.label) }),
      icon: <Link2 className="h-3.5 w-3.5" />,
      onClick: () => openRelatedLink(link),
    })),
    ...(hiddenWidgetCount > 0 ? [{
      id: 'show-hidden',
      label: interpolateOperationsTemplate(t('dashboardCanvas.toolbar.showHidden'), { count: String(hiddenWidgetCount) }),
      icon: <Eye className="h-3.5 w-3.5" />,
      onClick: () => { void persist({ ...personalization, hiddenNodeIds: [] }); },
    }] : []),
    {
      id: 'save-view',
      label: t('dashboardCanvas.toolbar.saveView'),
      icon: <Bookmark className="h-3.5 w-3.5" />,
      intent: 'secondary',
      priority: pageActionPriority,
      onClick: () => setViewOpen(true),
    },
    {
      id: 'share',
      label: t('dashboardCanvas.toolbar.share'),
      icon: <Share2 className="h-3.5 w-3.5" />,
      intent: 'secondary',
      priority: pageActionPriority,
      onClick: () => {
        setShareOpen(true);
        setSnapshotLink('');
        void loadAccess();
      },
    },
    // Without a data source there is nothing to add.
    ...(addDisabled ? [] : [{
      id: 'add-widget',
      label: t('dashboardCanvas.toolbar.add'),
      icon: <Plus className="h-3.5 w-3.5" />,
      intent: 'create' as const,
      onClick: () => {
        setAddError(null);
        setAddOpen(true);
      },
    }]),
  ];

  const dashboardPageActions = showPageActions ? (
    <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
      {personalization.savedViews.length > 0 ? (
        <div className="w-[8.5rem] shrink-0">
          <UiSelect
            size="sm"
            ariaLabel={t('dashboardCanvas.toolbar.views')}
            placeholder={t('dashboardCanvas.toolbar.views')}
            value=""
            onChange={(event) => {
              const view = personalization.savedViews.find((item) => item.id === event.target.value);
              if (view) {
                commitDashboardQuerySearch(view.urlQueryString);
              }
            }}
          >
            {personalization.savedViews.map((view) => (
              <option key={view.id} value={view.id}>{view.name}</option>
            ))}
          </UiSelect>
        </div>
      ) : null}
      <ToolbarActionGroup
        ariaLabel={t('dashboardCanvas.toolbar.actions')}
        actions={pageActionItems}
        overflowSecondary="always"
        compactOverflowActions={refreshInMenu ? [{
          id: 'refresh',
          label: t('actions.refresh'),
          icon: <RefreshCw className="h-3.5 w-3.5" />,
          onClick: () => setRefreshNonce((value) => value + 1),
        }] : []}
        trailing={refreshInMenu ? null : dashboardRefreshButton}
      />
    </div>
  ) : (!showDashboardFilterBar ? (
    <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
      {dashboardRefreshButton}
    </div>
  ) : null);

  const dashboardFiltersRow = showDashboardFilterBar ? (
    <div className={cn(PAGE_TOOLBAR_INNER_ROW_CLASS, 'border-t border-slate-100 lg:h-auto lg:py-3 lg:[&>.page-toolbar-filters-cluster]:!h-auto lg:[&>.page-toolbar-filters-cluster]:!max-h-none')}>
      <DesignerRuntimeDashboardFilterBar
        pageId={pageId}
        filters={visibleFilters}
        values={filterState.filters}
        crossFilter={filterState.crossFilter}
        onChange={(filterId, value) => applyQuery({
          ...filterState,
          tabId: activeTab,
          filters: { ...filterState.filters, [filterId]: value },
        })}
        onClearCrossFilter={() => applyQuery({ ...filterState, tabId: activeTab, crossFilter: undefined })}
      />
      {showPageActions ? null : (
        <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
          {dashboardRefreshButton}
        </div>
      )}
    </div>
  ) : null;

  const showDashboardToolbar = tabs.length > 0
    || visibleFilters.length > 0
    || (config.personalizable && !chromeStripped);

  const showDashboardHeaderOne = tabs.length > 0 || Boolean(dashboardPageActions);

  const widgetChrome = (
    id: string,
    name: string,
    fields: string[],
    variants: Array<{ key: string; label: string }>,
    userOwned: boolean,
    kind?: DashboardUserWidget['kind'],
    empty?: boolean,
    /** What the widget is split by when the user chose nothing. */
    defaultDimension?: string,
  ) => (
    <span className="flex shrink-0 items-center gap-1">
      {variants.length > 0 ? (
        <div className="w-[8.5rem] shrink-0">
          <UiSelect
            size="sm"
            ariaLabel={t('dashboardCanvas.widget.variant')}
            placeholder={t('dashboardCanvas.widget.variant')}
            value={personalization.variantSelections[id] ?? ''}
            onChange={(event) => {
              void persist({
                ...personalization,
                variantSelections: { ...personalization.variantSelections, [id]: event.target.value },
              });
            }}
          >
            {variants.map((variant) => (
              <option key={variant.key} value={variant.key}>{variant.label}</option>
            ))}
          </UiSelect>
        </div>
      ) : null}
      {fields.length > 0 && kind !== 'kpi' && !empty ? (
        <div className="w-[8.5rem] shrink-0">
          <UiSelect
            size="sm"
            ariaLabel={t('dashboardCanvas.widget.drillBy')}
            placeholder={t('dashboardCanvas.widget.drillBy')}
            value={filterState.drillBy?.[id] ?? (defaultDimension && fields.includes(defaultDimension) ? defaultDimension : '')}
            onChange={(event) => {
              const next = { ...(filterState.drillBy ?? {}) };
              if (event.target.value && event.target.value !== defaultDimension) next[id] = event.target.value;
              else delete next[id];
              applyQuery({ ...filterState, tabId: activeTab, drillBy: next });
            }}
          >
            {fields.map((field) => (
              <option key={field} value={field}>{translateDashboardCanvasField(t, field)}</option>
            ))}
          </UiSelect>
        </div>
      ) : null}
      {chromeStripped || kind === 'kpi' || empty ? null : (
        <>
          <AppButton size="icon-sm" className={WIDGET_ICON_BUTTON_CLASS} onClick={() => void openComments(id)} title={interpolateOperationsTemplate(t('dashboardCanvas.widget.comments'), { name })} aria-label={interpolateOperationsTemplate(t('dashboardCanvas.widget.comments'), { name })}>
            <MessageSquare className="h-3.5 w-3.5" />
          </AppButton>
          <AppButton size="icon-sm" className={WIDGET_ICON_BUTTON_CLASS} onClick={() => void explainWidget(id)} title={interpolateOperationsTemplate(t('dashboardCanvas.widget.explain'), { name })} aria-label={interpolateOperationsTemplate(t('dashboardCanvas.widget.explain'), { name })}>
            <Sparkles className="h-3.5 w-3.5" />
          </AppButton>
        </>
      )}
      {chromeStripped || kind === 'kpi' || empty ? null : userOwned ? (
        <AppButton size="icon-sm" className={WIDGET_DELETE_BUTTON_CLASS} onClick={() => {
          setDeleteError(null);
          setPendingDelete(id);
        }} title={interpolateOperationsTemplate(t('dashboardCanvas.widget.remove'), { name })} aria-label={interpolateOperationsTemplate(t('dashboardCanvas.widget.remove'), { name })}>
          <Trash2 className="h-3.5 w-3.5" />
        </AppButton>
      ) : config.personalizable ? (
        <AppButton size="icon-sm" className={WIDGET_ICON_BUTTON_CLASS} onClick={() => void persist({
          ...personalization,
          hiddenNodeIds: [...personalization.hiddenNodeIds, id],
        })} title={interpolateOperationsTemplate(t('dashboardCanvas.widget.hide'), { name })} aria-label={interpolateOperationsTemplate(t('dashboardCanvas.widget.hide'), { name })}>
          <EyeOff className="h-3.5 w-3.5" />
        </AppButton>
      ) : null}
    </span>
  );

  return (
    <div className="flex w-full min-w-0 flex-col overflow-x-hidden" data-designer-component="viz.dashboard-canvas">
      {showDashboardToolbar ? (
        <div className={`${PAGE_TOOLBAR_MULTI_ROW_CLASS} shrink-0`}>
          {showDashboardHeaderOne ? (
            <div
              className={cn(
                PAGE_TOOLBAR_INNER_ROW_CLASS,
                tabs.length === 0 && 'justify-end',
              )}
            >
              {tabs.length > 0 ? (
                <div className="flex min-w-0 w-full flex-1 items-center sm:w-auto sm:max-w-md lg:max-w-lg">
                  <UiSegmentedControl
                    items={tabs.map((tab) => ({ id: tab.id, label: translateDashboardCanvasText(t, tab.label) }))}
                    selectedKey={activeTab}
                    onSelectionChange={(tabId) => applyQuery({ ...filterState, tabId })}
                    ariaLabel={t('dashboardCanvas.toolbar.tabs')}
                    width="equal"
                    className="w-full min-w-0 sm:w-auto"
                  />
                </div>
              ) : (
                <div className="min-w-0 flex-1" aria-hidden="true" />
              )}
              {dashboardPageActions}
            </div>
          ) : null}
          {dashboardFiltersRow}
        </div>
      ) : null}

      <UiDashboardCanvas
        className="px-3 pb-3 pt-2"
        layout={layout}
        isDraggable={options.mode === 'runtime' && config.personalizable && !chromeStripped}
        isResizable={options.mode === 'runtime' && config.personalizable && !chromeStripped}
        onUserLayoutChange={(next) => {
          // Save only sizes the user changed (an empty card is shown shorter than its size), and keep the other tabs' widgets.
          const shown = new Map(layout.map((item) => [item.i, item]));
          const changed = next.filter((item) => {
            const before = shown.get(item.i);
            return before && (before.w !== item.w || before.h !== item.h);
          });
          const moved = next.some((item) => {
            const before = shown.get(item.i);
            return before && (before.x !== item.x || before.y !== item.y);
          });
          if (changed.length === 0 && !moved) return;
          const sizes = { ...personalization.sizes };
          for (const item of changed) sizes[item.i] = { w: item.w, h: item.h };
          const positions = { ...personalization.positions };
          for (const item of next) positions[item.i] = { x: item.x, y: item.y };
          void persist({ ...personalization, sizes, positions });
        }}
      >
        {visibleDeveloperIds.map((id) => {
          const childNode = options.designerDocument?.nodes[id];
          const synthetic = options.mode === 'runtime'
            ? developerNodeToDashboardWidget(childNode, config, {
              variantKey: personalization.variantSelections[id],
              drillBy: filterState.drillBy?.[id],
            })
            : null;
          const defaultDimension = parseDashboardWidgetFieldMapping(synthetic ? developerNodeToDashboardWidget(childNode, config, {
            variantKey: personalization.variantSelections[id],
          })?.fieldMapping : undefined).dimension;
          const fields = synthetic
            ? (config.domain.find((entry) => entry.id === synthetic.domainEntryId)?.exposedFields ?? [])
            : config.domain.flatMap((entry) => entry.exposedFields);
          const widgetTitle = translateDashboardCanvasText(t, parseDashboardWidgetFieldMapping(synthetic?.fieldMapping).title
            || (typeof childNode?.props?.title === 'string' ? childNode.props.title : ''));
          return (
            <div key={id} className="@container relative flex h-full flex-col overflow-hidden rounded-md border border-slate-200 bg-white">
              <div className="dashboard-canvas-drag-handle flex min-h-10 shrink-0 items-center gap-1 border-b border-slate-100 px-2 text-xs text-slate-500 @max-md:flex-wrap @max-md:py-1.5">
                <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-400 max-sm:hidden" />
                <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-700 @max-md:basis-[calc(100%-1.5rem)]">{widgetTitle}</span>
                {widgetChrome(id, widgetTitle, fields, readNodeVariants(childNode), false, synthetic?.kind, compactWidgetIds.includes(id), defaultDimension)}
              </div>
              <div className="min-h-0 flex-1 overflow-auto p-2">
                {synthetic ? (
                  <DesignerRuntimeDashboardUserWidget
                    pageId={pageId}
                    widget={synthetic}
                    config={config}
                    query={filterState}
                    refreshNonce={refreshNonce}
                    chartHeight={chartHeightFor(id)}
                    onResult={onUserWidgetResult}
                    onDataPoint={handleDataPoint}
                  />
                ) : childById.get(id)}
              </div>
            </div>
          );
        })}
        {visibleUserWidgets.map((widget) => {
          const entry = config.domain.find((item) => item.id === widget.domainEntryId)
            ?? config.domain.find((item) => item.id === widget.comboRef?.domainEntryIdA);
          const widgetTitle = parseDashboardWidgetFieldMapping(widget.fieldMapping).title || t(`dashboardCanvas.kind.${widget.kind}`);
          return (
            <div key={widget.id} className="@container relative flex h-full flex-col overflow-hidden rounded-md border border-dashed border-slate-300 bg-white">
              <div className="dashboard-canvas-drag-handle flex min-h-10 shrink-0 items-center gap-1 border-b border-slate-100 px-2 text-xs text-slate-500 @max-md:flex-wrap @max-md:py-1.5">
                <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-700 @max-md:basis-[calc(100%-1.5rem)]">{widgetTitle}</span>
                {widgetChrome(widget.id, widgetTitle, widget.kind === 'text' ? [] : (entry?.exposedFields ?? []), [], true, widget.kind, compactWidgetIds.includes(widget.id), parseDashboardWidgetFieldMapping(widget.fieldMapping).dimension)}
              </div>
              <div className="min-h-0 flex-1 overflow-auto p-2">
                <DesignerRuntimeDashboardUserWidget
                  pageId={pageId}
                  widget={widget}
                  config={config}
                  query={filterState}
                  refreshNonce={refreshNonce}
                  chartHeight={chartHeightFor(widget.id)}
                  onResult={onUserWidgetResult}
                  onDataPoint={handleDataPoint}
                />
              </div>
            </div>
          );
        })}
      </UiDashboardCanvas>

      {viewOpen ? (
        <CreateEditModalShell
          size="sm"
          ariaLabel={t('dashboardCanvas.toolbar.saveView')}
          title={dialogTitle(<Bookmark />, t('dashboardCanvas.toolbar.saveView'))}
          onClose={closeSaveView}
          onBackdropClick={closeSaveView}
          footer={(
            <>
              <AppButton intent="cancel" onClick={closeSaveView}>
                <X className="h-3.5 w-3.5" aria-hidden />
                {t('actions.cancel')}
              </AppButton>
              <AppButton intent="primary" disabled={!viewName.trim()} onClick={saveView}>
                <Bookmark className="h-3.5 w-3.5" aria-hidden />
                {t('dashboardCanvas.toolbar.saveView')}
              </AppButton>
            </>
          )}
        >
          <FormField label={t('dashboardCanvas.toolbar.viewName')}>
            <UiInput size="sm" value={viewName} onChange={(event) => setViewName(event.target.value)} ariaLabel={t('dashboardCanvas.toolbar.viewName')} />
          </FormField>
        </CreateEditModalShell>
      ) : null}

      {addOpen ? (
        <CreateEditModalShell
          size="md"
          ariaLabel={t('dashboardCanvas.add.title')}
          title={dialogTitle(<LayoutGrid />, t('dashboardCanvas.add.title'))}
          onClose={() => { if (!addSaving) setAddOpen(false); }}
          onBackdropClick={() => { if (!addSaving) setAddOpen(false); }}
          closeOnEscape={!addSaving}
          footer={(
            <>
              <AppButton intent="cancel" disabled={addSaving} onClick={() => setAddOpen(false)}>
                <X className="h-3.5 w-3.5" aria-hidden />
                {t('actions.cancel')}
              </AppButton>
              <AppButton intent="primary" disabled={addSaving} onClick={() => void addWidget()}>
                {addSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Plus className="h-3.5 w-3.5" aria-hidden />}
                {addSaving ? t('actions.saving') : t('dashboardCanvas.add.title')}
              </AppButton>
            </>
          )}
        >
          <div className="flex flex-col gap-3">
            {addError ? <DialogErrorLine>{addError}</DialogErrorLine> : null}
            <FormField label={t('dashboardCanvas.field.prompt')}>
              <UiInput size="sm" value={draftPrompt} onChange={(event) => setDraftPrompt(event.target.value)} ariaLabel={t('dashboardCanvas.field.prompt')} />
            </FormField>
            <AppButton intent="secondary" size="sm" disabled={draftSaving} onClick={() => void draftWidgetFromPrompt()}>
              {draftSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Sparkles className="h-3.5 w-3.5" aria-hidden />}
              {draftSaving ? t('dashboardCanvas.draft.busy') : t('dashboardCanvas.draft.action')}
            </AppButton>
            <FormField label={t('dashboardCanvas.field.kind')}>
              <UiSelect size="sm" ariaLabel={t('dashboardCanvas.field.kind')} value={draftKind} onChange={(event) => setDraftKind(event.target.value as DashboardUserWidget['kind'])}>
                <option value="chart">{t('dashboardCanvas.kind.chart')}</option>
                <option value="kpi">{t('dashboardCanvas.kind.kpi')}</option>
                <option value="table">{t('dashboardCanvas.kind.table')}</option>
                <option value="text">{t('dashboardCanvas.kind.text')}</option>
                {(config.joinablePairs ?? []).length > 0 ? <option value="combo">{t('dashboardCanvas.kind.combo')}</option> : null}
              </UiSelect>
            </FormField>
            {draftKind === 'text' ? (
              <FormField label={t('dashboardCanvas.field.note')}>
                <UiTextarea size="sm" value={draftText} onChange={(event) => setDraftText(event.target.value)} ariaLabel={t('dashboardCanvas.field.note')} rows={4} />
              </FormField>
            ) : null}
            {draftKind === 'combo' ? (
              <FormField label={t('dashboardCanvas.field.pair')}>
                <UiSelect size="sm" ariaLabel={t('dashboardCanvas.field.pair')} value={String(draftComboIndex)} onChange={(event) => setDraftComboIndex(Number(event.target.value))}>
                  {(config.joinablePairs ?? []).map((pair, index) => (
                    <option key={`${pair.domainEntryIdA}-${pair.fieldA}-${index}`} value={String(index)}>{pair.label || `${pair.fieldA} / ${pair.fieldB}`}</option>
                  ))}
                </UiSelect>
              </FormField>
            ) : null}
            {draftKind !== 'text' && draftKind !== 'combo' ? (
              <FormField label={t('dashboardCanvas.field.source')}>
                <UiSelect size="sm" ariaLabel={t('dashboardCanvas.field.source')} value={draftDomain} onChange={(event) => setDraftDomain(event.target.value)}>
                  {config.domain.map((entry) => (
                    <option key={entry.id} value={entry.id}>{translateDashboardCanvasText(t, entry.label) || entry.id}</option>
                  ))}
                </UiSelect>
              </FormField>
            ) : null}
            {draftKind !== 'text' ? (
              <>
                {draftKind !== 'kpi' ? (
                  <FormField label={t('dashboardCanvas.field.dimension')}>
                    <UiSelect size="sm" ariaLabel={t('dashboardCanvas.field.dimension')} value={draftDimension || NO_CHOICE} onChange={(event) => setDraftDimension(event.target.value === NO_CHOICE ? '' : event.target.value)}>
                      <option value={NO_CHOICE}>{t('dashboardCanvas.option.none')}</option>
                      {(activeDomain?.exposedFields ?? []).map((field) => <option key={field} value={field}>{translateDashboardCanvasField(t, field)}</option>)}
                    </UiSelect>
                  </FormField>
                ) : null}
                <FormField label={t('dashboardCanvas.field.metric')}>
                  <UiSelect size="sm" ariaLabel={t('dashboardCanvas.field.metric')} value={draftMetric} placeholder={t('dashboardCanvas.option.selectMetric')} onChange={(event) => setDraftMetric(event.target.value)}>
                    {(activeDomain?.exposedFields ?? []).map((field) => <option key={field} value={field}>{translateDashboardCanvasField(t, field)}</option>)}
                  </UiSelect>
                </FormField>
                {draftKind === 'combo' ? (
                  <FormField label={t('dashboardCanvas.field.metricB')}>
                    <UiSelect size="sm" ariaLabel={t('dashboardCanvas.field.metricB')} value={draftMetricB} placeholder={t('dashboardCanvas.option.selectMetric')} onChange={(event) => setDraftMetricB(event.target.value)}>
                      {(config.domain.find((entry) => entry.id === (config.joinablePairs ?? [])[draftComboIndex]?.domainEntryIdB)?.exposedFields ?? []).map((field) => (
                        <option key={field} value={field}>{translateDashboardCanvasField(t, field)}</option>
                      ))}
                    </UiSelect>
                  </FormField>
                ) : null}
                <FormField label={t('dashboardCanvas.field.aggregation')}>
                  <UiSelect size="sm" ariaLabel={t('dashboardCanvas.field.aggregation')} value={draftAggregation} onChange={(event) => setDraftAggregation(event.target.value as (typeof PIVOT_AGGREGATIONS)[number])}>
                    {PIVOT_AGGREGATIONS.map((item) => <option key={item} value={item}>{t(`dashboardCanvas.aggregation.${item}`)}</option>)}
                  </UiSelect>
                </FormField>
                {draftKind === 'chart' || draftKind === 'combo' ? (
                  <FormField label={t('dashboardCanvas.field.chartKind')}>
                    <UiSelect size="sm" ariaLabel={t('dashboardCanvas.field.chartKind')} value={draftChartKind} onChange={(event) => setDraftChartKind(event.target.value as DashboardChartKind)}>
                      <option value="bar">{t('dashboardCanvas.option.bar')}</option>
                      <option value="line">{t('dashboardCanvas.option.line')}</option>
                      <option value="pie">{t('dashboardCanvas.option.pie')}</option>
                    </UiSelect>
                  </FormField>
                ) : null}
                {draftDimension ? (
                  <FormField label={t('dashboardCanvas.field.binning')}>
                    <UiSelect size="sm" ariaLabel={t('dashboardCanvas.field.binning')} value={draftBinning} onChange={(event) => setDraftBinning(event.target.value as typeof draftBinning)}>
                      <option value="none">{t('dashboardCanvas.option.none')}</option>
                      <option value="fixedCount">{t('dashboardCanvas.option.fixedCount')}</option>
                      <option value="fixedWidth">{t('dashboardCanvas.option.fixedWidth')}</option>
                      <option value="custom">{t('dashboardCanvas.option.custom')}</option>
                    </UiSelect>
                  </FormField>
                ) : null}
                {draftBinning === 'fixedCount' ? <FormField label={t('dashboardCanvas.field.binCount')}><UiInput size="sm" value={draftBinCount} onChange={(event) => setDraftBinCount(event.target.value)} ariaLabel={t('dashboardCanvas.field.binCount')} /></FormField> : null}
                {draftBinning === 'fixedWidth' ? <FormField label={t('dashboardCanvas.field.binWidth')}><UiInput size="sm" value={draftBinWidth} onChange={(event) => setDraftBinWidth(event.target.value)} ariaLabel={t('dashboardCanvas.field.binWidth')} /></FormField> : null}
                {draftBinning === 'custom' ? <FormField label={t('dashboardCanvas.field.breakpoints')}><UiInput size="sm" value={draftBreakpoints} onChange={(event) => setDraftBreakpoints(event.target.value)} ariaLabel={t('dashboardCanvas.field.breakpoints')} /></FormField> : null}
                <FormField label={t('dashboardCanvas.field.calculation')}>
                  <UiSelect size="sm" ariaLabel={t('dashboardCanvas.field.calculation')} value={draftCalc || NO_CHOICE} onChange={(event) => setDraftCalc(event.target.value === NO_CHOICE ? '' : event.target.value as PivotTableCalculation)}>
                    <option value={NO_CHOICE}>{t('dashboardCanvas.option.none')}</option>
                    <option value="runningTotal">{t('dashboardCanvas.option.runningTotal')}</option>
                    <option value="percentOfTotal">{t('dashboardCanvas.option.percentOfTotal')}</option>
                    <option value="rank">{t('dashboardCanvas.option.rank')}</option>
                  </UiSelect>
                </FormField>
                <FormField label={t('dashboardCanvas.field.reference')}>
                  <UiSelect size="sm" ariaLabel={t('dashboardCanvas.field.reference')} value={draftGoalKind} onChange={(event) => setDraftGoalKind(event.target.value as typeof draftGoalKind)}>
                    <option value="none">{t('dashboardCanvas.option.none')}</option>
                    <option value="static">{t('dashboardCanvas.option.static')}</option>
                    <option value="average">{t('dashboardCanvas.option.average')}</option>
                    <option value="min">{t('dashboardCanvas.option.min')}</option>
                    <option value="max">{t('dashboardCanvas.option.max')}</option>
                  </UiSelect>
                </FormField>
                {draftGoalKind === 'static' ? <FormField label={t('dashboardCanvas.field.referenceValue')}><UiInput size="sm" value={draftGoalValue} onChange={(event) => setDraftGoalValue(event.target.value)} ariaLabel={t('dashboardCanvas.field.referenceValue')} /></FormField> : null}
              </>
            ) : null}
          </div>
        </CreateEditModalShell>
      ) : null}

      {commentOpen ? (
        <CreateEditModalShell
          size="md"
          ariaLabel={t('dashboardCanvas.comments.title')}
          title={dialogTitle(<MessageSquare />, t('dashboardCanvas.comments.title'))}
          onClose={() => { if (!commentSending) setCommentOpen(null); }}
          onBackdropClick={() => { if (!commentSending) setCommentOpen(null); }}
          closeOnEscape={!commentSending}
          footer={(
            <>
              <AppButton intent="cancel" disabled={commentSending} onClick={() => setCommentOpen(null)}>
                <X className="h-3.5 w-3.5" aria-hidden />
                {t('actions.close')}
              </AppButton>
              <AppButton intent="primary" disabled={commentSending || !commentBody.trim()} onClick={() => void sendComment()}>
                {commentSending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Send className="h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden />}
                {commentSending ? t('dashboardCanvas.comments.sending') : t('dashboardCanvas.comments.send')}
              </AppButton>
            </>
          )}
        >
          <div className="flex flex-col gap-3">
            {commentsState === 'failed' ? (
              <QueryErrorPanel
                message={t('dashboardCanvas.comments.loadFailed')}
                onRetry={() => { void openComments(commentOpen); }}
              />
            ) : comments.length > 0 ? (
              <ul className={`divide-y ${DIVIDE_SUBTLE_CLASS}`}>
                {comments.map((item) => (
                  <li key={item.id} className="py-2">
                    <p dir="auto" className={`whitespace-pre-wrap text-sm ${TEXT_DEFAULT_CLASS}`}>{item.body}</p>
                    {item.createdAt ? (
                      <time dateTime={item.createdAt} className={`text-xs ${TEXT_MUTED_CLASS}`}>
                        {formatLocaleDateTime(item.createdAt, locale)}
                      </time>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className={`text-xs ${TEXT_MUTED_CLASS}`} role="status">
                {commentsState === 'loading' ? t('dashboardCanvas.comments.loading') : t('dashboardCanvas.comments.empty')}
              </p>
            )}
            <UiTextarea
              size="sm"
              value={commentBody}
              disabled={commentSending}
              onChange={(event) => setCommentOpenBody(event.target.value)}
              ariaLabel={t('dashboardCanvas.comments.body')}
              placeholder={t('dashboardCanvas.comments.body')}
              rows={3}
            />
            {commentError ? <DialogErrorLine>{commentError}</DialogErrorLine> : null}
          </div>
        </CreateEditModalShell>
      ) : null}

      {drill ? (
        <CreateEditModalShell
          size="lg"
          ariaLabel={interpolateOperationsTemplate(t('dashboardCanvas.drill.title'), { widget: drill.title })}
          title={dialogTitle(<Table2 />, interpolateOperationsTemplate(t('dashboardCanvas.drill.title'), { widget: drill.title }))}
          onClose={() => setDrill(null)}
          onBackdropClick={() => setDrill(null)}
          footer={(
            <AppButton intent="cancel" onClick={() => setDrill(null)}>
              <X className="h-3.5 w-3.5" aria-hidden />
              {t('actions.close')}
            </AppButton>
          )}
        >
          {drill.failed ? (
            <DialogErrorLine>{t('dashboardCanvas.drill.failed')}</DialogErrorLine>
          ) : (
          <AppTableGrid
            chrome="hero"
            fillHeight={false}
            scrollOwner="panel"
            ariaLabel={t('dashboardCanvas.drill.aria')}
            isLoading={Boolean(drill.loading)}
            loadingMessage={t('dashboardCanvas.drill.loading')}
            emptyMessage={t('dashboardCanvas.drill.empty')}
            columns={[
              { id: 'label', label: t('dashboardCanvas.drill.member'), renderCell: (row: Record<string, unknown>) => String(row.label ?? ''), isRowHeader: true },
              { id: 'value', label: t('dashboardCanvas.drill.value'), renderCell: (row: Record<string, unknown>) => (row.value == null ? '—' : typeof row.value === 'number' ? row.value.toLocaleString(locale) : String(row.value)) },
            ]}
            rows={drill.rows}
            getRowKey={(row) => String(row.label ?? '')}
          />
          )}
        </CreateEditModalShell>
      ) : null}

      <ConfirmDialogShell
        open={Boolean(pendingDelete)}
        title={t('dashboardCanvas.remove.title')}
        icon={<Trash2 className="h-4 w-4" />}
        confirmIntent="destructive"
        confirmLabel={t('dashboardCanvas.remove.title')}
        isConfirming={deleteSaving}
        confirmingLabel={t('dashboardCanvas.remove.busy')}
        error={deleteError}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => { void removeWidget(); }}
      >
        <DestructiveConfirmBody
          question={t('dashboardCanvas.remove.question')}
          warning={t('dashboardCanvas.remove.warning')}
        />
      </ConfirmDialogShell>

      {shareOpen ? (
        <CreateEditModalShell
          size="md"
          ariaLabel={t('dashboardCanvas.share.title')}
          title={dialogTitle(<Share2 />, t('dashboardCanvas.share.title'))}
          onClose={() => { if (!accessSaving) setShareOpen(false); }}
          onBackdropClick={() => { if (!accessSaving) setShareOpen(false); }}
          closeOnEscape={!accessSaving && !aclOpen}
          footer={(
            <>
              <AppButton intent="cancel" disabled={accessSaving} onClick={() => setShareOpen(false)}>
                <X className="h-3.5 w-3.5" aria-hidden />
                {t('actions.cancel')}
              </AppButton>
              <AppButton intent="primary" disabled={accessSaving || accessState !== 'ready'} onClick={() => void saveAccess()}>
                {accessSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />}
                {accessSaving ? t('actions.saving') : t('dashboardCanvas.share.save')}
              </AppButton>
            </>
          )}
        >
          {shareError ? <DialogErrorLine>{shareError}</DialogErrorLine> : null}
          {accessState === 'failed' ? (
            <QueryErrorPanel message={t('dashboardCanvas.share.loadFailed')} onRetry={() => { void loadAccess(); }} />
          ) : accessState === 'loading' ? (
            <p className={`flex items-center gap-2 text-xs ${TEXT_MUTED_CLASS}`} role="status">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              {t('dashboardCanvas.share.loading')}
            </p>
          ) : (
          <>
          <FormSection title={t('dashboardCanvas.share.who')}>
            <UiOptionCardGroup
              ariaLabel={t('dashboardCanvas.share.who')}
              value={accessControl.accessMode ?? 'authenticated'}
              onChange={(value) => setAccessControl({ ...accessControl, accessMode: value as FunctionAccessMode })}
              options={[
                { value: 'specific', title: t('dashboardCanvas.share.restricted'), description: t('dashboardCanvas.share.restrictedHint'), icon: ListFilter },
                { value: 'authenticated', title: t('dashboardCanvas.share.signedIn'), description: t('dashboardCanvas.share.signedInHint'), icon: UserCheck },
                { value: 'public', title: t('dashboardCanvas.share.public'), description: t('dashboardCanvas.share.publicHint'), icon: Globe },
              ]}
            />
          </FormSection>
          <FormSection title={t('dashboardCanvas.share.permission')} divided>
            <UiRadioChoiceList
              ariaLabel={t('dashboardCanvas.share.permission')}
              orientation="horizontal"
              value={accessPermission}
              onChange={(value) => setAccessPermission(value as DashboardAccessPermission)}
              options={[
                { value: 'view', label: t('dashboardCanvas.share.canView') },
                { value: 'personalize', label: t('dashboardCanvas.share.canPersonalize') },
              ]}
            />
          </FormSection>
          <FormSection title={t('dashboardCanvas.share.originsSection')} divided>
            <FormField label={t('dashboardCanvas.field.origins')} hint={t('dashboardCanvas.field.originsHint')}>
              <UiInput size="sm" value={embedOrigins} onChange={(event) => setEmbedOrigins(event.target.value)} ariaLabel={t('dashboardCanvas.field.origins')} />
            </FormField>
          </FormSection>
          <FormSection title={t('dashboardCanvas.share.lists')} divided>
            <AppButton intent="secondary" size="sm" onClick={() => setAclOpen(true)}>
              <KeyRound className="h-3.5 w-3.5" aria-hidden />
              {t('dashboardCanvas.share.editLists')}
            </AppButton>
          </FormSection>
          <FormSection title={t('dashboardCanvas.share.embed')} divided>
            <p className={`text-sm ${TEXT_SECONDARY_CLASS}`}>
              {t('dashboardCanvas.share.embedHint')}
            </p>
            <div className="mt-2">
              <AppButton
                intent="secondary"
                size="sm"
                onClick={() => {
                  if (typeof window === 'undefined' || !pageId) return;
                  const link = buildDashboardEmbedHref(
                    window.location.origin,
                    window.location.pathname,
                    window.location.search,
                    pageId,
                  );
                  void copyLink(link, 'dashboardCanvas.share.embedCopied');
                }}
              >
                <Copy className="h-3.5 w-3.5" aria-hidden />
                {t('dashboardCanvas.share.copyEmbed')}
              </AppButton>
            </div>
          </FormSection>
          <FormSection title={t('dashboardCanvas.snapshot.section')} divided>
            <p className={`text-sm ${TEXT_SECONDARY_CLASS}`}>{t('dashboardCanvas.snapshot.hint')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <AppButton
                intent="secondary"
                size="sm"
                disabled={snapshotSaving}
                onClick={() => void saveSnapshot()}
              >
                {snapshotSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />}
                {snapshotSaving ? t('actions.saving') : t('dashboardCanvas.snapshot.save')}
              </AppButton>
              {snapshotLink ? (
                <AppButton
                  intent="secondary"
                  size="sm"
                  onClick={() => void copyLink(snapshotLink, 'dashboardCanvas.snapshot.copied')}
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden />
                  {t('dashboardCanvas.snapshot.copy')}
                </AppButton>
              ) : null}
            </div>
            {snapshotLink ? <p className={`mt-2 break-all text-xs ${TEXT_MUTED_CLASS}`}><bdi>{snapshotLink}</bdi></p> : null}
          </FormSection>
          </>
          )}
        </CreateEditModalShell>
      ) : null}

      <AccessControlModal
        open={aclOpen}
        titlePath={t('dashboardCanvas.share.title')}
        accessControl={accessControl}
        isSaving={accessSaving}
        onClose={() => setAclOpen(false)}
        onChange={setAccessControl}
        onSave={() => setAclOpen(false)}
      />
    </div>
  );
};

const DesignerRuntimeDashboardCanvasWithRouter: React.FC<DesignerRuntimeDashboardCanvasProps> = (props) => {
  const location = useLocation();
  return <DesignerRuntimeDashboardCanvasBody {...props} location={location} />;
};

export const DesignerRuntimeDashboardCanvas: React.FC<DesignerRuntimeDashboardCanvasProps> = (props) => {
  const navigation = React.useContext(UNSAFE_NavigationContext);
  if (!navigation) {
    return <DesignerRuntimeDashboardCanvasBody {...props} location={null} />;
  }
  return <DesignerRuntimeDashboardCanvasWithRouter {...props} />;
};
