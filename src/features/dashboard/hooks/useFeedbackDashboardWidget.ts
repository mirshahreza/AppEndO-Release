import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../../contexts/AuthContext';
import { feedbackApi } from '../../../shared/feedback/feedbackApi';
import type { FeedbackInboxBucket, FeedbackTicketDto } from '../../../shared/api/contracts/feedback/types';
import { useFeedbackPolicy } from '../../../shared/feedback/useFeedbackPolicy';
import { useVisibilityAwareRefetchInterval } from '../../../shared/lib/useDocumentVisibility';

const FEEDBACK_WIDGET_POLL_MS = 60_000;
const FEEDBACK_WIDGET_PREVIEW_LIMIT = 5;

type DashboardFeedbackRow = {
  item: FeedbackTicketDto;
  inMine: boolean;
  inInbox: boolean;
};

const EMPTY_ROWS: DashboardFeedbackRow[] = [];

const mergeDashboardFeedbackRows = (
  mine: FeedbackTicketDto[],
  inbox: FeedbackTicketDto[],
): DashboardFeedbackRow[] => {
  const byId = new Map<string, DashboardFeedbackRow>();

  for (const item of mine) {
    byId.set(item.id, { item, inMine: true, inInbox: false });
  }
  for (const item of inbox) {
    const existing = byId.get(item.id);
    if (existing) {
      existing.inInbox = true;
      if (
        new Date(item.updatedAt).getTime() > new Date(existing.item.updatedAt).getTime()
      ) {
        existing.item = item;
      }
    } else {
      byId.set(item.id, { item, inMine: false, inInbox: true });
    }
  }

  return [...byId.values()].sort(
    (left, right) =>
      new Date(right.item.lastMessageAt ?? right.item.submittedAt).getTime()
      - new Date(left.item.lastMessageAt ?? left.item.submittedAt).getTime(),
  );
};

/** Shared by the widget and the dashboard's empty-widget check: one request and one timer for both. */
export function useFeedbackDashboardWidget() {
  const { showOnDashboard } = useFeedbackPolicy();
  const { currentUser } = useAuth();
  const pollInterval = useVisibilityAwareRefetchInterval(FEEDBACK_WIDGET_POLL_MS);

  const isAdmin = Boolean(currentUser?.roles?.includes('ADMIN') || currentUser?.role === 'ADMIN');
  const staffInboxBucket: FeedbackInboxBucket | null = currentUser
    ? (isAdmin ? 'UNASSIGNED' : 'ASSIGNED_TO_ME')
    : null;

  const query = useQuery({
    queryKey: ['dashboard', 'feedback', currentUser?.id ?? null, staffInboxBucket],
    queryFn: async () => {
      const [mine, inbox] = await Promise.all([
        feedbackApi.listMine({ page: 1, pageSize: FEEDBACK_WIDGET_PREVIEW_LIMIT }),
        staffInboxBucket
          ? feedbackApi.listInbox(staffInboxBucket, { limit: FEEDBACK_WIDGET_PREVIEW_LIMIT }).catch(() => ({ items: [] }))
          : { items: [] },
      ]);
      return mergeDashboardFeedbackRows(mine.items, inbox.items);
    },
    enabled: showOnDashboard,
    staleTime: 20_000,
    refetchInterval: pollInterval,
    refetchOnWindowFocus: true,
  });
  const rows = showOnDashboard ? query.data ?? EMPTY_ROWS : EMPTY_ROWS;

  const attentionCount = useMemo(
    () => rows.reduce((sum, row) => {
      if (row.inMine && row.item.unreadCount > 0) {
        return sum + row.item.unreadCount;
      }
      if (row.inInbox && (row.item.status === 'NEW' || row.item.status === 'UNDER_REVIEW')) {
        return sum + 1;
      }
      return sum;
    }, 0),
    [rows],
  );

  return {
    rows,
    attentionCount,
    isLoading: query.isLoading,
    isError: query.isError,
    enabled: showOnDashboard,
  };
}
