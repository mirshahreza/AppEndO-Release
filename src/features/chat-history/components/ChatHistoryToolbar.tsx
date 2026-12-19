import React from 'react';
import { ChartColumn } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import {
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  ToolbarActionGroupWithRefresh,
  ToolbarSearchInput,
  ListPageToolbarFrame,
} from '../../../shared/ui';
import { ListPageToolbarScrollRoot } from '../../../shared/ui/list-page/listPageToolbarChrome';
import { cn } from '../../../lib/utils';

type ChatHistoryToolbarProps = {
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  listToolbarCollapsed?: boolean;
  onOpenProposalOutcomes: () => void;
};

export const ChatHistoryToolbar: React.FC<ChatHistoryToolbarProps> = ({
  searchInput,
  onSearchInputChange,
  onRefresh,
  isRefreshing,
  listToolbarCollapsed = false,
  onOpenProposalOutcomes,
}) => {
  const t = useCultureT();
  return (
  <ListPageToolbarFrame>

    <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
      <ToolbarSearchInput
        value={searchInput}
        onChange={onSearchInputChange}
        placeholder="title, user, model, id, message content"
        ariaLabel="Search chat history"
      />
    </div>
    <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
      <ToolbarActionGroupWithRefresh
        onRefresh={onRefresh}
        isRefreshing={isRefreshing}
        actions={[
          {
            id: 'proposal-outcomes',
            label: t('endo.proposalOutcomes.open'),
            icon: <ChartColumn className="h-3.5 w-3.5" aria-hidden="true" />,
            intent: 'utility',
            alwaysLabeled: true,
            onClick: onOpenProposalOutcomes,
          },
        ]}
      />
    </div>
  </ListPageToolbarFrame>
  );
};
