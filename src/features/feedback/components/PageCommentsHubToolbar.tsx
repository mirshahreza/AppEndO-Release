import React from 'react';
import {
  ListPageToolbarFrame,
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  ToolbarActionGroupWithRefresh,
} from '../../../shared/ui';
import type { PageCommentsHubPageModel } from '../hooks/usePageCommentsHubPage';

type PageCommentsHubToolbarProps = {
  page: PageCommentsHubPageModel;
};

export const PageCommentsHubToolbar: React.FC<PageCommentsHubToolbarProps> = ({ page }) => (
  <ListPageToolbarFrame>
    <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
      <ToolbarActionGroupWithRefresh
        onRefresh={() => void page.load('refresh')}
        isRefreshing={page.refreshing}
      />
    </div>
  </ListPageToolbarFrame>
);