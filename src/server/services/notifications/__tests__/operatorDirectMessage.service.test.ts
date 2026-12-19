import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OPERATOR_DIRECT_MESSAGE_EVENT_TYPE } from '../../../../shared/notifications/operatorDirectMessage';
import type { MessagingChannelOption } from '../../../../shared/api/contracts/messaging/types';
import { sendOperatorDirectMessage } from '../operatorDirectMessage.service';

const dispatchNotificationExplicitChannels = vi.fn(async (..._args: unknown[]) => [] as unknown[]);
const loadMessagingContact = vi.fn(async (..._args: unknown[]) => ({ id: '2', username: 'alice', email: 'a@b.c', mobile: '' }) as unknown);
let options: MessagingChannelOption[] = [];

vi.mock('../notificationDispatch', () => ({
  dispatchNotificationExplicitChannels: (...args: unknown[]) => dispatchNotificationExplicitChannels(...args),
}));

vi.mock('../../messaging/messagingChannels.service', () => ({
  loadMessagingContact: (...args: unknown[]) => loadMessagingContact(...args),
  listMessagingChannelOptions: async () => options,
  messagingChannelName: (channel: string) => (channel === 'HTTP:abcd1234' ? 'Main SMS' : channel),
}));

const option = (channel: MessagingChannelOption['channel'], available = true, reason: MessagingChannelOption['reason'] = null): MessagingChannelOption => ({
  channel,
  kind: channel.split(':')[0] as MessagingChannelOption['kind'],
  name: channel === 'HTTP:abcd1234' ? 'Main SMS' : channel,
  available,
  reason,
});

describe('sendOperatorDirectMessage', () => {
  beforeEach(() => {
    dispatchNotificationExplicitChannels.mockClear();
    loadMessagingContact.mockClear();
    options = [option('IN_APP:platform'), option('EMAIL:platform'), option('HTTP:abcd1234', false, 'RECIPIENT_NO_MOBILE')];
  });

  it('sends in-app only when no channel is given', async () => {
    await sendOperatorDirectMessage({ recipientUserId: 2, title: 'Hello', body: 'Please review.', senderUserId: 1 });

    expect(dispatchNotificationExplicitChannels).toHaveBeenCalledWith({
      userId: 2,
      title: 'Hello',
      body: 'Please review.',
      href: null,
      eventType: OPERATOR_DIRECT_MESSAGE_EVENT_TYPE,
      severity: 'info',
      metadata: { operatorSenderUserId: 1 },
      channels: ['IN_APP:platform'],
    });
  });

  it('sends on every chosen channel and returns the per-channel results', async () => {
    dispatchNotificationExplicitChannels.mockResolvedValueOnce([{ channel: 'IN_APP:platform', ok: true }, { channel: 'EMAIL:platform', ok: true }]);
    const results = await sendOperatorDirectMessage({
      recipientUserId: 2,
      title: 'Hello',
      body: 'Please review.',
      senderUserId: 1,
      channels: ['in_app:platform', 'EMAIL:platform', 'email:PLATFORM'],
    });

    expect(dispatchNotificationExplicitChannels).toHaveBeenCalledWith(expect.objectContaining({ channels: ['IN_APP:platform', 'EMAIL:platform'] }));
    expect(results).toHaveLength(2);
  });

  it('refuses a channel that is off, before anything is sent', async () => {
    await expect(sendOperatorDirectMessage({
      recipientUserId: 2,
      title: 'Hello',
      body: 'Body',
      senderUserId: 1,
      channels: ['IN_APP:platform', 'PUSH:app00001'],
    })).rejects.toMatchObject({ code: 'CHANNEL_DISABLED', status: 400 });
    expect(dispatchNotificationExplicitChannels).not.toHaveBeenCalled();
  });

  it('refuses an HTTP channel the recipient cannot be reached on', async () => {
    await expect(sendOperatorDirectMessage({
      recipientUserId: 2,
      title: 'Hello',
      body: 'Body',
      senderUserId: 1,
      channels: ['HTTP:abcd1234'],
    })).rejects.toMatchObject({ code: 'RECIPIENT_FIELD_MISSING', status: 400, message: expect.stringContaining('Main SMS') });
    expect(dispatchNotificationExplicitChannels).not.toHaveBeenCalled();
  });

  it('rejects an unknown channel key', async () => {
    await expect(sendOperatorDirectMessage({
      recipientUserId: 2,
      title: 'Hello',
      body: 'Body',
      senderUserId: 1,
      channels: ['EMAIL'],
    })).rejects.toMatchObject({ code: 'INVALID_CHANNEL', status: 400 });
  });

  it('rejects missing title', async () => {
    await expect(sendOperatorDirectMessage({
      recipientUserId: 2,
      title: '   ',
      body: 'Body',
      senderUserId: 1,
    })).rejects.toMatchObject({ code: 'TITLE_REQUIRED', status: 400 });
    expect(dispatchNotificationExplicitChannels).not.toHaveBeenCalled();
  });
});
