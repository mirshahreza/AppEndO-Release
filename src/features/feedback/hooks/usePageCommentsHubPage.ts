import { useCallback, useEffect, useMemo, useState } from 'react';
import { useCulture, useCultureT } from '../../../core/culture/CultureContext';
import { useAuth } from '../../../contexts/AuthContext';
import type { FeedbackTicketDetailDto, FeedbackTicketDto } from '../../../shared/api/contracts/feedback/types';
import { isFeedbackClosedStatus } from '../../../shared/lib/feedback/feedbackStatusTransitions';
import { feedbackApi, FeedbackApiError } from '../../../shared/feedback/feedbackApi';
import { useFeedbackAccess } from './useFeedbackAccess';
import { useFeedbackPolicy } from '../../../shared/feedback/useFeedbackPolicy';

const HUB_PAGE_SIZE = 50;

export type PageCommentsHubPageModel = ReturnType<typeof usePageCommentsHubPage>;

export function usePageCommentsHubPage() {
  const t = useCultureT();
  const culture = useCulture();
  const { currentUser } = useAuth();
  const { policy } = useFeedbackPolicy();
  const access = useFeedbackAccess(null);
  const [items, setItems] = useState<FeedbackTicketDto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selected, setSelected] = useState<FeedbackTicketDetailDto | null>(null);
  const [voteBusyId, setVoteBusyId] = useState<string | null>(null);

  const enabled = policy.enabled;

  const load = useCallback(async (mode: 'initial' | 'refresh' = 'initial') => {
    if (!enabled) {
      setItems([]);
      setTotal(0);
      setLoading(false);
      return;
    }
    if (mode === 'initial') setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const result = await feedbackApi.listPageComments({ limit: HUB_PAGE_SIZE });
      setItems(result.items);
      setTotal(result.total);
    } catch (err) {
      setError(err instanceof FeedbackApiError ? err.message : t('feedback.pageComments.loadError'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [enabled, t]);

  useEffect(() => {
    void load('initial');
  }, [load]);

  const isOwn = useCallback((ticket: FeedbackTicketDto) => (
    currentUser != null && ticket.submitterUserId === currentUser.id
  ), [currentUser]);

  const canVote = useCallback((ticket: FeedbackTicketDto) => (
    access.canSubmit && !isOwn(ticket) && !isFeedbackClosedStatus(ticket.status)
  ), [access.canSubmit, isOwn]);

  const applyTicket = useCallback((ticket: FeedbackTicketDetailDto) => {
    setItems((current) => current.map((item) => (
      item.id === ticket.id
        ? {
          ...item,
          voteCount: ticket.voteCount,
          viewerHasVoted: ticket.viewerHasVoted,
          messageCount: ticket.messageCount,
        }
        : item
    )));
    setSelected((current) => (current?.id === ticket.id ? ticket : current));
  }, []);

  const vote = useCallback(async (id: string, voted: boolean) => {
    setVoteBusyId(id);
    setActionError(null);
    try {
      applyTicket((await feedbackApi.setPageVote(id, voted)).ticket);
    } catch (err) {
      setActionError(err instanceof FeedbackApiError ? err.message : t('feedback.pageComments.voteError'));
    } finally {
      setVoteBusyId(null);
    }
  }, [applyTicket, t]);

  const openThread = useCallback(async (id: string) => {
    setActionError(null);
    try {
      setSelected((await feedbackApi.getPageComment(id)).ticket);
    } catch (err) {
      setActionError(err instanceof FeedbackApiError ? err.message : t('feedback.pageComments.loadError'));
    }
  }, [t]);

  const reply = useCallback(async (body: string): Promise<boolean> => {
    if (!selected) return false;
    setActionError(null);
    try {
      applyTicket((await feedbackApi.postPageReply(selected.id, { body })).ticket);
      return true;
    } catch (err) {
      setActionError(err instanceof FeedbackApiError ? err.message : t('feedback.pageComments.sendError'));
      return false;
    }
  }, [applyTicket, selected, t]);

  const selectedAccess = useFeedbackAccess(selected?.pageKey ?? null);

  const showCrossPageMeta = useMemo(
    () => items.some((item) => Boolean(item.pageKey?.trim())),
    [items],
  );

  return {
    t,
    culture,
    enabled,
    items,
    total,
    loading,
    refreshing,
    error,
    actionError,
    selected,
    setSelected,
    voteBusyId,
    load,
    isOwn,
    canVote,
    vote,
    openThread,
    reply,
    selectedAccess,
    showCrossPageMeta,
  };
}