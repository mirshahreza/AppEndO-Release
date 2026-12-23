import * as React from 'react';
import { Component, Copy, Pencil, Plus, Tags, Trash2, Unplug } from 'lucide-react';
import {
  AppButton,
  AppSplitButton,
  SplitButtonMenuItem,
  BuiltInBadge,
  CatalogSystemTagBadge,
  DevelopmentCatalogCard,
  DevelopmentCatalogCardFooter,
  DevelopmentCatalogCardGrid,
  DevelopmentCatalogCardHeader,
  DevelopmentCatalogIconAction,
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  ToolbarFilterSelect,
  ToolbarBuiltInFilter,
  ToolbarActionGroupWithRefresh,
  ToolbarSearchInput,
  GridPagingFooter,
  useGridListPresentation,
  ListPageToolbarFrame,
} from '../../../shared/ui';
import { ListPageToolbarScrollRoot } from '../../../shared/ui/list-page/listPageToolbarChrome';
import { useListPageToolbarScroll } from '../../../shared/lib/useListPageToolbarScroll';
import { cn } from '../../../lib/utils';
import { useCultureT } from '../../../core/culture/CultureContext';
import type { DesignerVersionSummary } from '../../../shared/api/queries/component-designer';
import { useComponentUsageCatalogQuery } from '../../../shared/api/queries/component-usage';
import type { ComponentUsageCatalogEntry } from '../../../shared/api/contracts/component-usage/catalog';
import { isComponentUsageActiveInWindow } from '../../../shared/lib/componentUsageWindowHits';
import { TYPE_CAPTION_CLASS } from '../../../shared/ui/typographyRoles';
import { NEUTRAL_BADGE_TONE_CLASS } from '../../../shared/ui/neutralTones';
import { CATALOG_CREATE_KINDS, type CatalogCreateKind } from './create-wizard/catalogCreateKinds';
import {
  CATALOG_KIND_FILTER_OPTIONS,
  CATALOG_TAG_BUILTIN,
  catalogSystemTags,
} from '../../../domain/component-designer/layout-presets/catalogSystemTags';

type ComponentSortField =
  | 'name'
  | 'createdAt'
  | 'updatedAt'
  | 'createdBy'
  | 'updatedBy'
  | 'lastUsed'
  | 'hits90d';
type SortDirection = 'asc' | 'desc';
type CatalogUsageFilter = 'all' | 'active' | 'stale';

const CATALOG_STALE_WINDOW_DAYS = 90;

/** Locked catalog page size — no page-size or paging/infinite switch in this footer. */
const CATALOG_PAGE_SIZE = 1000;

const SORT_OPTION_KEYS: Array<{ value: ComponentSortField; labelKey: string }> = [
  { value: 'name', labelKey: 'designer.catalog.sort.name' },
  { value: 'createdAt', labelKey: 'designer.catalog.sort.createdAt' },
  { value: 'updatedAt', labelKey: 'designer.catalog.sort.updatedAt' },
  { value: 'lastUsed', labelKey: 'designer.catalog.sort.lastUsed' },
  { value: 'hits90d', labelKey: 'designer.catalog.sort.hits90d' },
  { value: 'createdBy', labelKey: 'designer.catalog.sort.createdBy' },
  { value: 'updatedBy', labelKey: 'designer.catalog.sort.updatedBy' },
];

const CATALOG_USAGE_FILTER_OPTION_KEYS: Array<{ value: Exclude<CatalogUsageFilter, 'all'>; labelKey: string }> = [
  { value: 'active', labelKey: 'designer.catalog.usage.active' },
  { value: 'stale', labelKey: 'designer.catalog.usage.stale' },
];

const CATALOG_TAG_LABEL_KEYS: Record<string, string> = {
  builtin: 'grid.filter.builtIn',
  custom: 'grid.badge.custom',
  shell: 'designer.catalog.kind.shell',
  template: 'designer.catalog.kind.template',
};

