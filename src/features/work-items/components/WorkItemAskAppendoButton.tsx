import React from 'react';
import { Sparkles } from 'lucide-react';
import { AppButton } from '../../../shared/ui';
import { useCultureT } from '../../../core/culture/CultureContext';
import { launchEndoWithEntity } from '../../../shared/ui/shell/endoLaunch';
import { useEndoLaunchAvailable } from '../../../shared/ui/shell/useEndoLaunchAvailable';
import { buildWorkItemAskAppendoLaunch } from '../lib/workItemAskAppendoLaunch';

type WorkItemAskAppendoButtonProps = {
  workItemId: number;
  disabled?: boolean;
};

/**
 * "Ask AppEndO" on a Work Item (CACL, #331): opens the app-wide AppEndO panel in a new chat about
 * this item, with an editable prompt that is never sent on its own. Hidden when AppEndO chat is
 * not available to this viewer.
 */
export const WorkItemAskAppendoButton: React.FC<WorkItemAskAppendoButtonProps> = ({ workItemId, disabled = false }) => {
  const t = useCultureT();
  const available = useEndoLaunchAvailable();

  if (!available) return null;

  return (
    <AppButton
      type="button"
      size="sm"
      intent="secondary"
      disabled={disabled}
      data-testid="work-item-ask-appendo"
      onClick={() => {
        const descriptor = buildWorkItemAskAppendoLaunch(workItemId, t);
        if (descriptor) launchEndoWithEntity(descriptor);
      }}
    >
      <Sparkles className="h-3.5 w-3.5" aria-hidden />
      {t('shell.inbox.workItem.askAppendo.button')}
    </AppButton>
  );
};
