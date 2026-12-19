import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OPERATOR_DIRECT_MESSAGE_EVENT_TYPE } from '../../../../shared/notifications/operatorDirectMessage';
import { sendOperatorDirectMessage } from '../operatorDirectMessage.service';

const dispatchNotification = vi.fn(async (..._args: unknown[]) => undefined);
const dispatchNotificationExplicitChannels = vi.fn(async (..._args: unknown[]) => undefined);
const findUserIdEmailUsername = vi.fn(async (..._args: unknown[]) => ({ id: 2, email: 'a@b.c', username: 'alice' }));

vi.mock('../notificationDispatch', () => ({
  dispatchNotification: (...args: unknown[]) => dispatchNotification(...args),
  dispatchNotificationExplicitChannels: (...args: unknown[]) => dispatchNotificationExplicitChannels(...args),
}));

vi.mock('../../../domain/users/userRepository', () => ({
  findUserIdEmailUsername: (...args: unknown[]) => findUserIdEmailUsername(...args),
}));

describe('sendOperatorDirectMessage', () => {
  beforeEach(() => {
    dispatchNotification.mockClear();
    dispatchNotificationExplicitChannels.mockClear();
    findUserIdEmailUsername.mockClear();
  });

  it('dispatches operator.direct notification to the recipient', async () => {
    await sendOperatorDirectMessage({
      recipientUserId: 2,
      title: 'Hello',
      body: 'Please review.',
      senderUserId: 1,
    });

    expect(dispatchNotification).toHaveBeenCalledWith({
      userId: 2,
      title: 'Hello',
      body: 'Please review.',
      href: null,
      eventType: OPERATOR_DIRECT_MESSAGE_EVENT_TYPE,
      severity: 'info',
      metadata: { operatorSenderUserId: 1 },
    });
  });

  it('uses explicit channels when EMAIL is requested', async () => {
    await sendOperatorDirectMessage({
      recipientUserId: 2,
      title: 'Hello',
      body: 'Please review.',
      senderUserId: 1,
      channels: ['IN_APP', 'EMAIL'],
    });

    expect(dispatchNotification).not.toHaveBeenCalled();
    expect(dispatchNotificationExplicitChannels).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 2,
        eventType: OPERATOR_DIRECT_MESSAGE_EVENT_TYPE,
        channels: ['IN_APP', 'EMAIL'],
      }),
    );
  });

  it('rejects missing title', async () => {
    await expect(sendOperatorDirectMessage({
      recipientUserId: 2,
      title: '   ',
      body: 'Body',
      senderUserId: 1,
    })).rejects.toMatchObject({ code: 'TITLE_REQUIRED', status: 400 });
    expect(dispatchNotification).not.toHaveBeenCalled();
  });
});