const CATALOG_CREATE_KIND_LABEL_KEYS: Record<string, string> = {
  'crud-set': 'designer.catalog.create.crudSet',
  templates: 'designer.catalog.create.templates',
};

const formatUsageLastHit = (value: string | null | undefined): string => {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toISOString().slice(0, 10);
};

const buildUsageByComponentName = (
  entries: ComponentUsageCatalogEntry[] | undefined,
): Map<string, ComponentUsageCatalogEntry> => {
  const map = new Map<string, ComponentUsageCatalogEntry>();
  for (const entry of entries ?? []) {
    map.set(entry.componentName, entry);
  }
  return map;
};

const formatCatalogDate = (value?: string): string => {
  const trimmed = value?.trim() ?? '';
  return trimmed ? trimmed.slice(0, 10) : '—';
};

/** Footer badge matches Server Functions: BuiltIn wins; otherwise the type (custom / shell / template). */
const catalogFooterBadgeTag = (draft: DesignerVersionSummary): string => {
  if (draft.isBuiltIn && !draft.isPackageComponent) {
    return CATALOG_TAG_BUILTIN;
  }
  const tags = catalogSystemTags(draft).filter((tag) => tag !== CATALOG_TAG_BUILTIN);
  return tags[0] ?? 'custom';
};

const compareDrafts = (
  left: DesignerVersionSummary,
  right: DesignerVersionSummary,
  sortBy: ComponentSortField,
  sortDirection: SortDirection,
  usageByName: Map<string, ComponentUsageCatalogEntry>,
): number => {
  let result = 0;

  if (sortBy === 'name') {
    result = (left.name ?? '').localeCompare(right.name ?? '', undefined, { sensitivity: 'base' });
  } else if (sortBy === 'createdBy' || sortBy === 'updatedBy') {
    const leftValue = (left[sortBy] ?? '').trim();
    const rightValue = (right[sortBy] ?? '').trim();
    result = leftValue.localeCompare(rightValue, undefined, { sensitivity: 'base' });
  } else if (sortBy === 'lastUsed') {
    const leftAt = usageByName.get(left.name)?.lastHitAt ?? '';
    const rightAt = usageByName.get(right.name)?.lastHitAt ?? '';
    result = leftAt.localeCompare(rightAt);
  } else if (sortBy === 'hits90d') {
    const leftHits = usageByName.get(left.name)?.hits90d ?? 0;
    const rightHits = usageByName.get(right.name)?.hits90d ?? 0;
    result = leftHits - rightHits;
  } else {
    result = (left[sortBy] ?? '').localeCompare(right[sortBy] ?? '');
  }

  return sortDirection === 'asc' ? result : -result;
};

