import React from 'react';
import { Sparkles } from 'lucide-react';
import { AppButton } from '../../../shared/ui';
import { useCultureT } from '../../../core/culture/CultureContext';
import type { FeedbackTicketDetailDto } from '../../../shared/api/contracts/feedback/types';
import { launchEndoWithEntity } from '../../../shared/ui/shell/endoLaunch';
import { useFeedbackTextToolsAvailable } from '../hooks/useFeedbackTextToolsAvailable';
import { buildFeedbackAskAppendoLaunch } from '../lib/feedbackAskAppendoLaunch';

type FeedbackAskAppendoButtonProps = {
  ticket: Pick<FeedbackTicketDetailDto, 'id' | 'pageKey'>;
  disabled?: boolean;
};

/**
 * "Ask AppEndO" on a ticket (#443, CACL #331): opens the app-wide AppEndO panel in a new chat
 * about this ticket, with an editable prompt that is never sent on its own. Inbox roles only,
 * and hidden when no AI model is configured (same gate as the text tools).
 */
export const FeedbackAskAppendoButton: React.FC<FeedbackAskAppendoButtonProps> = ({ ticket, disabled = false }) => {
  const t = useCultureT();
  const available = useFeedbackTextToolsAvailable(ticket.pageKey);

  if (!available) return null;

  return (
    <AppButton
      type="button"
      intent="utility"
      size="sm"
      disabled={disabled}
      data-testid="feedback-ask-appendo"
      onClick={() => {
        const descriptor = buildFeedbackAskAppendoLaunch(ticket.id, t);
        if (descriptor) launchEndoWithEntity(descriptor);
      }}
    >
      <Sparkles className="h-3.5 w-3.5" aria-hidden />
      {t('feedback.askAppendo.button')}
    </AppButton>
  );
};
