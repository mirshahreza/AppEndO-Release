import React from 'react';
import { PageToolbarFeedbackSlot } from '../shell/registeredPageToolbarFeedback';

/**
 * Standard tail of `PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS` — feedback note + surface list.
 * Place before `ToolbarRefreshButton` (refresh stays last).
 */
export const ListPageToolbarActionsEnd: React.FC<{
  separatorBefore?: boolean;
}> = ({ separatorBefore = true }) => (
  <PageToolbarFeedbackSlot separatorBefore={separatorBefore} />
);