const CatalogDraftCard: React.FC<{
  draft: DesignerVersionSummary;
  usage?: ComponentUsageCatalogEntry;
  isActive: boolean;
  isLoading: boolean;
  isComponentActionBusy: boolean;
  onOpenLiveDesigner?: (draftId: string) => void;
  onEditComponent: (draftId: string) => void;
  onEditComponentTags: (draftId: string) => void;
  onDuplicateComponent: (draftId: string) => void;
  onDeleteComponent: (draftId: string) => void;
}> = ({
  draft,
  usage,
  isActive,
  isLoading,
  isComponentActionBusy,
  onOpenLiveDesigner,
  onEditComponent,
  onEditComponentTags,
  onDuplicateComponent,
  onDeleteComponent,
}) => {
  const t = useCultureT();
  const isBuiltIn = Boolean(draft.isBuiltIn);
  const isPackageComponent = Boolean(draft.isPackageComponent);
  const canDelete = !isBuiltIn && !isPackageComponent;
  const canRename = !isPackageComponent;
  const canDuplicate = !isPackageComponent;
  const footerBadgeTag = catalogFooterBadgeTag(draft);
  const hits90d = usage?.hits90d ?? 0;
  const lastUsedLabel = formatUsageLastHit(usage?.lastHitAt ?? null);
  const isStale = !isComponentUsageActiveInWindow(usage?.lastHitAt, CATALOG_STALE_WINDOW_DAYS);
  const handleTitleClick = isLoading || !onOpenLiveDesigner
    ? undefined
    : () => {
        onOpenLiveDesigner(draft.id);
      };

  return (
    <DevelopmentCatalogCard isActive={isActive} isLoading={isLoading}>
      <DevelopmentCatalogCardHeader
        title={isLoading ? t('designer.catalog.loadingOne') : draft.name}
        onTitleClick={handleTitleClick}
        trailing={!isLoading && isStale && usage?.lastHitAt ? (
          <span className={cn('shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold', NEUTRAL_BADGE_TONE_CLASS)}>
            {t('designer.catalog.usage.stale')}
          </span>
        ) : null}
        titleAction={canDelete ? (
          <DevelopmentCatalogIconAction
            intent="delete"
            aria-label={t('designer.catalog.action.deleteNamed').replace('{name}', draft.name)}
            title={t('actions.delete')}
            disabled={isComponentActionBusy || isLoading}
            onClick={(event) => {
              event.stopPropagation();
              onDeleteComponent(draft.id);
            }}
          >
            <Trash2 className="h-3 w-3" />
          </DevelopmentCatalogIconAction>
        ) : null}
      />

      {!isLoading ? (
        <p className={cn(TYPE_CAPTION_CLASS, 'mt-1 min-w-0 truncate text-slate-500')} title={t('designer.catalog.lastUsed').replace('{date}', lastUsedLabel)}>
          {usage?.lastHitAt
            ? t('designer.catalog.usageLine').replace('{date}', lastUsedLabel).replace('{hits}', String(hits90d))
            : t('designer.catalog.neverUsed')}
        </p>
      ) : null}

      <div className="mt-auto">
        <DevelopmentCatalogCardFooter
          date={t('designer.catalog.updatedOn').replace('{date}', formatCatalogDate(draft.updatedAt))}
          badge={
            footerBadgeTag === CATALOG_TAG_BUILTIN ? (
              <BuiltInBadge data-testid={`catalog-type-badge-${footerBadgeTag}`}>
                {t('grid.filter.builtIn')}
              </BuiltInBadge>
            ) : (
              <CatalogSystemTagBadge
                tag={footerBadgeTag}
                data-testid={`catalog-type-badge-${footerBadgeTag}`}
              >
                {CATALOG_TAG_LABEL_KEYS[footerBadgeTag] ? t(CATALOG_TAG_LABEL_KEYS[footerBadgeTag]) : footerBadgeTag}
              </CatalogSystemTagBadge>
            )
          }
        >
          {canRename || canDuplicate ? (
            <>
              {canRename ? (
                <DevelopmentCatalogIconAction
                  intent="duplicate"
                  aria-label={t('designer.catalog.action.renameNamed').replace('{name}', draft.name)}
                  title={t('serverFunctions.list.action.rename')}
                  disabled={isComponentActionBusy || isLoading}
                  onClick={(event) => {
                    event.stopPropagation();
                    onEditComponent(draft.id);
                  }}
                >
                  <Pencil className="h-3 w-3" />
                </DevelopmentCatalogIconAction>
              ) : null}
              {canRename ? (
                <DevelopmentCatalogIconAction
                  intent="settings"
                  aria-label={t('designer.catalog.action.tagsNamed').replace('{name}', draft.name)}
                  title={t('serverFunctions.list.column.tags')}
                  disabled={isComponentActionBusy || isLoading}
                  onClick={(event) => {
                    event.stopPropagation();
                    onEditComponentTags(draft.id);
                  }}
                >
                  <Tags className="h-3 w-3" />
                </DevelopmentCatalogIconAction>
              ) : null}
              {canDuplicate ? (
                <DevelopmentCatalogIconAction
                  intent="duplicate"
                  aria-label={t('designer.catalog.action.duplicateNamed').replace('{name}', draft.name)}
                  title={t('serverFunctions.list.action.duplicate')}
                  disabled={isComponentActionBusy || isLoading}
                  onClick={(event) => {
                    event.stopPropagation();
                    onDuplicateComponent(draft.id);
                  }}
                >
                  <Copy className="h-3 w-3" />
                </DevelopmentCatalogIconAction>
              ) : null}
            </>
          ) : null}
        </DevelopmentCatalogCardFooter>
      </div>
    </DevelopmentCatalogCard>
  );
};

