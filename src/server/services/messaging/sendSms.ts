import { resolveSmsChannelKey } from '../../../shared/api/contracts/messaging/normalizers';
import type { MessagingTestResult } from '../../../shared/api/contracts/messaging/types';
import { findHttpChannel, readHttpChannelSecrets, readMessagingConfig } from './messagingSettings';
import { sendHttpChannel } from './sendHttpChannel';

export type SendSmsInput = {
  /** Mobile number, as the HTTP channel template should receive it. */
  to: string;
  message: string;
};

/** The HTTP channel's outcome, plus which channel carried the SMS (null when none could). */
export type SendSmsResult = MessagingTestResult & {
  channelKey: string | null;
  channelName: string | null;
};

const failed = (error: string, channel: { key: string; name: string } | null = null): SendSmsResult => ({
  ok: false,
  status: null,
  responseSnippet: '',
  durationMs: 0,
  error,
  channelKey: channel?.key ?? null,
  channelName: channel?.name ?? null,
});

/**
 * Sends an SMS on the HTTP channel Settings → Messaging channels picks for this number (the
 * longest matching prefix route, else the default SMS channel). Platform and package code use it
 * for texts such as a registration message. Never throws. In development, and when
 * APPENDO_OUTBOUND_MESSAGES=0, the request goes to the outbox file instead.
 */
export async function sendSms(input: SendSmsInput): Promise<SendSmsResult> {
  const to = input.to.trim();
  const message = input.message.trim();
  if (!to) return failed('The phone number is empty.');
  if (!message) return failed('The message is empty.');

  const channelKey = resolveSmsChannelKey(readMessagingConfig().sms, to);
  const channel = channelKey ? findHttpChannel(channelKey) : undefined;
  if (!channel) return failed('SMS is not set up: pick an SMS channel in Settings → Messaging channels.');
  if (!channel.enabled) return failed(`The SMS channel "${channel.name}" is turned off.`, channel);

  const secrets = await readHttpChannelSecrets(channel);
  const result = await sendHttpChannel(
    channel,
    { recipient: { id: '', username: '', email: '', mobile: to }, title: '', body: message, href: '' },
    secrets,
  );
  return { ...result, channelKey: channel.key, channelName: channel.name };
}
