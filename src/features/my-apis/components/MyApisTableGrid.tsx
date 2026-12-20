import React, { useCallback, useMemo } from 'react';
import { useCultureT } from '../../../core/culture/CultureContext';
import {
  AppTableGrid,
  QueryErrorPanel,
} from '../../../shared/ui';
import { formatQueryError } from '../../../shared/api/client';
import type { MyApisPageModel } from '../hooks/useMyApisPage';
import type { AccessibleApiRouteItem } from '../../../shared/api/contracts/my-apis/types';
import { createMyApisGridColumns, myApisCardRowActions } from '../myApisGridColumns';
import { APP_LIST_PREFERENCE_KEYS } from '../../../shared/lib/listPreferenceKeys';

type MyApisTableGridProps = {
  page: MyApisPageModel;
};

export const MyApisTableGrid: React.FC<MyApisTableGridProps> = ({ page }) => {
  const t = useCultureT();
  const columns = useMemo(
    () => createMyApisGridColumns({ onOpenTest: page.openTestModal }, t),
    [page.openTestModal, t],
  );
  const getCardRowActions = useCallback(
    (row: unknown) => myApisCardRowActions(row as AccessibleApiRouteItem, { onOpenTest: page.openTestModal }, t),
    [page.openTestModal, t],
  );

  return (
    <AppTableGrid
      presentation="auto"
      persistListKey={APP_LIST_PREFERENCE_KEYS.myApis}
      size="sm"
      columns={columns}
      getCardRowActions={getCardRowActions}
      rows={page.filteredRoutes}
      getRowKey={(route) => `${route.id}:${route.method}:${route.path}`}
      onScroll={page.handleGridScroll}
      compact={{ tablet: { cardsPerRow: 2 } }}
      isLoading={page.routesQuery.isLoading}
      loadingMessage={t('myApis.list.loading')}
      errorContent={
        page.routesQuery.isError ? (
          <QueryErrorPanel
            message={t('myApis.list.loadFailed')}
            detail={formatQueryError(page.routesQuery.error, t('myApis.list.loadFailedDetail'))}
            onRetry={() => { void page.routesQuery.refetch(); }}
          />
        ) : undefined
      }
      isEmpty={!page.routesQuery.isLoading && !page.routesQuery.isError && page.filteredRoutes.length === 0}
      emptyMessage={t(page.searchInput.trim() ? 'myApis.list.noMatches' : 'myApis.list.empty')}
    />
  );
};
