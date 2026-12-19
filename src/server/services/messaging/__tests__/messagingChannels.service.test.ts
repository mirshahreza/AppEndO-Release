import { beforeEach, describe, expect, it, vi } from 'vitest';

import { normalizePlatformMessagingConfig } from '../../../../shared/api/contracts/messaging/normalizers';
import type { PlatformMessagingConfig } from '../../../../shared/api/contracts/messaging/types';

const state: { config: PlatformMessagingConfig; pushJson: Record<string, string> } = {
  config: normalizePlatformMessagingConfig({ version: 2, channels: [] }),
  pushJson: {},
};

vi.mock('../messagingSettings', () => ({
  MessagingSettingsError: class extends Error {},
  readMessagingConfig: () => state.config,
  readPushServiceAccountJson: async (key: string) => state.pushJson[key] ?? null,
  findMessagingChannelByDispatchKey: (channel: string) => state.config.channels.find((item) => `${item.kind}:${item.key}` === channel),
  readHttpChannelSecrets: async () => ({}),
  recordMessagingChannelTest: async () => undefined,
}));

vi.mock('../../email/email.service', () => ({
  sendEmail: async () => ({ delivered: true, mode: 'smtp' }),
}));

vi.mock('../../../domain/users/userRepository', () => ({
  findUserMessagingContact: async () => undefined,
}));

const { listMessagingChannelOptions } = await import('../messagingChannels.service');

const contact = { id: '7', username: 'ali', email: '', mobile: '0912' };

describe('listMessagingChannelOptions', () => {
  beforeEach(() => {
    state.pushJson = { app00002: '{}' };
    state.config = normalizePlatformMessagingConfig({
      version: 2,
      channels: [
        { kind: 'IN_APP', key: 'platform', name: 'In-app', enabled: true },
        { kind: 'EMAIL', key: 'platform', name: 'Email', enabled: true, smtp: { host: 'smtp.example.com', port: 587, fromEmail: 'a@example.com' } },
        { kind: 'PUSH', key: 'app00001', name: 'Shop app', enabled: true },
        { kind: 'PUSH', key: 'app00002', name: 'Driver app', enabled: true },
        { kind: 'HTTP', key: 'sms00001', name: 'Main SMS', enabled: true, recipientField: 'mobile' },
        { kind: 'HTTP', key: 'mail0001', name: 'Mail API', enabled: true, recipientField: 'email' },
        { kind: 'HTTP', key: 'off00001', name: 'Old', enabled: false, recipientField: 'none' },
      ],
    });
  });

  it('lists switched-on channel instances with whether they reach the recipient', async () => {
    const options = await listMessagingChannelOptions(contact);
    expect(options).toEqual([
      { channel: 'IN_APP:platform', kind: 'IN_APP', name: 'In-app', available: true, reason: null },
      { channel: 'EMAIL:platform', kind: 'EMAIL', name: 'Email', available: false, reason: 'RECIPIENT_NO_EMAIL' },
      { channel: 'PUSH:app00001', kind: 'PUSH', name: 'Shop app', available: false, reason: 'PUSH_NOT_CONFIGURED' },
      { channel: 'PUSH:app00002', kind: 'PUSH', name: 'Driver app', available: true, reason: null },
      { channel: 'HTTP:sms00001', kind: 'HTTP', name: 'Main SMS', available: true, reason: null },
      { channel: 'HTTP:mail0001', kind: 'HTTP', name: 'Mail API', available: false, reason: 'RECIPIENT_NO_EMAIL' },
    ]);
  });

  it('hides channels that are off and reports SMTP that is not set up', async () => {
    state.config = {
      ...state.config,
      channels: state.config.channels.map((channel) => {
        if (channel.kind === 'IN_APP' || channel.kind === 'PUSH') return { ...channel, enabled: false };
        if (channel.kind === 'EMAIL') return { ...channel, smtp: { ...channel.smtp, host: '' } };
        return channel;
      }),
    };
    const options = await listMessagingChannelOptions(null);
    expect(options.map((option) => [option.channel, option.reason])).toEqual([
      ['EMAIL:platform', 'SMTP_NOT_CONFIGURED'],
      ['HTTP:sms00001', null],
      ['HTTP:mail0001', null],
    ]);
  });
});
