import { messagingChannelKey, splitMessagingChannelKey } from '../../../shared/api/contracts/messaging/normalizers';
import type {
  MessagingChannelConfig,
  MessagingChannelKey,
  MessagingChannelOption,
  MessagingChannelUnavailableReason,
  MessagingTestResult,
  MessagingTestTarget,
} from '../../../shared/api/contracts/messaging/types';
import { findUserMessagingContact } from '../../domain/users/userRepository';
import { sendEmail } from '../email/email.service';
import {
  MessagingSettingsError,
  findMessagingChannelByDispatchKey,
  readHttpChannelSecrets,
  readMessagingConfig,
  readPushServiceAccountJson,
  recordMessagingChannelTest,
} from './messagingSettings';
import { sendHttpChannel, type HttpChannelMessage } from './sendHttpChannel';
import { sendPushNotification } from './sendPushNotification';

export type MessagingContact = HttpChannelMessage['recipient'];

/** Display name of a channel: its operator name, or the dispatch key when it no longer exists. */
export const messagingChannelName = (channel: MessagingChannelKey): string => (
  findMessagingChannelByDispatchKey(channel)?.name ?? channel
);

const unavailableFor = (
  field: 'mobile' | 'email' | 'none',
  contact: MessagingContact | null,
): MessagingChannelUnavailableReason | null => {
  if (!contact || field === 'none') return null;
  if (field === 'mobile' && !contact.mobile) return 'RECIPIENT_NO_MOBILE';
  if (field === 'email' && !contact.email) return 'RECIPIENT_NO_EMAIL';
  return null;
};

const reasonFor = async (
  channel: MessagingChannelConfig,
  contact: MessagingContact | null,
): Promise<MessagingChannelUnavailableReason | null> => {
  switch (channel.kind) {
    case 'IN_APP':
      return null;
    case 'EMAIL':
      return channel.smtp.host ? unavailableFor('email', contact) : 'SMTP_NOT_CONFIGURED';
    case 'PUSH':
      return (await readPushServiceAccountJson(channel.key)) ? unavailableFor('mobile', contact) : 'PUSH_NOT_CONFIGURED';
    case 'HTTP':
      return unavailableFor(channel.recipientField, contact);
  }
};

/**
 * Channels switched on in Settings, each with whether it can reach this recipient. A channel that
 * is off is not listed. With no recipient, only platform-side readiness is checked.
 */
export async function listMessagingChannelOptions(contact: MessagingContact | null): Promise<MessagingChannelOption[]> {
  const config = readMessagingConfig();
  const options: MessagingChannelOption[] = [];
  for (const channel of config.channels) {
    if (!channel.enabled) continue;
    const reason = await reasonFor(channel, contact);
    options.push({
      channel: messagingChannelKey(channel.kind, channel.key),
      kind: channel.kind,
      name: channel.name,
      available: reason === null,
      reason,
    });
  }
  return options;
}

export const loadMessagingContact = async (userId: number): Promise<MessagingContact | null> => {
  const user = await findUserMessagingContact(userId);
  if (!user) return null;
  return { id: String(user.id), username: user.username, email: user.email, mobile: user.mobile };
};

export type ChannelMessage = { title: string; body: string; href: string };

/**
 * Sends on a PUSH or an HTTP channel (IN_APP and EMAIL go through notificationDispatch). Never throws.
 */
export async function sendOnExternalChannel(
  channel: MessagingChannelKey,
  contact: MessagingContact,
  message: ChannelMessage,
  options: { force?: boolean } = {},
): Promise<MessagingTestResult> {
  const started = Date.now();
  const config = findMessagingChannelByDispatchKey(channel);
  if (config?.kind === 'PUSH') {
    if (!contact.mobile) {
      return { ok: false, status: null, responseSnippet: '', durationMs: 0, error: 'The recipient has no mobile number, which is their push topic.' };
    }
    const result = await sendPushNotification({
      channelKey: config.key,
      toOrTopics: contact.mobile,
      title: message.title,
      body: message.body,
      force: options.force,
    });
    const ok = result.delivered || result.responseStatus === 'development';
    return {
      ok,
      status: null,
      responseSnippet: result.responseStatus === 'development' ? 'Development mode: logged, not sent.' : result.responseContent.slice(0, 500),
      durationMs: Date.now() - started,
      error: ok ? null : (result.responseContent || `Push not sent (${result.responseStatus}).`),
    };
  }
  if (config?.kind !== 'HTTP') {
    return { ok: false, status: null, responseSnippet: '', durationMs: 0, error: 'The channel does not exist.' };
  }
  const secrets = await readHttpChannelSecrets(config);
  return sendHttpChannel(config, { recipient: contact, ...message }, secrets, { force: options.force });
}

const emptyContact = (): MessagingContact => ({ id: '', username: '', email: '', mobile: '' });

/**
 * Settings test send: always sends for real (also in development) so the admin sees the actual
 * response. The outcome is saved as the channel's last test.
 */
export async function sendMessagingTest(input: {
  channel: MessagingChannelKey;
  target: MessagingTestTarget;
  title: string;
  body: string;
  actorId: number | null;
}): Promise<MessagingTestResult> {
  const parts = splitMessagingChannelKey(input.channel);
  const config = findMessagingChannelByDispatchKey(input.channel);
  if (!parts || !config) throw new MessagingSettingsError('CHANNEL_NOT_FOUND', 404, 'Channel not found.');
  if (config.kind === 'IN_APP') {
    throw new MessagingSettingsError('TEST_NOT_SUPPORTED', 400, 'In-app messages are tested by sending one to a user.');
  }

  let contact = emptyContact();
  if ('userId' in input.target) {
    const loaded = await loadMessagingContact(input.target.userId);
    if (!loaded) throw new MessagingSettingsError('USER_NOT_FOUND', 404, 'User not found.');
    contact = loaded;
  } else if ('mobile' in input.target) {
    contact.mobile = input.target.mobile.trim();
  } else if ('email' in input.target) {
    contact.email = input.target.email.trim();
  } else if (config.kind === 'PUSH') {
    contact.mobile = input.target.topic.trim();
  }
  const message = { title: input.title, body: input.body, href: '' };
  const started = Date.now();

  let result: MessagingTestResult;
  if (config.kind === 'EMAIL') {
    if (!contact.email) throw new MessagingSettingsError('TEST_TARGET_REQUIRED', 400, 'An email address is required.');
    try {
      const sent = await sendEmail({ to: contact.email, subject: message.title, text: message.body, channelKey: config.key, force: true });
      result = {
        ok: sent.delivered,
        status: null,
        responseSnippet: sent.delivered ? 'Sent through SMTP.' : '',
        durationMs: Date.now() - started,
        error: sent.delivered ? null : 'This email channel has no SMTP host, so the email was only logged.',
      };
    } catch (error) {
      result = { ok: false, status: null, responseSnippet: '', durationMs: Date.now() - started, error: error instanceof Error ? error.message : 'Email failed.' };
    }
  } else {
    result = await sendOnExternalChannel(input.channel, contact, message, { force: true });
  }
  await recordMessagingChannelTest(parts.kind, parts.key, { at: new Date().toISOString(), ok: result.ok, status: result.status }, input.actorId);
  return result;
}
