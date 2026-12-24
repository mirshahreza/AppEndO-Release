import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { EmailChannelConfig } from '../../../../shared/api/contracts/messaging/types';

const sendMail = vi.fn(async (..._args: unknown[]) => ({}));
const createTransport = vi.fn((..._args: unknown[]) => ({ sendMail, verify: async () => true }));

vi.mock('nodemailer', () => ({ default: { createTransport: (...args: unknown[]) => createTransport(...args) } }));

const channel = (key: string, overrides: Partial<EmailChannelConfig> = {}): EmailChannelConfig => ({
  kind: 'EMAIL',
  key,
  name: key,
  enabled: true,
  smtp: { host: `smtp.${key}.test`, port: 587, secure: false, user: `${key}@example.test`, fromEmail: `${key}@example.test`, fromName: 'AppEndO' },
  lastTest: null,
  ...overrides,
});

const state: { channels: EmailChannelConfig[]; defaultKey: string | null } = { channels: [], defaultKey: null };

vi.mock('../../messaging/messagingSettings', () => ({
  findEmailChannel: (key: string) => state.channels.find((item) => item.key === key),
  findDefaultMessagingChannel: () => state.channels.find((item) => item.key === state.defaultKey),
  readEmailSmtpPassword: async (key: string) => `pass-${key}`,
}));

const { isSmtpConfigured, sendEmail } = await import('../email.service');

describe('sendEmail on email channels', () => {
  beforeEach(() => {
    sendMail.mockClear();
    createTransport.mockClear();
    state.channels = [channel('platform'), channel('mail0001')];
    state.defaultKey = 'platform';
  });

  it('uses the default email channel and its own SMTP password', async () => {
    const result = await sendEmail({ to: 'a@example.test', subject: 'S', text: 'T' });
    expect(result).toEqual({ delivered: true, mode: 'smtp' });
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({
      host: 'smtp.platform.test',
      auth: { user: 'platform@example.test', pass: 'pass-platform' },
    }));
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ from: '"AppEndO" <platform@example.test>', to: 'a@example.test' }));
  });

  it('uses the channel it is given', async () => {
    await sendEmail({ to: 'a@example.test', subject: 'S', text: 'T', channelKey: 'mail0001' });
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ host: 'smtp.mail0001.test' }));
  });

  it('only logs with no channel, a channel without a host, or one switched off (unless forced)', async () => {
    state.defaultKey = null;
    expect(await sendEmail({ to: 'a@example.test', subject: 'S', text: 'T' })).toEqual({ delivered: false, mode: 'log' });
    state.channels = [channel('platform', { smtp: { ...channel('platform').smtp, host: '' } }), channel('mail0001', { enabled: false })];
    expect(await sendEmail({ to: 'a@example.test', subject: 'S', text: 'T', channelKey: 'platform' })).toEqual({ delivered: false, mode: 'log' });
    expect(await sendEmail({ to: 'a@example.test', subject: 'S', text: 'T', channelKey: 'mail0001' })).toEqual({ delivered: false, mode: 'log' });
    expect(await sendEmail({ to: 'a@example.test', subject: 'S', text: 'T', channelKey: 'mail0001', force: true })).toEqual({ delivered: true, mode: 'smtp' });
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it('reads nothing in a text as HTML, and links a line that is only an address', async () => {
    await sendEmail({ to: 'a@example.test', subject: 'S', text: '<img src=x> & "b"\nhttps://app.test/a?x=1&y=2' });
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      html: '&lt;img src=x&gt; &amp; &quot;b&quot;<br/><a href="https://app.test/a?x=1&amp;y=2">https://app.test/a?x=1&amp;y=2</a>',
    }));
    await sendEmail({ to: 'a@example.test', subject: 'S', text: 'T', html: '<b>own</b>' });
    expect(sendMail).toHaveBeenLastCalledWith(expect.objectContaining({ html: '<b>own</b>' }));
  });

  it('reports whether a channel can send', async () => {
    expect(await isSmtpConfigured()).toBe(true);
    state.channels = [channel('platform', { enabled: false })];
    expect(await isSmtpConfigured()).toBe(false);
  });
});
