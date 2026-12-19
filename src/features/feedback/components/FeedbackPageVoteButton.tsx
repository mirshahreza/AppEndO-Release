import React from 'react';
import { ThumbsUp } from 'lucide-react';
import type { FeedbackTicketDto } from '../../../shared/api/contracts/feedback/types';
import type { TranslationFn } from '../../../core/culture/TranslationRuntime';
import { AppButton } from '../../../shared/ui';

type FeedbackPageVoteButtonProps = {
  ticket: FeedbackTicketDto;
  t: TranslationFn;
  /** False for the viewer's own comment, a closed ticket, or a viewer who cannot take part. */
  canVote: boolean;
  busy: boolean;
  onToggle: (voted: boolean) => void;
};

/** +1 on a page comment (#439); the count shows even when the viewer cannot vote. */
export const FeedbackPageVoteButton: React.FC<FeedbackPageVoteButtonProps> = ({
  ticket,
  t,
  canVote,
  busy,
  onToggle,
}) => {
  const voted = ticket.viewerHasVoted;
  const label = voted ? t('feedback.pageComments.unvoteAria') : t('feedback.pageComments.voteAria');
  return (
    <AppButton
      type="button"
      size="sm"
      intent={voted ? 'toggle-on' : 'toggle-off'}
      aria-pressed={voted}
      aria-label={label}
      title={label}
      disabled={!canVote || busy}
      onClick={() => onToggle(!voted)}
    >
      <ThumbsUp className="h-3.5 w-3.5" aria-hidden />
      <span className="tabular-nums">{ticket.voteCount}</span>
    </AppButton>
  );
};
