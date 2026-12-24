import { logger } from '../../../core/logging/Logger';
import { sendEmail } from '../email/email.service';
import { findUserIdEmail } from '../../domain/users/userRepository';
import { listRoleMemberSummaries } from '../../domain/users/userRoleRepository';
import { getUserNotificationPreference } from '../../domain/users/userNotificationPreferenceRepository';
import { ALL_NOTIFICATIONS_EVENT_TYPE } from '../../../shared/api/contracts/messaging/constants';
import { queueNotificationDigestItem } from '../../domain/users/userNotificationDigestRepository';
import { notificationEmailText } from './notificationEmailText';
import { createUserNotification, parseNotificationUserId } from './userNotification.service';
import {
  createUserMessageDispatch,
  mergeDispatchMetadata,
  newMessageDispatchCorrelationId,
} from './userMessageDispatch.service';
import { publishUserEvent } from './userEvents';
import { PLATFORM_CHANNEL_KEY } from '../../../shared/api/contracts/messaging/constants';
import { messagingChannelKey, splitMessagingChannelKey } from '../../../shared/api/contracts/messaging/normalizers';
import type { MessagingChannelKey, MessagingChannelSendResult } from '../../../shared/api/contracts/messaging/types';
import {
  loadMessagingContact,
  messagingChannelName,
  sendOnExternalChannel,
} from '../messaging/messagingChannels.service';
import { findDefaultMessagingChannel } from '../messaging/messagingSettings';

/**
 * HWF-4.2 — extensible notification channel abstraction (doc-benchmark follow-up). `IN_APP` and
 * `EMAIL` are the two channels a per-user preference can meaningfully target (each has a per-user
 * identity: an inbox row, or an email address) — `WEBHOOK` stays exactly what it already was, a
 * workflow-authored `communication.webhook-notify` ACTION node pointed at a fixed integration
 * endpoint, not something an individual end user personally subscribes to. Adding Slack/Teams/Push
 * later means adding one more `NotificationChannel` implementation and one more case in
 * `dispatchNotification` below — every existing call site (`workItemEscalationService.ts`,
 * `workflowWorkItems.controller.ts`'s comment-mention notify, `communicationActions.ts`'s
 * `communication.notification-send`) already routes through `dispatchNotification`, not a hardcoded
 * channel, so none of them need to change again when that happens.
 *
 * MSGI-1 — each dispatch also writes `base_user_message_dispatches` (see userMessageDispatch.service).
 *
 * #51 / #83 — an operator send (`dispatchNotificationExplicitChannels`) names channel instances
 * (`<KIND>:<key>`) set up in Settings → Messaging channels. A per-user preference still targets only
 * IN_APP or EMAIL; EMAIL means the default email channel. The ledger stores the instance key.
 */
export type NotificationChannelKey = MessagingChannelKey;

/** Ledger key of the one in-app channel. */
const IN_APP_CHANNEL: MessagingChannelKey = messagingChannelKey('IN_APP', PLATFORM_CHANNEL_KEY);

/** Ledger key of the default email channel; null when none is set or it is switched off. */
const defaultEmailChannel = (): MessagingChannelKey | null => {
  const channel = findDefaultMessagingChannel('EMAIL');
  return channel?.enabled ? messagingChannelKey('EMAIL', channel.key) : null;
};

type NotificationDispatchInput = {
  userId: number;
  title: string;
  body: string;
  severity?: string;
  href?: string | null;
  /** Both the `BaseUserNotification.source` value AND the key a `UserNotificationPreference` row is looked up by — the existing `source` taxonomy ('workflow', 'workflow.escalation', 'workflow.comment') doubles as the event-type taxonomy, no separate vocabulary introduced. */
  eventType: string;
  metadata?: unknown;
};

const sendInApp = async (input: NotificationDispatchInput): Promise<{ inAppNotificationId: number }> => {
  const created = await createUserNotification({
    userId: input.userId,
    title: input.title,
    body: input.body,
    severity: input.severity,
    href: input.href,
    source: input.eventType,
    metadata: input.metadata,
  });
  return { inAppNotificationId: created.id };
};

/** Sends on one email channel instance (`EMAIL:<key>`). */
const sendEmailChannel = async (input: NotificationDispatchInput, channel: MessagingChannelKey): Promise<void> => {
  const user = await findUserIdEmail(input.userId);
  if (!user?.email) {
    throw new Error(`User #${input.userId} has no email address on file.`);
  }
  const channelKey = splitMessagingChannelKey(channel)?.key ?? null;
  const sent = await sendEmail({ to: user.email, subject: input.title, text: notificationEmailText(input), channelKey });
  if (!sent.delivered) throw new Error('The email channel is off or has no SMTP host.');
};

