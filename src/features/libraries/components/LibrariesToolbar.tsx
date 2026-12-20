import React from 'react';
import { Plus } from 'lucide-react';
import {
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  ToolbarActionGroupWithRefresh,
  ToolbarBuiltInFilter,
  ToolbarSearchInput,
  ListPageToolbarFrame,
} from '../../../shared/ui';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';

type LibrariesToolbarProps = {
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  builtInFilter: string;
  onBuiltInFilterChange: (value: string) => void;
  onInstall: () => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  listToolbarCollapsed?: boolean;
};

export const LibrariesToolbar: React.FC<LibrariesToolbarProps> = ({
  searchInput,
  onSearchInputChange,
  builtInFilter,
  onBuiltInFilterChange,
  onInstall,
  onRefresh,
  isRefreshing,
}) => {
  const t = useOptionalCultureT();
  return (
  <ListPageToolbarFrame>

    <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
      <ToolbarSearchInput
        value={searchInput}
        onChange={onSearchInputChange}
        placeholder={t('libraries.list.searchPlaceholder')}
        ariaLabel={t('libraries.list.searchAria')}
      />
      <ToolbarBuiltInFilter
        value={builtInFilter}
        onChange={onBuiltInFilterChange}
      />
    </div>
    <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
      <ToolbarActionGroupWithRefresh
        onRefresh={onRefresh}
        isRefreshing={isRefreshing}
        actions={[
          {
            id: 'install-library',
            label: t('actions.install'),
            icon: <Plus className="h-3.5 w-3.5" aria-hidden="true" />,
            intent: 'create',
            priority: 'always',
            onClick: onInstall,
          },
        ]}
      />
    </div>
  </ListPageToolbarFrame>
  );
};
