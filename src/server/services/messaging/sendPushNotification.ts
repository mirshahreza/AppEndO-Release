import { logger } from '../../../core/logging/Logger';
import { isMessagingDevelopmentLogMode, isOutboundMessagingBlocked } from './messagingConfig';
import { getFirebaseMessagingClient } from './firebaseMessagingClient';
import { findDefaultMessagingChannel, findMessagingChannel } from './messagingSettings';

export type SendPushNotificationInput = {
  /** Key of the PUSH channel (one mobile app); left out: the default PUSH channel. */
  channelKey?: string;
  /** FCM topic inside the namespace (a user's mobile number), or an `'x' in topics` condition string. */
  toOrTopics: string;
  title: string;
  body: string;
  actor?: string | null;
  /** Send even in development mode and when push is switched off (Settings test send). */
  force?: boolean;
};

export type SendPushNotificationResult = {
  delivered: boolean;
  mode: 'fcm' | 'log';
  responseStatus: string;
  responseContent: string;
};

const buildTopicCondition = (toOrTopics: string, topicNamespace: string): string => {
  const trimmed = toOrTopics.trim();
  if (!trimmed) {
    throw new Error('Push destination is required.');
  }
  if (trimmed.includes(' in topics')) {
    return `'${topicNamespace}' in topics && (${trimmed})`;
  }
  return `'${topicNamespace}' in topics && '${trimmed}' in topics`;
};

/**
 * Sends a push notification through Firebase Cloud Messaging with the service account saved in
 * Settings → Messaging channels on one PUSH channel (one mobile app). In development (and while the
 * channel is off) it only logs, unless forced.
 */
export async function sendPushNotification(
  input: SendPushNotificationInput,
): Promise<SendPushNotificationResult> {
  const title = input.title.trim();
  const body = input.body.trim();
  if (!title && !body) {
    return { delivered: false, mode: 'log', responseStatus: 'skipped', responseContent: 'empty_payload' };
  }

  const channel = input.channelKey ? findMessagingChannel('PUSH', input.channelKey) : findDefaultMessagingChannel('PUSH');
  if (channel?.kind !== 'PUSH') {
    return { delivered: false, mode: 'log', responseStatus: 'no_channel', responseContent: 'No push channel is set up for this send.' };
  }
  if (!channel.enabled && !input.force) {
    logger.info('PushNotification', 'Push not sent (push channel is off — log only)', {
      to: input.toOrTopics,
      title,
      actor: input.actor ?? null,
    });
    return { delivered: false, mode: 'log', responseStatus: 'disabled', responseContent: '' };
  }

  if (isOutboundMessagingBlocked()) {
    logger.info('PushNotification', 'Push not sent (APPENDO_OUTBOUND_MESSAGES=0 — log only)', { to: input.toOrTopics, title });
    return { delivered: false, mode: 'log', responseStatus: 'blocked', responseContent: 'Outbound messages are off on this machine (APPENDO_OUTBOUND_MESSAGES=0).' };
  }

  if (isMessagingDevelopmentLogMode() && !input.force) {
    logger.info('PushNotification', 'Push (development log only)', { to: input.toOrTopics, title, body });
    return { delivered: false, mode: 'log', responseStatus: 'development', responseContent: '' };
  }

  const messaging = await getFirebaseMessagingClient(channel.key);
  if (!messaging) {
    return { delivered: false, mode: 'log', responseStatus: 'no_client', responseContent: 'No Firebase service account is saved.' };
  }

  const condition = buildTopicCondition(input.toOrTopics, channel.topicNamespace);
  try {
    const responseContent = await messaging.send({ condition, notification: { title, body } });
    return { delivered: true, mode: 'fcm', responseStatus: 'sent', responseContent };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn('PushNotification', `FCM send failed: ${message}`, { to: input.toOrTopics });
    return { delivered: false, mode: 'fcm', responseStatus: 'failed', responseContent: message };
  }
}
