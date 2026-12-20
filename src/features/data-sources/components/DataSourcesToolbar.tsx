import React, { useState } from 'react';
import { useViewportTier } from '../../../shared/lib/useViewportTier';
import { isCompactChromeTier } from '../../../shared/lib/viewportTokens';
import { Plus, Wifi } from 'lucide-react';
import {
  AppButton,
  AppSplitButton,
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_ACTION_SEPARATOR_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  SplitButtonMenuItem,
  ToolbarActionGroupWithRefresh,
  ListPageToolbarFrame,
} from '../../../shared/ui';
import { ListPageToolbarScrollRoot } from '../../../shared/ui/list-page/listPageToolbarChrome';
import { cn } from '../../../lib/utils';
import { useCultureT } from '../../../core/culture/CultureContext';
import { pageGuideLocalProps } from '../../../shared/ui/shell/pageGuide/pageGuideChrome';
import { DataSourceType } from '../../../shared/api/contracts/data-sources/types';
import type { DataSourcesPageModel } from '../hooks/useDataSourcesPage';

type DataSourcesToolbarProps = {
  page: Pick<
    DataSourcesPageModel,
    | 'typeOptions'
    | 'testingAll'
    | 'loading'
    | 'items'
    | 'testConnectivityAll'
    | 'openCreateDialog'
    | 'refreshList'
    | 'isRetryingList'
    | 'listToolbarCollapsed'
  >;
};

export const DataSourcesToolbar: React.FC<DataSourcesToolbarProps> = ({ page }) => {
  const t = useCultureT();
  // ui-toolbar T1: icon-only Plus below lg, Plus + "New" from lg.
  const compactChrome = isCompactChromeTier(useViewportTier());
  const [isNewMenuOpen, setIsNewMenuOpen] = useState(false);

  return (
    <ListPageToolbarFrame>

      <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
        <span className="text-xs font-medium text-slate-600">
          {t(page.items.length === 1 ? 'dataSources.toolbar.countOne' : 'dataSources.toolbar.countMany')
            .replace('{count}', String(page.items.length))}
        </span>
      </div>
      <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
        <AppButton
          type="button"
          intent="utility"
          size="sm"
          onClick={page.testConnectivityAll}
          disabled={page.testingAll || page.loading || page.items.length === 0}
          {...pageGuideLocalProps(
            t('pageGuide.page.sources.testAll.title'),
            t('pageGuide.page.sources.testAll.hint'),
            18,
          )}
        >
          <Wifi className="h-3.5 w-3.5" />
          {t('dataSources.toolbar.testAll')}
        </AppButton>
        <span className={PAGE_TOOLBAR_ACTION_SEPARATOR_CLASS} aria-hidden="true" />
        <AppSplitButton
          intent="create"
          size="sm"
          icon={<Plus className="h-3.5 w-3.5" />}
          label={compactChrome ? undefined : t('actions.new')}
          isOpen={isNewMenuOpen}
          onOpenChange={setIsNewMenuOpen}
          triggerAriaLabel={t('dataSources.toolbar.createAria')}
          menuAriaLabel={t('dataSources.toolbar.typeMenuAria')}
          menuClassName="min-w-[190px]"
        >
          {page.typeOptions.map((type) => (
            <SplitButtonMenuItem
              key={type}
              onClick={() => {
                page.openCreateDialog(type as DataSourceType);
                setIsNewMenuOpen(false);
              }}
            >
              {type}
            </SplitButtonMenuItem>
          ))}
        </AppSplitButton>
        <ToolbarActionGroupWithRefresh
          onRefresh={() => { void page.refreshList(); }}
          isRefreshing={page.isRetryingList}
          actions={[]}
        />
      </div>
    </ListPageToolbarFrame>
  );
};

