import React from 'react';
import { BookOpen, Braces, RefreshCw, Plus, Terminal, Unplug, X } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import { columnCommonKey } from '../../../core/culture/translations/cultureKeyHelpers';
import {
  AppButton,
  AppTableGrid,
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  PAGE_TOOLBAR_SINGLE_ROW_CLASS,
  QueryErrorPanel,
  SectionEmptyState,
  ToolbarActionGroupWithRefresh,
  ToolbarSearchInput,
  ToolbarBuiltInFilter,
  ToolbarFilterSelect,
  GridPagingFooter,
  useGridListPresentation,
  DEFAULT_GRID_LIST_MODE,
  type ToolbarActionItem,
} from '../../../shared/ui';
import { readServerFunctionCatalogTags } from '../../../shared/lib/serverFunctionCatalogTags';
import { APP_LIST_PREFERENCE_KEYS } from '../../../shared/lib/listPreferenceKeys';
import { DEFAULT_GRID_PAGE_SIZE } from '../../../shared/lib/gridPagingConstants';
import { usePersistedListPaging } from '../../../shared/lib/usePersistedListPreferences';
import { useServerFunctionDocsActions } from './ServerFunctionDocsToolbarButtons';
import type { ServerFunctionItem } from '../../../shared/server-functions/serverFunctionTypes';
import type { ServerFunctionMethodFilter } from '../hooks/useServerFunctionCatalog';
import {
  createServerFunctionGridColumns,
  createServerFunctionRowActions,
  type ServerFunctionGridHandlers,
} from '../serverFunctionGridColumns';

type FunctionSortField = 'name' | 'method' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy';

type SortDirection = 'asc' | 'desc';

const HTTP_METHOD_FILTER_VALUES: ReadonlyArray<Exclude<ServerFunctionMethodFilter, 'ALL'>> = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
];

const SORT_FIELDS: ReadonlyArray<{ value: FunctionSortField; labelKey: string }> = [
  { value: 'name', labelKey: columnCommonKey('name') },
  { value: 'method', labelKey: columnCommonKey('method') },
  { value: 'createdAt', labelKey: columnCommonKey('created') },
  { value: 'updatedAt', labelKey: columnCommonKey('updated') },
  { value: 'createdBy', labelKey: columnCommonKey('createdBy') },
  { value: 'updatedBy', labelKey: columnCommonKey('updatedBy') },
];

const compareFunctions = (
  left: ServerFunctionItem,
  right: ServerFunctionItem,
  sortBy: FunctionSortField,
  sortDirection: SortDirection,
): number => {
  let result = 0;

  if (sortBy === 'name') {
    result = left.name.localeCompare(right.name, undefined, { sensitivity: 'base' });
  } else if (sortBy === 'method') {
    result = left.method.localeCompare(right.method);
  } else if (sortBy === 'createdBy' || sortBy === 'updatedBy') {
    const field = sortBy === 'createdBy' ? 'created_by' : 'updated_by';
    const leftValue = (left[field] ?? '').trim();
    const rightValue = (right[field] ?? '').trim();
    result = leftValue.localeCompare(rightValue, undefined, { sensitivity: 'base' });
  } else if (sortBy === 'createdAt') {
    result = (left.created_at ?? '').localeCompare(right.created_at ?? '');
  } else {
    result = (left.updated_at ?? '').localeCompare(right.updated_at ?? '');
  }

  return sortDirection === 'asc' ? result : -result;
};

type FunctionListSidebarProps = {
  layout?: 'page' | 'sidebar';
  isLargeScreen: boolean;
  sidebarWidth: number;
  activeId: string | null;
  onLoadFunction: (id: string) => void;
  builtInFilter: string;
  onBuiltInFilterChange: (value: string) => void;
  searchQuery: string;
  setSearchQuery: (value: string) => void;
  methodFilter: ServerFunctionMethodFilter;
  setMethodFilter: React.Dispatch<React.SetStateAction<ServerFunctionMethodFilter>>;
  groups: Record<string, ServerFunctionItem[]>;
  isCatalogLoading?: boolean;
  isCatalogFetching?: boolean;
  catalogError?: string | null;
  onRefreshCatalog: () => void;
  onCreateScript: () => void;
  onDuplicateFunction: (fn: ServerFunctionItem) => void;
  onRenameFunction: (fn: ServerFunctionItem) => void;
  onConfigureAccess: (fn: ServerFunctionItem) => void;
  onConfigureSettings: (fn: ServerFunctionItem) => void;
  onDeleteFunction: (id: string) => void;
  onOpenUnusedFunctions?: () => void;
  onOpenDevReference?: () => void;
  isFunctionActionBusy?: boolean;
};

