import { logger } from '../../../core/logging/Logger';
import type {
  FeedbackMessageKind,
  FeedbackRoutingResult,
  FeedbackStatus,
  PlatformFeedbackConfig,
} from '../../../shared/api/contracts/feedback/types';
import {
  buildFeedbackInboxTicketPath,
  buildMyFeedbackTicketPath,
} from '../../../shared/lib/feedbackTicketDeepLink';
import { dispatchNotification, dispatchNotificationForRole } from '../notifications/notificationDispatch';

const MARKDOWN_DIR_COMMENT_PATTERN = /<!--\s*@dir:(rtl|ltr)\s*-->/gi;

const EVENT_NEW = 'feedback.new';
const EVENT_STAFF_REPLY = 'feedback.reply.staff';
const EVENT_SUBMITTER_REPLY = 'feedback.reply.submitter';
const EVENT_COMMENT_REPLY = 'feedback.reply.comment';
const EVENT_STATUS = 'feedback.status';
const EVENT_NEEDS_INFO = 'feedback.needs-info';
const EVENT_SHIPPED = 'feedback.shipped';

const previewPlainText = (markdown: string, maxLength = 240): string => {
  const stripped = markdown
    .replace(MARKDOWN_DIR_COMMENT_PATTERN, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[#>*_\[\]()!-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return 'Open the thread to read the message.';
  return stripped.length > maxLength ? `${stripped.slice(0, maxLength)}…` : stripped;
};

const notifyUserOnce = async (
  seen: Set<number>,
  userId: number,
  skipUserId: number | null,
  input: Parameters<typeof dispatchNotification>[0],
): Promise<void> => {
  if (skipUserId != null && userId === skipUserId) return;
  if (seen.has(userId)) return;
  seen.add(userId);
  await dispatchNotification(input);
};

export async function notifyNewFeedbackTicket(input: {
  config: PlatformFeedbackConfig;
  routing: FeedbackRoutingResult;
  ticketId: number;
  title: string;
  submitterUserId: number | null;
  assigneeUserId: number | null;
  assigneeRoleName: string | null;
}): Promise<void> {
  const { policy } = input.config;
  const notificationTitle = `New feedback: ${input.title}`;
  const body = 'Open the feedback inbox to review and respond.';
  const metadata = { feedbackId: input.ticketId };
  const href = buildFeedbackInboxTicketPath(input.ticketId);
  const seen = new Set<number>();

  if (input.assigneeUserId != null) {
    await notifyUserOnce(seen, input.assigneeUserId, input.submitterUserId, {
      userId: input.assigneeUserId,
      title: notificationTitle,
      body,
      href,
      eventType: EVENT_NEW,
      metadata,
      severity: 'info',
    });
  }

  const matchedRule = input.routing.routingRuleId
    ? input.config.routingRules.find((rule) => rule.id === input.routing.routingRuleId)
    : null;
  const shouldNotifyRole = Boolean(
    input.assigneeRoleName
    && policy.notifyRoleOnRoute
    && (matchedRule?.notifyTarget ?? true),
  );
  if (shouldNotifyRole && input.assigneeRoleName) {
    await dispatchNotificationForRole({
      roleId: input.assigneeRoleName,
      title: notificationTitle,
      body,
      href,
      eventType: EVENT_NEW,
      metadata,
      severity: 'info',
    });
  }

  const isUnassigned = !input.assigneeUserId && !input.assigneeRoleName;
  if (policy.notifyAdminOnNew || isUnassigned) {
    await dispatchNotificationForRole({
      roleId: 'ADMIN',
      title: notificationTitle,
      body,
      href,
      eventType: EVENT_NEW,
      metadata,
      severity: 'info',
    });
  }
}

export async function notifyFeedbackMessagePosted(input: {
  ticketId: number;
  ticketTitle: string;
  kind: FeedbackMessageKind;
  messageBody: string;
  authorUserId: number;
  submitterUserId: number | null;
  assigneeUserId: number | null;
  assigneeRoleName: string | null;
}): Promise<void> {
  if (input.kind === 'INTERNAL') return;

  const metadata = { feedbackId: input.ticketId };
  const preview = previewPlainText(input.messageBody);
  const staffHref = buildFeedbackInboxTicketPath(input.ticketId);

  if (input.kind === 'STAFF' && input.submitterUserId != null) {
    const userId = input.submitterUserId;
    if (userId !== input.authorUserId) {
      await dispatchNotification({
        userId,
        title: `Reply on your feedback: ${input.ticketTitle}`,
        body: preview,
        href: buildMyFeedbackTicketPath(input.ticketId),
        eventType: EVENT_STAFF_REPLY,
        metadata,
        severity: 'info',
      });
    }
    return;
  }

  // Another page viewer replied under the comment (#439): the submitter hears about it.
  if (input.kind === 'COMMENT') {
    if (input.submitterUserId != null && input.submitterUserId !== input.authorUserId) {
      await dispatchNotification({
        userId: input.submitterUserId,
        title: `New comment on your feedback: ${input.ticketTitle}`,
        body: preview,
        href: buildMyFeedbackTicketPath(input.ticketId),
        eventType: EVENT_COMMENT_REPLY,
        metadata,
        severity: 'info',
      });
    }
    return;
  }

  if (input.kind !== 'SUBMITTER') return;

  const staffTitle = `New reply on feedback: ${input.ticketTitle}`;
  const seen = new Set<number>();

  if (input.assigneeUserId != null) {
    await notifyUserOnce(seen, input.assigneeUserId, input.authorUserId, {
      userId: input.assigneeUserId,
      title: staffTitle,
      body: preview,
      href: staffHref,
      eventType: EVENT_SUBMITTER_REPLY,
      metadata,
      severity: 'info',
    });
  }

  if (input.assigneeRoleName) {
    await dispatchNotificationForRole({
      roleId: input.assigneeRoleName,
      title: staffTitle,
      body: preview,
      href: staffHref,
      eventType: EVENT_SUBMITTER_REPLY,
      metadata,
      severity: 'info',
    });
  }
}

export const runFeedbackNotification = (task: () => Promise<void>, context: string): void => {
  void task().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn('FeedbackNotification', `${context}: ${message}`);
  });
};

