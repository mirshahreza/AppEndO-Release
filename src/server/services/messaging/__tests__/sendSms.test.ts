import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  normalizePlatformMessagingConfig,
  resolveSmsChannelKey,
} from '../../../../shared/api/contracts/messaging/normalizers';
import type { PlatformMessagingConfig } from '../../../../shared/api/contracts/messaging/types';

const state: { config: PlatformMessagingConfig; sent: { channel: string; mobile: string; body: string }[] } = {
  config: normalizePlatformMessagingConfig({ version: 2, channels: [] }),
  sent: [],
};

vi.mock('../messagingSettings', () => ({
  readMessagingConfig: () => state.config,
  findHttpChannel: (key: string) => state.config.channels.find((channel) => channel.kind === 'HTTP' && channel.key === key),
  readHttpChannelSecrets: async () => ({}),
}));

vi.mock('../sendHttpChannel', () => ({
  sendHttpChannel: async (channel: { key: string }, message: { recipient: { mobile: string }; body: string }) => {
    state.sent.push({ channel: channel.key, mobile: message.recipient.mobile, body: message.body });
    return { ok: true, status: 200, responseSnippet: 'ok', durationMs: 1, error: null };
  },
}));

const { sendSms } = await import('../sendSms');

const channels = [
  { kind: 'HTTP', key: 'smsmain1', name: 'Main SMS', enabled: true, recipientField: 'mobile' },
  { kind: 'HTTP', key: 'smsport4', name: 'SMS port 4', enabled: true, recipientField: 'mobile' },
  { kind: 'HTTP', key: 'smsoff01', name: 'Old SMS', enabled: false, recipientField: 'mobile' },
  { kind: 'HTTP', key: 'mail0001', name: 'Mail API', enabled: true, recipientField: 'email' },
];

describe('SMS routing', () => {
  it('keeps only mobile channels, well-formed prefixes and the first of a repeated prefix', () => {
    const config = normalizePlatformMessagingConfig({
      version: 2,
      channels,
      sms: {
        channelKey: 'mail0001',
        prefixRoutes: [
          { prefix: '075', channelKey: 'smsport4' },
          { prefix: '075', channelKey: 'smsmain1' },
          { prefix: '07a', channelKey: 'smsmain1' },
          { prefix: '+964', channelKey: 'mail0001' },
          { prefix: '0770', channelKey: 'nothere1' },
        ],
      },
    });
    expect(config.sms).toEqual({ channelKey: null, prefixRoutes: [{ prefix: '075', channelKey: 'smsport4' }] });
  });

  it('picks the longest matching prefix, else the default channel', () => {
    const routing = {
      channelKey: 'smsmain1',
      prefixRoutes: [{ prefix: '07', channelKey: 'smsoff01' }, { prefix: '075', channelKey: 'smsport4' }],
    };
    expect(resolveSmsChannelKey(routing, ' 07501234567')).toBe('smsport4');
    expect(resolveSmsChannelKey(routing, '07701234567')).toBe('smsoff01');
    expect(resolveSmsChannelKey(routing, '09121234567')).toBe('smsmain1');
  });
});

describe('sendSms', () => {
  beforeEach(() => {
    state.sent = [];
    state.config = normalizePlatformMessagingConfig({
      version: 2,
      channels,
      sms: { channelKey: 'smsmain1', prefixRoutes: [{ prefix: '075', channelKey: 'smsport4' }, { prefix: '099', channelKey: 'smsoff01' }] },
    });
  });

  it('sends the message as the body on the routed channel', async () => {
    const result = await sendSms({ to: ' 07501234567 ', message: ' Welcome ' });
    expect(result).toMatchObject({ ok: true, status: 200, channelKey: 'smsport4', channelName: 'SMS port 4' });
    expect(state.sent).toEqual([{ channel: 'smsport4', mobile: '07501234567', body: 'Welcome' }]);
  });

  it('fails without sending when SMS is not set up, the channel is off, or input is empty', async () => {
    expect(await sendSms({ to: '0990000', message: 'x' })).toMatchObject({ ok: false, channelKey: 'smsoff01', error: 'The SMS channel "Old SMS" is turned off.' });
    expect(await sendSms({ to: '', message: 'x' })).toMatchObject({ ok: false, error: 'The phone number is empty.' });
    expect(await sendSms({ to: '0912', message: ' ' })).toMatchObject({ ok: false, error: 'The message is empty.' });
    state.config = normalizePlatformMessagingConfig({ version: 2, channels });
    expect(await sendSms({ to: '0912', message: 'x' })).toMatchObject({ ok: false, channelKey: null, error: expect.stringContaining('SMS is not set up') });
    expect(state.sent).toEqual([]);
  });
});
