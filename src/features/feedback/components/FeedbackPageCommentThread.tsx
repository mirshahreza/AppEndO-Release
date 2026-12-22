import React, { useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import type { FeedbackMessageDto, FeedbackTicketDetailDto } from '../../../shared/api/contracts/feedback/types';
import type { TranslationFn } from '../../../core/culture/TranslationRuntime';
import { AppButton, DirectionalText, MarkdownPreview, UiTextarea } from '../../../shared/ui';
import { isFeedbackClosedStatus } from '../../../shared/lib/feedback/feedbackStatusTransitions';
import { cn } from '../../../lib/utils';
import { feedbackStatusLabel, formatFeedbackDateTime } from '../feedbackDisplayLabels';
import { FeedbackAttachmentBadge } from './FeedbackAttachmentBadge';
import { FeedbackPageVoteButton } from './FeedbackPageVoteButton';
import {
  BORDER_DEFAULT_CLASS,
  BORDER_SUBTLE_CLASS,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';

type FeedbackPageCommentThreadProps = {
  ticket: FeedbackTicketDetailDto;
  t: TranslationFn;
  locale: string;
  /** The viewer may submit feedback on this page (replies and votes). */
  canParticipate: boolean;
  isOwn: boolean;
  voteBusy: boolean;
  onVote: (voted: boolean) => void;
  onReply: (body: string) => Promise<boolean>;
};

const messageAuthor = (message: FeedbackMessageDto, t: TranslationFn): string => {
  if (message.kind === 'INTERNAL') return t('feedback.thread.internalNote');
  if (message.authorDisplayName?.trim()) return message.authorDisplayName.trim();
  if (message.kind === 'STAFF') return t('feedback.thread.staff');
  if (message.kind === 'COMMENT') return t('feedback.thread.commenter');
  return t('feedback.pageComments.anonymous');
};

/** A page comment with its replies and a reply box (#439). */
export const FeedbackPageCommentThread: React.FC<FeedbackPageCommentThreadProps> = ({
  ticket,
  t,
  locale,
  canParticipate,
  isOwn,
  voteBusy,
  onVote,
  onReply,
}) => {
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const closed = isFeedbackClosedStatus(ticket.status);

  const send = async () => {
    const body = reply.trim();
    if (!body) return;
    setSending(true);
    const sent = await onReply(body);
    setSending(false);
    if (sent) setReply('');
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <header className={`flex flex-col gap-2 border-b pb-3 sm:flex-row sm:items-start sm:justify-between ${BORDER_SUBTLE_CLASS}`}>
        <div className="min-w-0 flex-1 space-y-1">
          <DirectionalText as="h3" text={ticket.title} className={`text-base font-semibold ${TEXT_STRONG_CLASS}`} />
          <p className={`text-xs ${TEXT_MUTED_CLASS}`}>
            {t('feedback.pageComments.author').replace(
              '{name}',
              ticket.submitterDisplayName?.trim() || t('feedback.pageComments.anonymous'),
            )}
            {' · '}
            {feedbackStatusLabel(t, ticket.status)}
          </p>
        </div>
        <FeedbackPageVoteButton
          ticket={ticket}
          t={t}
          canVote={canParticipate && !isOwn && !closed}
          busy={voteBusy}
          onToggle={onVote}
        />
      </header>

      <ol className="min-h-0 flex-1 space-y-3 overflow-y-auto pe-1">
        {ticket.messages.map((message) => (
          <li
            key={message.id}
            className={cn(
              'rounded-lg border px-3 py-2 text-sm',
              message.kind === 'INTERNAL' && 'border-amber-200 bg-amber-50',
              message.kind === 'STAFF' && 'border-indigo-200 bg-indigo-50/60',
              (message.kind === 'SUBMITTER' || message.kind === 'COMMENT') && cn(BORDER_DEFAULT_CLASS, SURFACE_BG_CLASS),
            )}
          >
            <header className={`mb-1 flex items-center justify-between gap-2 text-xs ${TEXT_MUTED_CLASS}`}>
              <span className={`flex items-center gap-1.5 font-semibold ${TEXT_DEFAULT_CLASS}`}>
                <bdi>{messageAuthor(message, t)}</bdi>
                {message.kind === 'STAFF' ? (
                  <span className="rounded-full bg-indigo-100 px-1.5 py-0.5 text-xs font-semibold text-indigo-800">
                    {t('feedback.pageComments.staffBadge')}
                  </span>
                ) : null}
              </span>
              <time dateTime={message.createdAt}>{formatFeedbackDateTime(message.createdAt, locale)}</time>
            </header>
            {message.body.trim() ? (
              <MarkdownPreview content={message.body} dir="auto" tone="user" contentClassName={`text-sm ${TEXT_STRONG_CLASS}`} />
            ) : null}
            {message.attachments.length > 0 ? (
              <div className={`mt-2 flex flex-wrap gap-1.5 border-t pt-2 ${BORDER_DEFAULT_CLASS}`}>
                {message.attachments.map((file) => (
                  <FeedbackAttachmentBadge
                    key={file.id}
                    fileName={file.fileName}
                    href={`/api/feedback/attachments/${file.id}`}
                    tone={message.kind === 'INTERNAL' ? 'internal' : message.kind === 'STAFF' ? 'staff' : 'default'}
                  />
                ))}
              </div>
            ) : null}
          </li>
        ))}
      </ol>

      {closed ? (
        <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{t('feedback.pageComments.closed')}</p>
      ) : canParticipate ? (
        <div className={`border-t pt-3 ${BORDER_DEFAULT_CLASS}`}>
          <UiTextarea
            size="sm"
            rows={3}
            value={reply}
            disabled={sending}
            onChange={(event) => setReply(event.target.value)}
            placeholder={t('feedback.pageComments.replyPlaceholder')}
            ariaLabel={t('feedback.pageComments.replyPlaceholder')}
          />
          <div className="mt-2 flex justify-end">
            <AppButton
              type="button"
              intent="primary"
              size="sm"
              disabled={sending || !reply.trim()}
              onClick={() => void send()}
            >
              {sending
                ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                : <Send className="h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden />}
              {sending ? t('feedback.pageComments.sending') : t('feedback.pageComments.send')}
            </AppButton>
          </div>
        </div>
      ) : null}
    </div>
  );
};
