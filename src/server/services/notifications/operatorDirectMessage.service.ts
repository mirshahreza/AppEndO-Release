import {
  OPERATOR_DIRECT_MESSAGE_BODY_MAX,
  OPERATOR_DIRECT_MESSAGE_EVENT_TYPE,
  OPERATOR_DIRECT_MESSAGE_TITLE_MAX,
} from '../../../shared/notifications/operatorDirectMessage';
import { PLATFORM_CHANNEL_KEY } from '../../../shared/api/contracts/messaging/constants';
import { messagingChannelKey, parseMessagingChannelKey } from '../../../shared/api/contracts/messaging/normalizers';
import type { MessagingChannelKey, MessagingChannelSendResult } from '../../../shared/api/contracts/messaging/types';
import { listMessagingChannelOptions, loadMessagingContact, messagingChannelName } from '../messaging/messagingChannels.service';
import { dispatchNotificationExplicitChannels } from './notificationDispatch';

export class OperatorDirectMessageError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'OperatorDirectMessageError';
  }
}

export type SendOperatorDirectMessageInput = {
  recipientUserId: number;
  title: string;
  body: string;
  href?: string | null;
  senderUserId: number;
  /** Dispatch keys (`<KIND>:<key>`); left out = the in-app channel only. */
  channels?: unknown;
};

const parseChannels = (raw: unknown): MessagingChannelKey[] => {
  if (raw === undefined || raw === null) {
    return [messagingChannelKey('IN_APP', PLATFORM_CHANNEL_KEY)];
  }
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new OperatorDirectMessageError('CHANNELS_REQUIRED', 400, 'At least one channel is required.');
  }
  const parsed: MessagingChannelKey[] = [];
  for (const item of raw) {
    const channel = parseMessagingChannelKey(item);
    if (!channel) {
      throw new OperatorDirectMessageError('INVALID_CHANNEL', 400, 'Invalid message channel.');
    }
    if (!parsed.includes(channel)) {
      parsed.push(channel);
    }
  }
  return parsed;
};

const normalizeHref = (href: string | null | undefined): string | null => {
  if (href == null) return null;
  const trimmed = href.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 500) : null;
};

export async function sendOperatorDirectMessage(input: SendOperatorDirectMessageInput): Promise<MessagingChannelSendResult[]> {
  const title = input.title.trim();
  const body = input.body.trim();
  if (!title) {
    throw new OperatorDirectMessageError('TITLE_REQUIRED', 400, 'Title is required.');
  }
  if (title.length > OPERATOR_DIRECT_MESSAGE_TITLE_MAX) {
    throw new OperatorDirectMessageError('TITLE_TOO_LONG', 400, 'Title is too long.');
  }
  if (!body) {
    throw new OperatorDirectMessageError('BODY_REQUIRED', 400, 'Message body is required.');
  }
  if (body.length > OPERATOR_DIRECT_MESSAGE_BODY_MAX) {
    throw new OperatorDirectMessageError('BODY_TOO_LONG', 400, 'Message is too long.');
  }
  if (!Number.isInteger(input.recipientUserId) || input.recipientUserId <= 0) {
    throw new OperatorDirectMessageError('INVALID_USER', 400, 'Invalid recipient user id.');
  }

  const contact = await loadMessagingContact(input.recipientUserId);
  if (!contact) {
    throw new OperatorDirectMessageError('USER_NOT_FOUND', 404, 'Recipient not found.');
  }

  const channels = parseChannels(input.channels);
  // Every channel is checked before anything goes out, so a bad pick sends nothing.
  const options = await listMessagingChannelOptions(contact);
  for (const channel of channels) {
    const option = options.find((item) => item.channel === channel);
    const name = messagingChannelName(channel);
    if (!option) {
      throw new OperatorDirectMessageError('CHANNEL_DISABLED', 400, `The channel "${name}" is switched off or does not exist.`);
    }
    if (!option.available) {
      const recipientMissing = option.reason === 'RECIPIENT_NO_EMAIL' || option.reason === 'RECIPIENT_NO_MOBILE';
      throw new OperatorDirectMessageError(
        recipientMissing ? 'RECIPIENT_FIELD_MISSING' : 'CHANNEL_NOT_CONFIGURED',
        400,
        recipientMissing
          ? `The recipient has no ${option.reason === 'RECIPIENT_NO_EMAIL' ? 'email address' : 'mobile number'} for "${name}".`
          : `The channel "${name}" is not set up in Settings.`,
      );
    }
  }

  return dispatchNotificationExplicitChannels({
    userId: input.recipientUserId,
    title,
    body,
    href: normalizeHref(input.href),
    eventType: OPERATOR_DIRECT_MESSAGE_EVENT_TYPE,
    severity: 'info',
    metadata: {
      operatorSenderUserId: input.senderUserId,
    },
    channels,
  });
}