const ledgerBase = (input: NotificationDispatchInput, correlationId: string) => ({
  userId: input.userId,
  correlationId,
  eventType: input.eventType,
  title: input.title,
  body: input.body,
  href: input.href,
  severity: input.severity,
  metadata: input.metadata,
});

const queueEmailDigest = async (input: NotificationDispatchInput, channel: MessagingChannelKey, correlationId: string): Promise<void> => {
  const { id: dispatchId } = await createUserMessageDispatch({
    ...ledgerBase(input, correlationId),
    channel,
    deliveryStatus: 'digest_pending',
  });
  await queueNotificationDigestItem({
    userId: input.userId,
    title: input.title,
    body: input.body,
    href: input.href,
    source: input.eventType,
    metadata: mergeDispatchMetadata(input.metadata, { dispatchId, correlationId }),
  });
};

/** An email copy of a notification that is already in the panel; a failure is only recorded. */
const sendEmailCopy = async (input: NotificationDispatchInput, correlationId: string): Promise<void> => {
  const preference = await getUserNotificationPreference(input.userId, ALL_NOTIFICATIONS_EVENT_TYPE);
  const channel = preference?.channel === 'EMAIL' ? defaultEmailChannel() : null;
  if (!channel) return;
  if (preference?.digest) {
    await queueEmailDigest(input, channel, correlationId);
    return;
  }
  let errorSummary: string | null = null;
  try {
    await sendEmailChannel(input, channel);
  } catch (error) {
    errorSummary = (error instanceof Error ? error.message : String(error)).slice(0, 500);
    logger.warn('NotificationDispatch', `The email copy for user #${input.userId} was not sent: ${errorSummary}`, { userId: input.userId, eventType: input.eventType });
  }
  await createUserMessageDispatch({
    ...ledgerBase(input, correlationId),
    channel,
    deliveryStatus: errorSummary ? 'failed' : 'sent',
    ...(errorSummary ? { errorSummary, deliveredAt: null } : {}),
  });
};

/**
 * Resolves the caller's preference for (userId, eventType) — defaulting to IN_APP/immediate, exactly
 * today's behavior, when no preference row exists (opt-in only, per the same "nothing changes
 * silently" pattern HWF-2.1/2.2/2.4 already established) — then dispatches through the resolved
 * channel. EMAIL failures (no address on file, SMTP error) degrade to IN_APP rather than silently
 * dropping the notification — a human still needs to see it somewhere. Without a preference for the
 * event type, the user's preference for all notifications can add an email copy to the panel row.
 */
export async function dispatchNotification(input: NotificationDispatchInput): Promise<void> {
  const correlationId = newMessageDispatchCorrelationId();
  publishUserEvent({ id: correlationId, userId: input.userId, type: input.eventType, title: input.title, body: input.body });
  const preference = await getUserNotificationPreference(input.userId, input.eventType);
  const emailChannel = preference?.channel === 'EMAIL' ? defaultEmailChannel() : null;
  const digest = preference?.digest ?? false;

  if (emailChannel && digest) {
    await queueEmailDigest(input, emailChannel, correlationId);
    return;
  }

  if (emailChannel) {
    try {
      await sendEmailChannel(input, emailChannel);
      await createUserMessageDispatch({
        ...ledgerBase(input, correlationId),
        channel: emailChannel,
        deliveryStatus: 'sent',
      });
      return;
    } catch (error) {
      const safeMessage = error instanceof Error ? error.message : String(error);
      logger.warn('NotificationDispatch', `EMAIL channel failed for user #${input.userId}, falling back to IN_APP: ${safeMessage}`, { userId: input.userId, eventType: input.eventType });
      await createUserMessageDispatch({
        ...ledgerBase(input, correlationId),
        channel: emailChannel,
        deliveryStatus: 'failed',
        errorSummary: safeMessage.slice(0, 500),
        deliveredAt: null,
      });
      const { inAppNotificationId } = await sendInApp(input);
      await createUserMessageDispatch({
        ...ledgerBase(input, correlationId),
        channel: IN_APP_CHANNEL,
        deliveryStatus: 'fallback_in_app',
        inAppNotificationId,
      });
      return;
    }
  }

  const { inAppNotificationId } = await sendInApp(input);
  await createUserMessageDispatch({
    ...ledgerBase(input, correlationId),
    channel: IN_APP_CHANNEL,
    deliveryStatus: preference?.channel === 'EMAIL' ? 'fallback_in_app' : 'sent',
    inAppNotificationId,
  });
  if (!preference) await sendEmailCopy(input, correlationId);
}

/**
 * Operator / admin override — deliver through the listed channels immediately (no digest queue, no
 * per-user preference). Each channel runs on its own and gets its own ledger row and result; one
 * failing channel does not stop the others. EMAIL failure falls back to IN_APP only when EMAIL was
 * the sole requested channel.
 */
