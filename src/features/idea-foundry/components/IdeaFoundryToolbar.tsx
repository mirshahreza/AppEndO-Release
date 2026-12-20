import React from 'react';
import { ArrowDownAZ, ArrowUpAZ, Plus } from 'lucide-react';
import {
  AppButton,
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_ACTION_SEPARATOR_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  ToolbarActionGroupWithRefresh,
  ToolbarFilterSelect,
  ToolbarSearchInput,
  UiSelect,
  ListPageToolbarFrame,
} from '../../../shared/ui';
import { ListPageToolbarScrollRoot } from '../../../shared/ui/list-page/listPageToolbarChrome';
import { pageGuideLocalProps } from '../../../shared/ui/shell/pageGuide/pageGuideChrome';
import { PAGE_GUIDE_EN } from '../../../core/culture/translations/pageGuideEn';
import { cn } from '../../../lib/utils';
import { useCultureT } from '../../../core/culture/CultureContext';
import {
  DEFAULT_IDEA_SORT,
  IDEA_IMPORTANCE_LABEL_KEYS,
  IDEA_IMPORTANCE_OPTIONS,
  IDEA_MATURITY_LABEL_KEYS,
  IDEA_MATURITY_OPTIONS,
  IDEA_SCALE_LABEL_KEYS,
  IDEA_SCALE_OPTIONS,
  IDEA_SORT_LABEL_KEYS,
  IDEA_SORT_OPTIONS,
  isIdeaSortField,
  type IdeaSortDirection,
  type IdeaSortField,
} from '../ideaFoundryCatalog';
import type { IdeaImportance, IdeaMaturity, IdeaScale } from '../../../shared/api/contracts/idea-foundry/types';

export type IdeaFoundryFilters = {
  searchQuery: string;
  maturity: string;
  importance: string;
  scale: string;
  sortBy: IdeaSortField;
  sortDirection: IdeaSortDirection;
};

type IdeaFoundryToolbarProps = {
  filters: IdeaFoundryFilters;
  onFiltersChange: (patch: Partial<IdeaFoundryFilters>) => void;
  onCreate: () => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  listToolbarCollapsed?: boolean;
};

export const IdeaFoundryToolbar: React.FC<IdeaFoundryToolbarProps> = ({
  filters,
  onFiltersChange,
  onCreate,
  onRefresh,
  isRefreshing,
  listToolbarCollapsed = false,
}) => {
  const t = useCultureT();
  return (
  <ListPageToolbarFrame>

    <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
      <ToolbarSearchInput
        value={filters.searchQuery}
        onChange={(searchQuery) => onFiltersChange({ searchQuery })}
        placeholder={t('ideaFoundry.toolbar.searchPlaceholder')}
        ariaLabel={t('ideaFoundry.toolbar.searchAriaLabel')}
      />
      <ToolbarFilterSelect
        value={filters.maturity}
        onChange={(maturity) => onFiltersChange({ maturity })}
        options={IDEA_MATURITY_OPTIONS.map((option) => ({ value: option.value, label: t(IDEA_MATURITY_LABEL_KEYS[option.value as IdeaMaturity]) }))}
        ariaLabel={t('ideaFoundry.filter.stage')}
        allLabel={t('ideaFoundry.filter.allStages')}
      />
      <ToolbarFilterSelect
        value={filters.importance}
        onChange={(importance) => onFiltersChange({ importance })}
        options={IDEA_IMPORTANCE_OPTIONS.map((option) => ({ value: option.value, label: t(IDEA_IMPORTANCE_LABEL_KEYS[option.value as IdeaImportance]) }))}
        ariaLabel={t('ideaFoundry.filter.importance')}
        allLabel={t('ideaFoundry.filter.allImportance')}
      />
      <ToolbarFilterSelect
        value={filters.scale}
        onChange={(scale) => onFiltersChange({ scale })}
        options={IDEA_SCALE_OPTIONS.map((option) => ({ value: option.value, label: t(IDEA_SCALE_LABEL_KEYS[option.value as IdeaScale]) }))}
        ariaLabel={t('ideaFoundry.filter.scale')}
        allLabel={t('ideaFoundry.filter.allScales')}
      />
    </div>
    <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
      <div className="flex min-w-0 shrink items-center gap-1 sm:shrink-0">
        <div
          className="min-w-[7.5rem] max-w-[12rem] shrink sm:min-w-[9rem] sm:shrink-0"
          {...pageGuideLocalProps(t('ideaFoundry.sort.label'), t('ideaFoundry.sort.hint'))}
        >
          <UiSelect
            size="sm"
            value={filters.sortBy}
            ariaLabel={t('ideaFoundry.sort.label')}
            className="shrink-0 font-medium text-slate-700"
            onChange={(event) => {
              const next = event.target.value;
              onFiltersChange({ sortBy: isIdeaSortField(next) ? next : DEFAULT_IDEA_SORT });
            }}
          >
            {IDEA_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t('ideaFoundry.sort.optionLabel').replace('{value}', t(IDEA_SORT_LABEL_KEYS[option.value]))}
              </option>
            ))}
          </UiSelect>
        </div>
        <AppButton
          intent="utility"
          size="icon-md"
          aria-label={t(filters.sortDirection === 'asc' ? 'ideaFoundry.sort.ascendingAriaLabel' : 'ideaFoundry.sort.descendingAriaLabel')}
          title={t(filters.sortDirection === 'asc' ? 'ideaFoundry.sort.ascending' : 'ideaFoundry.sort.descending')}
          onClick={() => onFiltersChange({
            sortDirection: filters.sortDirection === 'asc' ? 'desc' : 'asc',
          })}
        >
          {filters.sortDirection === 'asc'
            ? <ArrowUpAZ className="h-3.5 w-3.5" aria-hidden="true" />
            : <ArrowDownAZ className="h-3.5 w-3.5" aria-hidden="true" />}
        </AppButton>
      </div>
      <span className={PAGE_TOOLBAR_ACTION_SEPARATOR_CLASS} aria-hidden="true" />
      <ToolbarActionGroupWithRefresh
        onRefresh={onRefresh}
        isRefreshing={isRefreshing}
        actions={[
          {
            id: 'new-idea',
            label: t('ideaFoundry.toolbar.newIdea'),
            icon: <Plus className="h-3.5 w-3.5" aria-hidden="true" />,
            intent: 'create',
            priority: 'always',
            onClick: onCreate,
            guideHint: PAGE_GUIDE_EN['pageGuide.page.ideaFoundry.create.hint'],
          },
        ]}
      />
    </div>
  </ListPageToolbarFrame>
  );
};
