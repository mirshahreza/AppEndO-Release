import React, { useMemo, useState } from 'react';
import { Plus, Share2, Trash2 } from 'lucide-react';
import { cn } from '../../../lib/utils';
import {
  AppButton,
  DEFAULT_GRID_LIST_MODE,
  DevelopmentCatalogCard,
  DevelopmentCatalogCardGrid,
  DevelopmentCatalogCardHeader,
  DevelopmentCatalogIconAction,
  GridPagingFooter,
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  PAGE_TOOLBAR_SINGLE_ROW_CLASS,
  QueryErrorPanel,
  UiSegmentedControl,
  ToolbarActionGroupWithRefresh,
  ToolbarSearchInput,
  useGridListPresentation,
} from '../../../shared/ui';
import { ListPageToolbarScrollRoot } from '../../../shared/ui/list-page/listPageToolbarChrome';
import { useListPageToolbarScroll } from '../../../shared/lib/useListPageToolbarScroll';
import {
  APP_TABLE_GRID_ACTOR_TEXT_CLASS,
  APP_TABLE_GRID_CARD_ACTIONS_CLASS,
} from '../../../shared/ui/surfaceClasses';
import { APP_LIST_PREFERENCE_KEYS } from '../../../shared/lib/listPreferenceKeys';
import { DEFAULT_GRID_PAGE_SIZE } from '../../../shared/lib/gridPagingConstants';
import { usePersistedListPaging } from '../../../shared/lib/usePersistedListPreferences';
import { useCultureT } from '../../../core/culture/CultureContext';
import type { WorkbookListItem } from '../../../shared/api/contracts/workbooks/types';
import { formatWorkbookCatalogActor, formatWorkbookCatalogDate } from '../workbookCatalogAudit';

type WorkbookSortField = 'name' | 'updatedAt' | 'createdAt';
type SortDirection = 'asc' | 'desc';

const SORT_OPTION_KEYS: Array<{ value: WorkbookSortField; labelKey: string }> = [
  { value: 'name', labelKey: 'workbooks.list.sort.name' },
  { value: 'updatedAt', labelKey: 'workbooks.list.sort.updatedAt' },
  { value: 'createdAt', labelKey: 'workbooks.list.sort.createdAt' },
];

const WorkbookCatalogAuditLine: React.FC<{
  label: string;
  date: string;
  actor: string;
  actorLabel: string;
}> = ({ label, date, actor, actorLabel }) => (
  <div className="flex min-w-0 items-center justify-start gap-2">
    <span className="w-14 shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-500">
      {label}
    </span>
    <span className="shrink-0 text-xs font-semibold leading-none text-slate-600" title={`${label} ${date}`}>
      {date}
    </span>
    <span
      className={cn('min-w-0 truncate', APP_TABLE_GRID_ACTOR_TEXT_CLASS)}
      title={actorLabel}
      aria-label={actorLabel}
    >
      {actor}
    </span>
  </div>
);

const WorkbookCatalogAuditFields: React.FC<{ item: WorkbookListItem }> = ({ item }) => {
  const t = useCultureT();
  const created = formatWorkbookCatalogDate(item.createdAt);
  const updated = formatWorkbookCatalogDate(item.updatedAt);
  const creator = formatWorkbookCatalogActor(item.createdByUsername);
  const editor = formatWorkbookCatalogActor(item.updatedByUsername);
  return (
    <div className="flex min-w-0 flex-col gap-1" data-testid="workbook-card-audit">
      <WorkbookCatalogAuditLine
        label={t('workbooks.list.audit.created')}
        date={created}
        actor={creator}
        actorLabel={t('workbooks.list.audit.creator').replace('{name}', creator)}
      />
      <WorkbookCatalogAuditLine
        label={t('workbooks.list.audit.edited')}
        date={updated}
        actor={editor}
        actorLabel={t('workbooks.list.audit.editor').replace('{name}', editor)}
      />
    </div>
  );
};

const compareWorkbooks = (
  left: WorkbookListItem,
  right: WorkbookListItem,
  sortBy: WorkbookSortField,
  sortDirection: SortDirection,
): number => {
  let result = 0;
  if (sortBy === 'name') {
    result = left.name.localeCompare(right.name, undefined, { sensitivity: 'base' });
  } else {
    result = (left[sortBy] ?? '').localeCompare(right[sortBy] ?? '');
  }
  return sortDirection === 'asc' ? result : -result;
};