const CatalogCardGrid: React.FC<{
  drafts: DesignerVersionSummary[];
  usageByName: Map<string, ComponentUsageCatalogEntry>;
  activeDraftId: string | null;
  loadingComponentId: string | null;
  isComponentActionBusy: boolean;
  onOpenLiveDesigner?: (draftId: string) => void;
  onEditComponent: (draftId: string) => void;
  onEditComponentTags: (draftId: string) => void;
  onDuplicateComponent: (draftId: string) => void;
  onDeleteComponent: (draftId: string) => void;
}> = ({
  drafts,
  usageByName,
  activeDraftId,
  loadingComponentId,
  isComponentActionBusy,
  onOpenLiveDesigner,
  onEditComponent,
  onEditComponentTags,
  onDuplicateComponent,
  onDeleteComponent,
}) => (
  <DevelopmentCatalogCardGrid>
    {drafts.map((draft) => (
      <CatalogDraftCard
        key={draft.id}
        draft={draft}
        usage={usageByName.get(draft.name)}
        isActive={draft.id === activeDraftId}
        isLoading={loadingComponentId === draft.id}
        isComponentActionBusy={isComponentActionBusy}
        onOpenLiveDesigner={onOpenLiveDesigner}
        onEditComponent={onEditComponent}
        onEditComponentTags={onEditComponentTags}
        onDuplicateComponent={onDuplicateComponent}
        onDeleteComponent={onDeleteComponent}
      />
    ))}
  </DevelopmentCatalogCardGrid>
);

type DesignerPaletteSidebarProps = {
  layout?: 'page' | 'sidebar';
  paletteSearch: string;
  onPaletteSearchChange: (value: string) => void;
  onOpenCreate: (kind: CatalogCreateKind) => void;
  onRefreshComponents: () => void;
  catalogKindFilter: string;
  onCatalogKindFilterChange: (value: string) => void;
  catalogBuiltInFilter?: string;
  onCatalogBuiltInFilterChange?: (value: string) => void;
  onEditComponent: (draftId: string) => void;
  onEditComponentTags: (draftId: string) => void;
  onDuplicateComponent: (draftId: string) => void;
  onDeleteComponent: (draftId: string) => void;
  isComponentActionBusy: boolean;
  isDraftsLoading: boolean;
  groups: Record<string, DesignerVersionSummary[]>;
  activeDraftId: string | null;
  loadingComponentId: string | null;
  onOpenLiveDesigner?: (draftId: string) => void;
  onOpenUnusedComponents?: () => void;
  onOpenBaseComponents?: () => void;
};

