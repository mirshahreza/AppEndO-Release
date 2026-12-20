import React, { useMemo } from 'react';
import { Plus } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import {
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  ToolbarActionGroupWithRefresh,
  ToolbarSearchInput,
  ListPageToolbarFrame,
  type ToolbarActionItem,
} from '../../../shared/ui';

type RolesToolbarProps = {
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  onAddRole: () => void;
  onRefresh: () => void;
  isRefreshing: boolean;
};

export const RolesToolbar: React.FC<RolesToolbarProps> = ({
  searchInput,
  onSearchInputChange,
  onAddRole,
  onRefresh,
  isRefreshing,
}) => {
  const t = useOptionalCultureT();

  const addActions = useMemo<ToolbarActionItem[]>(
    () => [
      {
        id: 'add-role',
        label: t('roles.list.add'),
        icon: <Plus className="h-3.5 w-3.5" aria-hidden="true" />,
        intent: 'create',
        priority: 'always',
        onClick: onAddRole,
      },
    ],
    [onAddRole, t],
  );

  return (
    <ListPageToolbarFrame>
      <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
        <ToolbarSearchInput
          value={searchInput}
          onChange={onSearchInputChange}
          placeholder={t('roles.list.searchPlaceholder')}
          ariaLabel={t('roles.list.searchAria')}
        />
      </div>
      <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
        <ToolbarActionGroupWithRefresh
          actions={addActions}
          onRefresh={onRefresh}
          isRefreshing={isRefreshing}
        />
      </div>
    </ListPageToolbarFrame>
  );
};