type WorkbooksListScope = 'mine' | 'shared';

type WorkbooksListPanelProps = {
  items: WorkbookListItem[];
  search: string;
  onSearchChange: (value: string) => void;
  isLoading: boolean;
  isRefreshing: boolean;
  loadError: string | null;
  onRefresh: () => void;
  onCreate: () => void;
  onOpen: (id: string) => void;
  onDelete: (item: WorkbookListItem) => void;
  onShare?: (item: WorkbookListItem) => void;
  isDeleting: boolean;
  allowSharing?: boolean;
  listScope?: WorkbooksListScope;
  onListScopeChange?: (scope: WorkbooksListScope) => void;
  mineCount?: number;
  sharedCount?: number;
};

const viewerRoleBadge = (item: WorkbookListItem) => {
  if (item.viewerRole === 'can-edit') {
    return { labelKey: 'workbooks.list.role.canEdit', className: 'bg-emerald-50 text-emerald-700' };
  }
  if (item.viewerRole === 'can-view') {
    return { labelKey: 'workbooks.list.role.canView', className: 'bg-slate-100 text-slate-600' };
  }
  return { labelKey: 'workbooks.list.role.owner', className: 'bg-indigo-50 text-indigo-700' };
};

export const WorkbooksListPanel: React.FC<WorkbooksListPanelProps> = ({
  items,
  search,
  onSearchChange,
  isLoading,
  isRefreshing,
  loadError,
  onRefresh,
  onCreate,
  onOpen,
  onDelete,
  onShare,
  isDeleting,
  allowSharing = false,
  listScope = 'mine',
  onListScopeChange,
  mineCount,
  sharedCount,
}) => {
  const t = useCultureT();
  const sortOptions = useMemo(
    () => SORT_OPTION_KEYS.map((option) => ({ value: option.value, label: t(option.labelKey) })),
    [t],
  );
  const scopeLabel = (key: string, count: number | undefined) =>
    count == null ? t(key) : `${t(key)} (${count})`;
  const [sortBy, setSortBy] = useState<WorkbookSortField>('updatedAt');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const { pageSize, setPageSize, listMode, setListMode } = usePersistedListPaging({
    listKey: APP_LIST_PREFERENCE_KEYS.workbooks,
    defaultPageSize: DEFAULT_GRID_PAGE_SIZE,
    defaultListMode: DEFAULT_GRID_LIST_MODE,
  });

  const sortedItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = query
      ? items.filter((item) => item.name.toLowerCase().includes(query))
      : items;
    return [...filtered].sort((left, right) => compareWorkbooks(left, right, sortBy, sortDirection));
  }, [items, search, sortBy, sortDirection]);

  const presentation = useGridListPresentation({
    items: sortedItems,
    pageSize,
    listMode,
    resetKeys: [search, sortBy, sortDirection],
  });

  const { listToolbarCollapsed, handleGridScroll } = useListPageToolbarScroll(presentation.handleScrollEnd);

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col bg-white font-sans" data-testid="workbooks-list">
      <div
        className={cn(
          `${PAGE_TOOLBAR_SINGLE_ROW_CLASS} justify-between gap-2 lg:gap-3`)}
      >
        <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
          <ToolbarSearchInput
            value={search}
            onChange={onSearchChange}
            placeholder={t('workbooks.list.searchPlaceholder')}
            ariaLabel={t('workbooks.list.searchAriaLabel')}
          />
          {allowSharing && onListScopeChange ? (
            <UiSegmentedControl
              ariaLabel={t('workbooks.list.scopeAriaLabel')}
              width="fit"
              className="shrink-0"
              items={[
                { id: 'mine', label: scopeLabel('workbooks.list.scope.mine', mineCount) },
                { id: 'shared', label: scopeLabel('workbooks.list.scope.shared', sharedCount) },
              ]}
              selectedKey={listScope}
              onSelectionChange={(key) => onListScopeChange(key === 'shared' ? 'shared' : 'mine')}
            />
          ) : null}
        </div>
        <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
          <ToolbarActionGroupWithRefresh
            onRefresh={onRefresh}
            isRefreshing={isRefreshing && !isLoading}
            actions={listScope === 'mine'
              ? [{
                id: 'create-workbook',
                label: t('actions.create'),
                icon: <Plus className="h-3.5 w-3.5" aria-hidden="true" />,
                intent: 'create',
                priority: 'always',
                onClick: onCreate,
                guideHint: t('workbooks.list.createHint'),
              }]
              : []}
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto" onScroll={handleGridScroll}>
        {isLoading ? (
          <div className="flex h-40 items-center justify-center text-sm font-normal text-slate-500">
            {t('workbooks.list.loading')}
          </div>
        ) : loadError ? (
          <QueryErrorPanel
            message={t('workbooks.list.loadFailed')}
            detail={loadError}
            onRetry={onRefresh}
            isRetrying={isRefreshing}
          />
        ) : sortedItems.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center gap-1 px-5 text-center">
            <p className="text-sm font-semibold text-slate-700">
              {search.trim()
                ? t('workbooks.list.noMatches')
                : listScope === 'shared' ? t('workbooks.list.emptyShared') : t('workbooks.list.empty')}
            </p>
            <p className="text-xs font-normal text-slate-500">
              {search.trim()
                ? t('workbooks.list.noMatchesHint')
                : listScope === 'shared'
                  ? t('workbooks.list.emptySharedHint')
                  : t('workbooks.list.emptyHint')}
            </p>
            {!search.trim() && listScope === 'mine' ? (
              <AppButton intent="create" size="sm" className="mt-2" onClick={onCreate}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {t('workbooks.list.emptyAction')}
              </AppButton>
            ) : null}
          </div>
        ) : (
          <DevelopmentCatalogCardGrid density="informational">
            {presentation.displayItems.map((item) => {
              const canManage = !allowSharing || (
                item.viewerRole !== 'can-view' && item.viewerRole !== 'can-edit'
              );
              const deleteAction = canManage ? (
                <DevelopmentCatalogIconAction
                  intent="delete"
                  aria-label={t('workbooks.list.deleteAria').replace('{name}', item.name)}
                  title={t('actions.delete')}
                  disabled={isDeleting}
                  onClick={(event) => {
                    event.stopPropagation();
                    onDelete(item);
                  }}
                >
                  <Trash2 className="h-3 w-3" />
                </DevelopmentCatalogIconAction>
              ) : null;
              const shareAction = allowSharing && canManage && onShare ? (
                <DevelopmentCatalogIconAction
                  intent="access"
                  aria-label={t('workbooks.list.shareAria').replace('{name}', item.name)}
                  title={t('workbooks.list.share')}
                  onClick={(event) => {
                    event.stopPropagation();
                    onShare(item);
                  }}
                >
                  <Share2 className="h-3 w-3" />
                </DevelopmentCatalogIconAction>
              ) : null;

              return (
              <DevelopmentCatalogCard key={item.id}>
                <DevelopmentCatalogCardHeader
                  title={item.name}
                  onTitleClick={() => onOpen(item.id)}
                  titleAction={!allowSharing ? deleteAction : undefined}
                  trailing={allowSharing ? (
                    <div className="flex items-center gap-1">
                      <span className={cn(
                        'rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide',
                        viewerRoleBadge(item).className,
                      )}
                      >
                        {t(viewerRoleBadge(item).labelKey)}
                      </span>
                      {deleteAction}
                    </div>
                  ) : undefined}
                />
                <div className="mt-auto flex items-end justify-between gap-2">
                  <WorkbookCatalogAuditFields item={item} />
                  {shareAction ? (
                    <div className="shrink-0 pb-0.5">
                      {shareAction}
                    </div>
                  ) : null}
                </div>
              </DevelopmentCatalogCard>
              );
            })}
          </DevelopmentCatalogCardGrid>
        )}
      </div>

      <GridPagingFooter
        totalCount={presentation.totalCount}
        safePage={presentation.safePage}
        pageSize={pageSize}
        onPageSizeChange={setPageSize}
        sortBy={sortBy}
        sortOptions={sortOptions}
        onSortByChange={(value) => setSortBy(value as WorkbookSortField)}
        sortDirection={sortDirection}
        onToggleSortDirection={() => {
          setSortDirection((current) => (current === 'asc' ? 'desc' : 'asc'));
        }}
        totalPages={presentation.totalPages}
        pageNumbers={presentation.pageNumbers}
        onPageChange={presentation.setPage}
        listMode={listMode}
        onListModeChange={setListMode}
        visibleInfiniteCount={presentation.visibleInfiniteCount}
      />
    </div>
  );
};
