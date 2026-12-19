import React from 'react';
import { MessageSquare } from 'lucide-react';
import type { FeedbackTicketDto } from '../../../shared/api/contracts/feedback/types';
import type { TranslationFn } from '../../../core/culture/TranslationRuntime';
import { AppButton, DirectionalText, MarkdownPreview } from '../../../shared/ui';
import { cn } from '../../../lib/utils';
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
  'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold',
  tone === 'slate' && 'bg-slate-100 text-slate-700',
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
  const messageCountLabel = t('feedback.pageComments.messageCount').replace('{count}', String(item.messageCount));
  const pageLabel = item.pageKey?.trim()
    ? resolveCultureLabel(t, navLabelKey(item.pageKey), item.pageKey)
    : null;

  return (
    <article
      className={cn(
        'w-full rounded-xl border border-slate-200/90 bg-gradient-to-b from-white to-slate-50/50',
        'px-4 py-3 shadow-sm transition-shadow hover:shadow-md',
      )}
    >
      <header className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1">
          <DirectionalText as="h3" text={item.title} className="text-base font-semibold text-slate-900" />
          <p className="text-xs text-slate-500">
            {t('feedback.pageComments.author').replace('{name}', author)}
            {' · '}
            {subjectLabel}
            {showPageKey && pageLabel ? ` · ${pageLabel}` : ''}
            {' · '}
            {formatFeedbackDateTime(item.submittedAt, locale)}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 sm:justify-end">
          {isOwn ? <span className={metaPillClass('emerald')}>{t('feedback.pageComments.yours')}</span> : null}
          <span className={metaPillClass('sky')}>{feedbackStatusLabel(t, item.status)}</span>
        </div>
      </header>

      {item.lastMessagePreview?.trim() ? (
        <div className="mt-3 rounded-lg border border-slate-200/80 bg-white p-3 shadow-xs">
          <MarkdownPreview
            content={item.lastMessagePreview}
            dir="auto"
            tone="user"
            contentClassName="text-sm leading-relaxed text-slate-800"
          />
        </div>
      ) : null}

      <footer className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FeedbackPageVoteButton ticket={item} t={t} canVote={canVote} busy={voteBusy} onToggle={onVote} />
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
            <MessageSquare className="h-3.5 w-3.5 text-slate-400" aria-hidden />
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
