import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, MessageSquare, X } from 'lucide-react';
import { AppButton, CreateEditModalShell, QueryErrorPanel, WorkspaceBackIcon } from '../../../shared/ui';
import { DIALOG_NESTED_BACKDROP_Z_CLASS } from '../../../shared/ui/surfaceClasses';
import { feedbackApi } from '../../../shared/feedback/feedbackApi';
import type { FeedbackTicketDetailDto, FeedbackTicketDto } from '../../../shared/api/contracts/feedback/types';
import { isFeedbackClosedStatus } from '../../../shared/lib/feedback/feedbackStatusTransitions';
import { useCulture, useCultureT } from '../../../core/culture/CultureContext';
import { useAuth } from '../../../contexts/AuthContext';
import { useFeedbackAccess } from '../hooks/useFeedbackAccess';
import { FeedbackPageCommentCard } from './FeedbackPageCommentCard';
import { FeedbackPageCommentThread } from './FeedbackPageCommentThread';
import { cn } from '../../../lib/utils';
import {
  TEXT_MUTED_CLASS,
} from '../../../shared/ui/neutralTones';

type FeedbackPageCommentsDialogProps = {
  open: boolean;
  onClose: () => void;
  pageKey: string;
  /** Narrows the list to one modal or panel of the page. */
  surfaceKey?: string | null;
};

/**
 * "Comments on this page" (#439): every comment of the page, its modals and panels included,
 * for anyone who may open the page. Viewers vote (+1) and reply; the submitter's own replies
 * stay SUBMITTER messages.
 */
export const FeedbackPageCommentsDialog: React.FC<FeedbackPageCommentsDialogProps> = ({
  open,
  onClose,
  pageKey,
  surfaceKey,
}) => {
  const t = useCultureT();
  const culture = useCulture();
  const { currentUser } = useAuth();
  const access = useFeedbackAccess(pageKey);
  const [items, setItems] = useState<FeedbackTicketDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selected, setSelected] = useState<FeedbackTicketDetailDto | null>(null);
  const [voteBusyId, setVoteBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await feedbackApi.listPageComments({ pageKey, surfaceKey: surfaceKey ?? undefined });
      setItems(result.items);
    } catch {
      setError(t('feedback.pageComments.loadError'));
    } finally {
      setLoading(false);
    }
  }, [pageKey, surfaceKey, t]);

  useEffect(() => {
    if (open) void load();
  }, [load, open]);

  const isOwn = (ticket: FeedbackTicketDto) => (
    currentUser != null && ticket.submitterUserId === currentUser.id
  );
  const canVote = (ticket: FeedbackTicketDto) => (
    access.canSubmit && !isOwn(ticket) && !isFeedbackClosedStatus(ticket.status)
  );

  /** Keeps the list row in step with a ticket the server just returned. */
  const applyTicket = (ticket: FeedbackTicketDetailDto) => {
    setItems((current) => current.map((item) => (
      item.id === ticket.id
        ? { ...item, voteCount: ticket.voteCount, viewerHasVoted: ticket.viewerHasVoted, messageCount: ticket.messageCount }
        : item
    )));
    setSelected((current) => (current?.id === ticket.id ? ticket : current));
  };

  const vote = async (id: string, voted: boolean) => {
    setVoteBusyId(id);
    setActionError(null);
    try {
      applyTicket((await feedbackApi.setPageVote(id, voted)).ticket);
    } catch {
      setActionError(t('feedback.pageComments.voteError'));
    } finally {
      setVoteBusyId(null);
    }
  };

  const openThread = async (id: string) => {
    setActionError(null);
    try {
      setSelected((await feedbackApi.getPageComment(id)).ticket);
    } catch {
      setActionError(t('feedback.pageComments.loadError'));
    }
  };

  const reply = async (body: string): Promise<boolean> => {
    if (!selected) return false;
    setActionError(null);
    try {
      applyTicket((await feedbackApi.postPageReply(selected.id, { body })).ticket);
      return true;
    } catch {
      setActionError(t('feedback.pageComments.sendError'));
      return false;
    }
  };

  if (!open) return null;

  return (
    <CreateEditModalShell
      ariaLabel={t('feedback.pageComments.title')}
      title={(
        <span className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden />
          {t('feedback.pageComments.title')}
        </span>
      )}
      size="maximized"
      onClose={onClose}
      showFeedbackButton={false}
      feedbackSurfaceKey="feedback-page-comments"
      backdropClassName={DIALOG_NESTED_BACKDROP_Z_CLASS}
      bodyClassName="flex min-h-0 flex-1 flex-col gap-3"
      footer={(
        <AppButton intent="cancel" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" aria-hidden />
          {t('actions.close')}
        </AppButton>
      )}
    >
      {actionError ? <p role="alert" className="text-xs font-semibold text-rose-700">{actionError}</p> : null}
      {selected ? (
        <>
          <div>
            <WorkspaceBackIcon
              ariaLabel={t('feedback.pageComments.back')}
              title={t('feedback.pageComments.back')}
              onClick={() => setSelected(null)}
            />
          </div>
          <FeedbackPageCommentThread
            ticket={selected}
            t={t}
            locale={culture.locale}
            canParticipate={access.canSubmit}
            isOwn={isOwn(selected)}
            voteBusy={voteBusyId === selected.id}
            onVote={(voted) => void vote(selected.id, voted)}
            onReply={reply}
          />
        </>
      ) : error ? (
        <QueryErrorPanel message={error} onRetry={() => void load()} />
      ) : loading ? (
        <p className={cn('flex items-center gap-2 text-sm', TEXT_MUTED_CLASS)} role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          {t('feedback.inbox.loading')}
        </p>
      ) : items.length === 0 ? (
        <p className={cn('text-sm', TEXT_MUTED_CLASS)}>{t('feedback.pageComments.empty')}</p>
      ) : (
        <div className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto pb-2 pe-1">
          <ul className="flex w-full flex-col gap-4">
            {items.map((item) => (
              <li key={item.id} className="w-full">
                <FeedbackPageCommentCard
                  item={item}
                  t={t}
                  locale={culture.locale}
                  isOwn={isOwn(item)}
                  canVote={canVote(item)}
                  voteBusy={voteBusyId === item.id}
                  onVote={(voted) => void vote(item.id, voted)}
                  onOpen={() => void openThread(item.id)}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </CreateEditModalShell>
  );
};