export async function dispatchNotificationExplicitChannels(
  input: NotificationDispatchInput & { channels: NotificationChannelKey[] },
): Promise<MessagingChannelSendResult[]> {
  const channels = [...new Set(input.channels)].filter((channel) => splitMessagingChannelKey(channel) !== null);
  if (channels.length === 0) {
    throw new Error('At least one notification channel is required.');
  }
  const correlationId = newMessageDispatchCorrelationId();
  const base = ledgerBase(input, correlationId);
  const results: MessagingChannelSendResult[] = [];
  const succeeded = (channel: NotificationChannelKey) => results.push({ channel, name: messagingChannelName(channel), ok: true, errorCode: null, safeMessage: null });
  const failed = (channel: NotificationChannelKey, errorCode: string, safeMessage: string) => results.push({ channel, name: messagingChannelName(channel), ok: false, errorCode, safeMessage });

  const kindOf = (channel: NotificationChannelKey) => splitMessagingChannelKey(channel)?.kind ?? null;
  const emailChannels = channels.filter((channel) => kindOf(channel) === 'EMAIL');

  if (channels.some((channel) => kindOf(channel) === 'IN_APP')) {
    const { inAppNotificationId } = await sendInApp(input);
    await createUserMessageDispatch({
      ...base,
      channel: IN_APP_CHANNEL,
      deliveryStatus: 'sent',
      inAppNotificationId,
    });
    succeeded(IN_APP_CHANNEL);
  }

  for (const channel of emailChannels) {
    try {
      await sendEmailChannel(input, channel);
      await createUserMessageDispatch({
        ...base,
        channel,
        deliveryStatus: 'sent',
      });
      succeeded(channel);
    } catch (error) {
      const safeMessage = error instanceof Error ? error.message : String(error);
      logger.warn(
        'NotificationDispatch',
        `Explicit ${channel} channel failed for user #${input.userId}: ${safeMessage}`,
        { userId: input.userId, eventType: input.eventType },
      );
      await createUserMessageDispatch({
        ...base,
        channel,
        deliveryStatus: 'failed',
        errorSummary: safeMessage.slice(0, 500),
        deliveredAt: null,
      });
      failed(channel, 'EMAIL_FAILED', safeMessage.slice(0, 500));
      if (channels.length === 1) {
        const { inAppNotificationId } = await sendInApp(input);
        await createUserMessageDispatch({
          ...base,
          channel: IN_APP_CHANNEL,
          deliveryStatus: 'fallback_in_app',
          inAppNotificationId,
        });
      }
    }
  }

  const external = channels.filter((channel) => kindOf(channel) === 'PUSH' || kindOf(channel) === 'HTTP');
  if (external.length > 0) {
    const contact = await loadMessagingContact(input.userId);
    for (const channel of external) {
      const result = contact
        ? await sendOnExternalChannel(channel, contact, { title: input.title, body: input.body, href: input.href ?? '' })
        : { ok: false, error: `User #${input.userId} not found.` };
      await createUserMessageDispatch({
        ...base,
        channel,
        deliveryStatus: result.ok ? 'sent' : 'failed',
        errorSummary: result.ok ? null : (result.error ?? 'Failed.').slice(0, 500),
        deliveredAt: result.ok ? undefined : null,
      });
      if (result.ok) {
        succeeded(channel);
      } else {
        logger.warn('NotificationDispatch', `${channel} channel failed for user #${input.userId}: ${result.error ?? ''}`, { userId: input.userId, eventType: input.eventType });
        failed(channel, 'CHANNEL_FAILED', (result.error ?? 'Failed.').slice(0, 500));
      }
    }
  }

  return results;
}

/** Role fan-out sibling of `dispatchNotification` — each member's own channel preference is resolved and applied individually (a role fan-out is not itself a "user", so it can't carry one shared preference). `textFor` writes the text in each member's own language. */
export async function dispatchNotificationForRole(
  { textFor, ...input }: Omit<NotificationDispatchInput, 'userId' | 'title' | 'body'> & { roleId: string } & (
    { title: string; body: string; textFor?: undefined } | { title?: undefined; body?: undefined; textFor: (userId: number) => Promise<{ title: string; body: string }> }
  ),
): Promise<{ created: number; userIds: number[] }> {
  const listed = await listRoleMemberSummaries(input.roleId);
  if ('roleMissing' in listed) {
    return { created: 0, userIds: [] };
  }
  const userIds = [...new Set(listed.members.map((m) => parseNotificationUserId(m.userId)).filter((id): id is number => id !== null))];
  for (const userId of userIds) {
    const text = textFor ? await textFor(userId) : { title: input.title!, body: input.body! };
    await dispatchNotification({ ...input, ...text, userId });
  }
  return { created: userIds.length, userIds };
}