export const DesignerPaletteSidebar: React.FC<DesignerPaletteSidebarProps> = ({
  paletteSearch,
  onPaletteSearchChange,
  onOpenCreate,
  onRefreshComponents,
  catalogKindFilter,
  onCatalogKindFilterChange,
  catalogBuiltInFilter = '',
  onCatalogBuiltInFilterChange,
  onEditComponent,
  onEditComponentTags,
  onDuplicateComponent,
  onDeleteComponent,
  isComponentActionBusy,
  isDraftsLoading,
  groups,
  activeDraftId,
  loadingComponentId,
  onOpenLiveDesigner,
  onOpenUnusedComponents,
  onOpenBaseComponents,
}) => {
  const t = useCultureT();
  const [sortBy, setSortBy] = React.useState<ComponentSortField>('updatedAt');
  const [sortDirection, setSortDirection] = React.useState<SortDirection>('desc');
  const [catalogUsageFilter, setCatalogUsageFilter] = React.useState<CatalogUsageFilter>('all');
  const [isCreateMenuOpen, setIsCreateMenuOpen] = React.useState(false);

  const usageCatalogQuery = useComponentUsageCatalogQuery('designer');
  const usageByName = React.useMemo(
    () => buildUsageByComponentName(usageCatalogQuery.data),
    [usageCatalogQuery.data],
  );

  const sortedItems = React.useMemo(() => {
    let items = Object.values(groups).flat();
    if (catalogUsageFilter === 'active') {
      items = items.filter((draft) => isComponentUsageActiveInWindow(
        usageByName.get(draft.name)?.lastHitAt,
        CATALOG_STALE_WINDOW_DAYS,
      ));
    } else if (catalogUsageFilter === 'stale') {
      items = items.filter((draft) => !isComponentUsageActiveInWindow(
        usageByName.get(draft.name)?.lastHitAt,
        CATALOG_STALE_WINDOW_DAYS,
      ));
    }
    const compare = (left: DesignerVersionSummary, right: DesignerVersionSummary) => (
      compareDrafts(left, right, sortBy, sortDirection, usageByName)
    );
    return [...items].sort(compare);
  }, [groups, sortBy, sortDirection, catalogUsageFilter, usageByName]);

  const presentation = useGridListPresentation({
    items: sortedItems,
    pageSize: CATALOG_PAGE_SIZE,
    listMode: 'paging',
    resetKeys: [
      paletteSearch,
      catalogKindFilter,
      catalogBuiltInFilter,
      catalogUsageFilter,
      sortBy,
      sortDirection,
    ],
  });

  const { listToolbarCollapsed, handleGridScroll } = useListPageToolbarScroll(presentation.handleScrollEnd);

  const toggleSortDirection = () => {
    setSortDirection((current) => (current === 'asc' ? 'desc' : 'asc'));
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-white font-sans">
      <ListPageToolbarFrame>

        <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
          <ToolbarSearchInput
            value={paletteSearch}
            onChange={onPaletteSearchChange}
            placeholder={t('designer.catalog.searchPlaceholder')}
            ariaLabel={t('designer.catalog.searchAriaLabel')}
          />
          <ToolbarFilterSelect
            value={catalogKindFilter}
            onChange={onCatalogKindFilterChange}
            ariaLabel={t('designer.catalog.kind.label')}
            allLabel={t('designer.catalog.all')}
            hint={t('designer.catalog.kind.hint')}
            options={CATALOG_KIND_FILTER_OPTIONS.map((option) => ({
              value: option.value,
              label: CATALOG_TAG_LABEL_KEYS[option.value] ? t(CATALOG_TAG_LABEL_KEYS[option.value]) : option.label,
            }))}
          />
          <ToolbarBuiltInFilter
            value={catalogBuiltInFilter}
            onChange={onCatalogBuiltInFilterChange ?? (() => undefined)}
          />
          <ToolbarFilterSelect
            value={catalogUsageFilter === 'all' ? '' : catalogUsageFilter}
            onChange={(value) => {
              setCatalogUsageFilter((value === 'active' || value === 'stale' ? value : 'all'));
            }}
            ariaLabel={t('designer.catalog.usage.label')}
            allLabel={t('designer.catalog.all')}
            hint={t('designer.catalog.usage.hint')}
            options={CATALOG_USAGE_FILTER_OPTION_KEYS.map(
              (option) => ({ value: option.value, label: t(option.labelKey) }),
            )}
          />
        </div>
        <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
          <ToolbarActionGroupWithRefresh
            onRefresh={() => {
              onRefreshComponents();
              void usageCatalogQuery.refetch();
            }}
            isRefreshing={isDraftsLoading || usageCatalogQuery.isFetching}
            actions={[
              ...(onOpenBaseComponents
                ? [{
                  id: 'open-base-components',
                  label: t('nav.base-components'),
                  icon: <Component className="h-3.5 w-3.5" aria-hidden="true" />,
                  intent: 'secondary' as const,
                  onClick: onOpenBaseComponents,
                }]
                : []),
              ...(onOpenUnusedComponents
                ? [{
                  id: 'unused-components',
                  label: t('designer.catalog.findUnused'),
                  icon: <Unplug className="h-3.5 w-3.5" aria-hidden="true" />,
                  intent: 'secondary' as const,
                  onClick: onOpenUnusedComponents,
                }]
                : []),
            ]}
          />
          <span className="inline-flex" data-testid="catalog-create">
            <AppSplitButton
              intent="create"
              size="sm"
              icon={<Plus className="h-3.5 w-3.5" />}
              label={t('actions.create')}
              isOpen={isCreateMenuOpen}
              onOpenChange={setIsCreateMenuOpen}
              triggerAriaLabel={t('designer.catalog.create.triggerAriaLabel')}
              menuAriaLabel={t('designer.catalog.create.menuAriaLabel')}
              menuClassName="min-w-[16rem]"
            >
              {CATALOG_CREATE_KINDS.map((option) => {
                const Icon = option.icon;
                return (
                  <SplitButtonMenuItem
                    key={option.value}
                    icon={<Icon className="h-3.5 w-3.5 shrink-0" />}
                    data-testid={`catalog-create-${option.value}`}
                    onClick={() => {
                      setIsCreateMenuOpen(false);
                      onOpenCreate(option.value);
                    }}
                  >
                    {CATALOG_CREATE_KIND_LABEL_KEYS[option.value] ? t(CATALOG_CREATE_KIND_LABEL_KEYS[option.value]) : option.title}
                  </SplitButtonMenuItem>
                );
              })}
            </AppSplitButton>
          </span>
        </div>
      </ListPageToolbarFrame>

      <div className="min-h-0 flex-1 overflow-auto" onScroll={handleGridScroll}>
        {isDraftsLoading ? (
          <div className="flex h-40 items-center justify-center text-sm text-slate-500">
            {t('designer.catalog.loading')}
          </div>
        ) : sortedItems.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center gap-1 px-5 text-center">
            <p className="text-sm text-slate-500">
              {t('designer.catalog.empty.title')}
            </p>
            <p className="text-xs font-medium text-slate-500">
              {t('designer.catalog.empty.hint')}
            </p>
          </div>
        ) : (
          <CatalogCardGrid
            drafts={presentation.displayItems}
            usageByName={usageByName}
            activeDraftId={activeDraftId}
            loadingComponentId={loadingComponentId}
            isComponentActionBusy={isComponentActionBusy}
            onOpenLiveDesigner={onOpenLiveDesigner}
            onEditComponent={onEditComponent}
            onEditComponentTags={onEditComponentTags}
            onDuplicateComponent={onDuplicateComponent}
            onDeleteComponent={onDeleteComponent}
          />
        )}
      </div>

      <GridPagingFooter
        totalCount={presentation.totalCount}
        safePage={presentation.safePage}
        pageSize={CATALOG_PAGE_SIZE}
        onPageSizeChange={() => undefined}
        showPageSizeControls={false}
        sortBy={sortBy}
        sortOptions={SORT_OPTION_KEYS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
        onSortByChange={setSortBy}
        sortDirection={sortDirection}
        onToggleSortDirection={toggleSortDirection}
        totalPages={presentation.totalPages}
        pageNumbers={presentation.pageNumbers}
        onPageChange={presentation.setPage}
      />
    </div>
  );
};