export const FunctionListSidebar: React.FC<FunctionListSidebarProps> = ({
  onLoadFunction,
  builtInFilter,
  onBuiltInFilterChange,
  searchQuery,
  setSearchQuery,
  methodFilter,
  setMethodFilter,
  groups,
  isCatalogLoading = false,
  isCatalogFetching = false,
  catalogError = null,
  onRefreshCatalog,
  onCreateScript,
  onDuplicateFunction,
  onRenameFunction,
  onConfigureAccess,
  onConfigureSettings,
  onDeleteFunction,
  onOpenUnusedFunctions,
  onOpenDevReference,
  isFunctionActionBusy = false,
}) => {
  const t = useCultureT();
  const docs = useServerFunctionDocsActions('all');
  const [sortBy, setSortBy] = React.useState<FunctionSortField>('updatedAt');
  const [sortDirection, setSortDirection] = React.useState<SortDirection>('desc');
  const { pageSize, setPageSize, listMode, setListMode } = usePersistedListPaging({
    listKey: APP_LIST_PREFERENCE_KEYS.serverFunctions,
    defaultPageSize: DEFAULT_GRID_PAGE_SIZE,
    defaultListMode: DEFAULT_GRID_LIST_MODE,
  });

  const sortedItems = React.useMemo(() => {
    const items = Object.values(groups).flat();
    return [...items].sort((left, right) => compareFunctions(left, right, sortBy, sortDirection));
  }, [groups, sortBy, sortDirection]);

  const presentation = useGridListPresentation({
    items: sortedItems,
    pageSize,
    listMode,
    resetKeys: [searchQuery, methodFilter, builtInFilter, sortBy, sortDirection],
  });

  const sortOptions = React.useMemo(
    () => SORT_FIELDS.map((field) => ({ value: field.value, label: t(field.labelKey) })),
    [t],
  );

  const gridHandlers = React.useMemo<ServerFunctionGridHandlers>(() => ({
    onOpen: (fn) => onLoadFunction(fn.id),
    onConfigureSettings,
    onConfigureAccess,
    onRename: onRenameFunction,
    onDuplicate: onDuplicateFunction,
    onDelete: (fn) => onDeleteFunction(fn.id),
    isBusy: isFunctionActionBusy,
  }), [
    isFunctionActionBusy,
    onConfigureAccess,
    onConfigureSettings,
    onDeleteFunction,
    onDuplicateFunction,
    onLoadFunction,
    onRenameFunction,
  ]);

  const showTags = React.useMemo(
    () => sortedItems.some((fn) => readServerFunctionCatalogTags(fn.metadataJson).length > 0),
    [sortedItems],
  );
  const columns = React.useMemo(
    () => createServerFunctionGridColumns(gridHandlers, t, { showTags }),
    [gridHandlers, showTags, t],
  );

  const hasActiveFilters = Boolean(searchQuery.trim()) || methodFilter !== 'ALL' || Boolean(builtInFilter);
  const clearFilters = () => {
    setSearchQuery('');
    setMethodFilter('ALL');
    onBuiltInFilterChange('');
  };

  const toolbarActions: ToolbarActionItem[] = [
    {
      id: 'create-server-function',
      label: t('serverFunctions.list.new'),
      icon: <Plus className="h-3.5 w-3.5" aria-hidden="true" />,
      intent: 'create',
      priority: 'always',
      onClick: onCreateScript,
    },
    ...(onOpenDevReference
      ? [{
        id: 'server-functions-dev-reference',
        label: t('nav.dev-reference'),
        icon: <Terminal className="h-3.5 w-3.5" aria-hidden="true" />,
        intent: 'secondary' as const,
        onClick: onOpenDevReference,
      }]
      : []),
    ...(onOpenUnusedFunctions
      ? [{
        id: 'server-functions-unused',
        label: t('serverFunctions.list.findUnused'),
        icon: <Unplug className="h-3.5 w-3.5" aria-hidden="true" />,
        intent: 'secondary' as const,
        onClick: onOpenUnusedFunctions,
      }]
      : []),
  ];

  // Documentation lives in ⋯ on every width: the filters keep their room and New function stays the one primary.
  const docsOverflowActions: ToolbarActionItem[] = [
    {
      id: 'server-functions-swagger',
      label: t('serverFunctions.list.docs.swagger'),
      icon: <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />,
      intent: 'utility',
      onClick: docs.openSwagger,
    },
    {
      id: 'server-functions-openapi',
      label: t('serverFunctions.list.docs.openApi'),
      icon: <Braces className="h-3.5 w-3.5" aria-hidden="true" />,
      intent: 'utility',
      onClick: docs.openOpenApi,
    },
    {
      id: 'server-functions-docs-refresh',
      label: docs.isRefreshing ? t('serverFunctions.list.docs.refreshing') : t('serverFunctions.list.docs.refresh'),
      icon: <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />,
      intent: 'utility',
      disabled: docs.isRefreshing,
      onClick: () => { void docs.refreshDocs(); },
    },
  ];

  const isEmpty = !isCatalogLoading && !catalogError && sortedItems.length === 0;

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-white font-sans">
      <div className={`${PAGE_TOOLBAR_SINGLE_ROW_CLASS} justify-between`}>
        <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
          <ToolbarSearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder={t('serverFunctions.list.searchPlaceholder')}
            ariaLabel={t('serverFunctions.list.searchAria')}
          />
          <ToolbarBuiltInFilter
            value={builtInFilter}
            onChange={onBuiltInFilterChange}
          />
          <ToolbarFilterSelect
            value={methodFilter === 'ALL' ? '' : methodFilter}
            onChange={(next) => setMethodFilter((next.trim() || 'ALL') as ServerFunctionMethodFilter)}
            ariaLabel={t(columnCommonKey('method'))}
            allLabel={t('grid.filter.all')}
            className="lg:max-w-[8.5rem] 2xl:max-w-[12rem]"
            options={HTTP_METHOD_FILTER_VALUES.map((value) => ({ value, label: value }))}
          />
        </div>
        <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
          <ToolbarActionGroupWithRefresh
            onRefresh={onRefreshCatalog}
            isRefreshing={isCatalogFetching && !isCatalogLoading}
            ariaLabel={t('serverFunctions.list.toolbarAria')}
            compactOverflowActions={docsOverflowActions}
            actions={toolbarActions}
          />
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <AppTableGrid
          presentation="auto"
          persistListKey={APP_LIST_PREFERENCE_KEYS.serverFunctions}
          ariaLabel={t('serverFunctions.list.tableAria')}
          columns={columns}
          rows={presentation.displayItems}
          getRowKey={(fn) => fn.id}
          getCardRowActions={(row) => createServerFunctionRowActions(row as ServerFunctionItem, gridHandlers, t)}
          onScroll={presentation.handleScrollEnd}
          compact={{ tablet: { cardsPerRow: 2 } }}
          isLoading={isCatalogLoading}
          loadingMessage={t('serverFunctions.list.loading')}
          errorContent={catalogError ? (
            <QueryErrorPanel
              message={t('serverFunctions.list.loadError')}
              detail={catalogError}
              onRetry={onRefreshCatalog}
              isRetrying={isCatalogFetching}
            />
          ) : undefined}
          isEmpty={isEmpty}
          emptyContent={(
            <div className="flex flex-col items-center gap-3 px-5 py-10 text-center">
              <SectionEmptyState layout="inline">
                {hasActiveFilters ? t('serverFunctions.list.emptyFiltered') : t('serverFunctions.list.empty')}
              </SectionEmptyState>
              {hasActiveFilters ? (
                <AppButton intent="cancel" size="sm" onClick={clearFilters}>
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('serverFunctions.list.clearFilters')}
                </AppButton>
              ) : (
                <AppButton intent="create" size="sm" onClick={onCreateScript}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('serverFunctions.list.new')}
                </AppButton>
              )}
            </div>
          )}
          footer={(
            <GridPagingFooter
              totalCount={presentation.totalCount}
              safePage={presentation.safePage}
              pageSize={pageSize}
              onPageSizeChange={setPageSize}
              sortBy={sortBy}
              sortOptions={sortOptions}
              onSortByChange={setSortBy}
              sortDirection={sortDirection}
              onToggleSortDirection={() => setSortDirection((current) => (current === 'asc' ? 'desc' : 'asc'))}
              totalPages={presentation.totalPages}
              pageNumbers={presentation.pageNumbers}
              onPageChange={presentation.setPage}
              listMode={listMode}
              onListModeChange={setListMode}
              visibleInfiniteCount={presentation.visibleInfiniteCount}
            />
          )}
        />
      </div>
    </div>
  );
};
