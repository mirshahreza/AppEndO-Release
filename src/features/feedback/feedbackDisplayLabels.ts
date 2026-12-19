import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import type { FeedbackStatus } from '../../shared/api/contracts/feedback/types';

/** Display label per lifecycle status (#438). */
export const FEEDBACK_STATUS_LABEL_KEYS: Record<FeedbackStatus, string> = {
  NEW: 'feedback.status.new',
  UNDER_REVIEW: 'feedback.status.underReview',
  NEEDS_INFO: 'feedback.status.needsInfo',
  APPROVED: 'feedback.status.approved',
  SHIPPED: 'feedback.status.shipped',
  ACCEPTED: 'feedback.status.accepted',
  REWORK: 'feedback.status.rework',
  REJECTED: 'feedback.status.rejected',
  DUPLICATE: 'feedback.status.duplicate',
  DEFERRED: 'feedback.status.deferred',
  CLOSED: 'feedback.status.closed',
};

/** Button label for moving a ticket to a status. */
const FEEDBACK_STATUS_ACTION_KEYS: Record<FeedbackStatus, string> = {
  NEW: 'feedback.status.new',
  UNDER_REVIEW: 'feedback.action.review',
  NEEDS_INFO: 'feedback.action.askSubmitter',
  APPROVED: 'feedback.action.approve',
  SHIPPED: 'feedback.action.ship',
  ACCEPTED: 'feedback.action.accept',
  REWORK: 'feedback.action.rework',
  REJECTED: 'feedback.action.reject',
  DUPLICATE: 'feedback.action.duplicate',
  DEFERRED: 'feedback.action.defer',
  CLOSED: 'feedback.status.closed',
};

export function feedbackStatusLabel(t: TranslationFn, status: string): string {
  return t(FEEDBACK_STATUS_LABEL_KEYS[status as FeedbackStatus] ?? 'feedback.status.new');
}

export function feedbackStatusActionLabel(t: TranslationFn, status: FeedbackStatus): string {
  return t(FEEDBACK_STATUS_ACTION_KEYS[status]);
}

export function feedbackPriorityLabel(t: TranslationFn, priority: string): string {
  return t(`feedback.priority.${priority.toLowerCase()}`);
}

export function formatFeedbackDateTime(
  value: string | null | undefined,
  locale: string,
  empty = '—',
): string {
  if (!value) return empty;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return empty;
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  } catch {
    return empty;
  }
}