/** Submitter-facing wording per status; statuses not listed do not notify the submitter. */
const SUBMITTER_STATUS_TITLES: Partial<Record<FeedbackStatus, string>> = {
  NEEDS_INFO: 'Your turn: more information needed on your feedback',
  APPROVED: 'Your feedback was approved',
  SHIPPED: 'Shipped',
  REJECTED: 'Your feedback was declined',
  DUPLICATE: 'Your feedback was merged into another ticket',
  DEFERRED: 'Your feedback was deferred',
};

/** Statuses the submitter sets that the assignee should hear about. */
const STAFF_STATUS_TITLES: Partial<Record<FeedbackStatus, string>> = {
  ACCEPTED: 'Delivery accepted',
  REWORK: 'Rework requested',
};

/**
 * Status change notifications (#438). The submitter hears about decisions and NEEDS_INFO
 * (their turn); SHIPPED also goes to every voter; ACCEPTED / REWORK go to the assignee.
 */
export async function notifyFeedbackStatusChanged(input: {
  ticketId: number;
  ticketTitle: string;
  to: FeedbackStatus;
  reason: string | null;
  actorUserId: number;
  submitterUserId: number | null;
  assigneeUserId: number | null;
  assigneeRoleName: string | null;
  voterUserIds: number[];
  duplicateOfId: number | null;
  pageRoute: string | null;
}): Promise<void> {
  const metadata = {
    feedbackId: input.ticketId,
    status: input.to,
    ...(input.duplicateOfId !== null ? { duplicateOfId: input.duplicateOfId } : {}),
  };
  const body = input.reason ? previewPlainText(input.reason) : 'Open the feedback to see the details.';
  const seen = new Set<number>();

  const submitterTitle = SUBMITTER_STATUS_TITLES[input.to];
  if (submitterTitle && input.submitterUserId != null) {
    await notifyUserOnce(seen, input.submitterUserId, input.actorUserId, {
      userId: input.submitterUserId,
      title: `${submitterTitle}: ${input.ticketTitle}`,
      body,
      href: buildMyFeedbackTicketPath(input.ticketId),
      eventType: input.to === 'NEEDS_INFO' ? EVENT_NEEDS_INFO : input.to === 'SHIPPED' ? EVENT_SHIPPED : EVENT_STATUS,
      metadata,
      severity: input.to === 'NEEDS_INFO' ? 'warning' : 'info',
    });
  }

  if (input.to === 'SHIPPED') {
    for (const voterId of input.voterUserIds) {
      await notifyUserOnce(seen, voterId, input.actorUserId, {
        userId: voterId,
        title: `Shipped: ${input.ticketTitle}`,
        body: 'Feedback you voted for has shipped.',
        href: input.pageRoute,
        eventType: EVENT_SHIPPED,
        metadata,
        severity: 'info',
      });
    }
  }

  const staffTitle = STAFF_STATUS_TITLES[input.to];
  if (!staffTitle) return;
  const staffHref = buildFeedbackInboxTicketPath(input.ticketId);
  if (input.assigneeUserId != null) {
    await notifyUserOnce(seen, input.assigneeUserId, input.actorUserId, {
      userId: input.assigneeUserId,
      title: `${staffTitle}: ${input.ticketTitle}`,
      body,
      href: staffHref,
      eventType: EVENT_STATUS,
      metadata,
      severity: input.to === 'REWORK' ? 'warning' : 'info',
    });
  } else if (input.assigneeRoleName) {
    await dispatchNotificationForRole({
      roleId: input.assigneeRoleName,
      title: `${staffTitle}: ${input.ticketTitle}`,
      body,
      href: staffHref,
      eventType: EVENT_STATUS,
      metadata,
      severity: input.to === 'REWORK' ? 'warning' : 'info',
    });
  }
}

/** NEEDS_INFO sweep: a reminder before closing, then the close itself. */
export async function notifyFeedbackNeedsInfoTimeout(input: {
  ticketId: number;
  ticketTitle: string;
  submitterUserId: number;
  kind: 'reminder' | 'closed';
  closeInDays: number;
}): Promise<void> {
  const reminder = input.kind === 'reminder';
  await dispatchNotification({
    userId: input.submitterUserId,
    title: reminder
      ? `Reminder: we are waiting for your answer: ${input.ticketTitle}`
      : `Closed without an answer: ${input.ticketTitle}`,
    body: reminder
      ? (input.closeInDays > 0
        ? `Reply within ${input.closeInDays} days or the feedback will be closed.`
        : 'Reply to the question on your feedback.')
      : 'The feedback was closed because the question on it was not answered. Send new feedback any time.',
    href: buildMyFeedbackTicketPath(input.ticketId),
    eventType: EVENT_NEEDS_INFO,
    metadata: { feedbackId: input.ticketId, status: reminder ? 'NEEDS_INFO' : 'CLOSED' },
    severity: reminder ? 'warning' : 'info',
  });
}
