import React from 'react';
import type { ToolbarActionItem } from '../../../shared/ui';
import type { PersonalInboxKindFilter } from '../../../shared/api/contracts/personal-inbox/types';
import type { PersonalInboxListUiFilters } from '../lib/personalInboxSearchParams';
import { PersonalInboxWorkspace } from './PersonalInboxWorkspace';

type PersonalInboxPageProps = {
  initialKind?: PersonalInboxKindFilter;
  initialFolder?: string;
  initialListUiFilters?: PersonalInboxListUiFilters;
  /** Primary compose action, supplied by the route (it owns the compose dialog). */
  composeToolbarAction?: ToolbarActionItem | null;
};

/** Unified personal inbox — `/studio/my-inbox` when no work-item detail deep link. */
export const PersonalInboxPage: React.FC<PersonalInboxPageProps> = ({
  initialKind = 'all',
  initialFolder = '',
  initialListUiFilters,
  composeToolbarAction = null,
}) => (
  <PersonalInboxWorkspace
    initialKind={initialKind}
    initialFolder={initialFolder}
    initialListUiFilters={initialListUiFilters}
    composeToolbarAction={composeToolbarAction}
  />
);
