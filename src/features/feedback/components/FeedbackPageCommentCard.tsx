import React from 'react';
import { MessageSquare } from 'lucide-react';
import type { FeedbackTicketDto } from '../../../shared/api/contracts/feedback/types';
import type { TranslationFn } from '../../../core/culture/TranslationRuntime';
import { AppButton, DirectionalText, MarkdownPreview } from '../../../shared/ui';
import { cn } from '../../../lib/utils';
import {
  BORDER_DEFAULT_CLASS,
  BORDER_SUBTLE_CLASS,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
  TEXT_SUBTLE_CLASS,
} from '../../../shared/ui/neutralTones';
import { navLabelKey, resolveCultureLabel } from '../../../core/culture/cultureShellKeys';
import { resolveFeedbackSubjectLabel } from '../feedbackSubjectLabel';
import { feedbackStatusLabel, formatFeedbackDateTime } from '../feedbackDisplayLabels';
import { FeedbackPageVoteButton } from './FeedbackPageVoteButton';

type FeedbackPageCommentCardProps = {
  item: FeedbackTicketDto;
  t: TranslationFn;
  locale: string;
  isOwn: boolean;
  canVote: boolean;
  voteBusy: boolean;
  onVote: (voted: boolean) => void;
  onOpen: () => void;
  /** Cross-page hub: show which page this comment belongs to. */
  showPageKey?: boolean;
};

const metaPillClass = (tone: 'slate' | 'sky' | 'emerald') => cn(
  'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold',
  tone === 'slate' && cn('bg-slate-100', TEXT_DEFAULT_CLASS),
  tone === 'sky' && 'bg-sky-50 text-sky-800',
  tone === 'emerald' && 'bg-emerald-50 text-emerald-900',
);

/** One comment in the page comments list (#439): author, status, latest public message, +1. */
export const FeedbackPageCommentCard: React.FC<FeedbackPageCommentCardProps> = ({
  item,
  t,
  locale,
  isOwn,
  canVote,
  voteBusy,
  onVote,
  onOpen,
  showPageKey = false,
}) => {
  const author = item.submitterDisplayName?.trim() || t('feedback.pageComments.anonymous');
  const subjectLabel = resolveFeedbackSubjectLabel(t, item.subjectId, item.subjectLabel);
  const messageCountLabel = t('feedback.pageComments.messageCount').replace('{count}', item.messageCount.toLocaleString(locale));
  const pageLabel = item.pageKey?.trim()
    ? resolveCultureLabel(t, navLabelKey(item.pageKey), item.pageKey)
    : null;

  return (
    <article
      className={cn(
        'w-full rounded-xl border px-4 py-3',
        BORDER_DEFAULT_CLASS,
        SURFACE_BG_CLASS,
      )}
    >
      <header className={`flex flex-col gap-2 border-b pb-3 sm:flex-row sm:items-start sm:justify-between ${BORDER_SUBTLE_CLASS}`}>
        <div className="min-w-0 flex-1 space-y-1">
          <DirectionalText as="h3" text={item.title} className={`text-base font-semibold ${TEXT_STRONG_CLASS}`} />
          <p className={`text-xs ${TEXT_MUTED_CLASS}`}>
            <bdi>{t('feedback.pageComments.author').replace('{name}', `\u2068${author}\u2069`)}</bdi>
            {' · '}
            <bdi>{subjectLabel}</bdi>
            {showPageKey && pageLabel ? <>{' · '}<bdi>{pageLabel}</bdi></> : null}
            {' · '}
            <bdi>{formatFeedbackDateTime(item.submittedAt, locale)}</bdi>
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 sm:justify-end">
          {isOwn ? <span className={metaPillClass('emerald')}>{t('feedback.pageComments.yours')}</span> : null}
          <span className={metaPillClass('sky')}>{feedbackStatusLabel(t, item.status)}</span>
        </div>
      </header>

      {item.lastMessagePreview?.trim() ? (
        <div className="mt-3">
          <MarkdownPreview
            content={item.lastMessagePreview}
            dir="auto"
            tone="user"
            contentClassName={`text-sm leading-relaxed ${TEXT_STRONG_CLASS}`}
          />
        </div>
      ) : null}

      <footer className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FeedbackPageVoteButton ticket={item} t={t} canVote={canVote} busy={voteBusy} onToggle={onVote} />
          <span className={`inline-flex items-center gap-1 text-xs font-semibold ${TEXT_SECONDARY_CLASS}`}>
            <MessageSquare className={`h-3.5 w-3.5 ${TEXT_SUBTLE_CLASS}`} aria-hidden />
            {messageCountLabel}
          </span>
        </div>
        <AppButton type="button" intent="secondary" size="sm" onClick={onOpen}>
          {t('feedback.pageComments.open')}
        </AppButton>
      </footer>
    </article>
  );
};
