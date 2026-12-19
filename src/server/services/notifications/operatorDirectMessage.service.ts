import { findUserIdEmailUsername } from '../../domain/users/userRepository';
import {
  OPERATOR_DIRECT_MESSAGE_BODY_MAX,
  OPERATOR_DIRECT_MESSAGE_CHANNELS,
  OPERATOR_DIRECT_MESSAGE_EVENT_TYPE,
  OPERATOR_DIRECT_MESSAGE_TITLE_MAX,
  type OperatorDirectMessageChannel,
} from '../../../shared/notifications/operatorDirectMessage';
import {
  dispatchNotification,
  dispatchNotificationExplicitChannels,
  type NotificationChannelKey,
} from './notificationDispatch';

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
  channels?: OperatorDirectMessageChannel[];
};

const parseChannels = (raw: unknown): OperatorDirectMessageChannel[] => {
  if (raw === undefined || raw === null) {
    return ['IN_APP'];
  }
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new OperatorDirectMessageError('CHANNELS_REQUIRED', 400, 'At least one channel is required.');
  }
  const allowed = new Set<string>(OPERATOR_DIRECT_MESSAGE_CHANNELS);
  const parsed: OperatorDirectMessageChannel[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') {
      throw new OperatorDirectMessageError('INVALID_CHANNEL', 400, 'Invalid notification channel.');
    }
    const normalized = item.trim().toUpperCase();
    if (!allowed.has(normalized)) {
      throw new OperatorDirectMessageError('INVALID_CHANNEL', 400, 'Invalid notification channel.');
    }
    const channel = normalized as OperatorDirectMessageChannel;
    if (!parsed.includes(channel)) {
      parsed.push(channel);
    }
  }
  return parsed;
};

export const parseOperatorDirectMessageChannels = parseChannels;

const normalizeHref = (href: string | null | undefined): string | null => {
  if (href == null) return null;
  const trimmed = href.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 500) : null;
};

export async function sendOperatorDirectMessage(input: SendOperatorDirectMessageInput): Promise<void> {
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

  const recipient = await findUserIdEmailUsername(input.recipientUserId);
  if (!recipient) {
    throw new OperatorDirectMessageError('USER_NOT_FOUND', 404, 'Recipient not found.');
  }

  const channels = parseChannels(input.channels);
  const dispatchInput = {
    userId: input.recipientUserId,
    title,
    body,
    href: normalizeHref(input.href),
    eventType: OPERATOR_DIRECT_MESSAGE_EVENT_TYPE,
    severity: 'info',
    metadata: {
      operatorSenderUserId: input.senderUserId,
    },
  };

  if (channels.length === 1 && channels[0] === 'IN_APP') {
    await dispatchNotification(dispatchInput);
    return;
  }

  await dispatchNotificationExplicitChannels({
    ...dispatchInput,
    channels: channels as NotificationChannelKey[],
  });
}