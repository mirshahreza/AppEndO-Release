import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  sendEmail: vi.fn(async () => ({})),
  dispatch: vi.fn(async () => ({})),
  channel: { key: 'main', enabled: true } as { key: string; enabled: boolean } | null,
}));
vi.mock('../../email/email.service', () => ({ sendEmail: mocks.sendEmail }));
vi.mock('../../notifications/notificationDispatch', () => ({ dispatchNotificationExplicitChannels: mocks.dispatch }));
vi.mock('../../messaging/messagingSettings', () => ({ findDefaultMessagingChannel: () => mocks.channel }));
vi.mock('../../culture/userCulture.service', () => ({ userCultureContext: async () => ({ language: 'fa' }) }));
vi.mock('../../../../core/culture/serverText', () => ({ serverText: async (key: string, language: string) => `${language}:${key}` }));

import { notifyAccountChange } from '../accountChangeNotice.service';
import { waitForBackgroundWork } from '../authBackground';

describe('account change notices (#327 M4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.channel = { key: 'main', enabled: true };
  });

  it('tells the user in the app and by email, in their language, and the former address too', async () => {
    notifyAccountChange(7, 'email-changed', { formerEmail: 'old@example.test' });
    await waitForBackgroundWork();
    const [sent] = mocks.dispatch.mock.calls[0] as unknown as [{ userId: number; title: string; channels: string[] }];
    expect(sent).toMatchObject({ userId: 7, title: 'fa:auth.public.notice.emailChanged' });
    expect(sent.channels).toHaveLength(2);
    expect(mocks.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: 'old@example.test' }));
  });

  it('stays in the app when there is no email channel, and a failure does not reach the caller', async () => {
    mocks.channel = null;
    mocks.dispatch.mockRejectedValueOnce(new Error('down'));
    expect(() => notifyAccountChange(7, 'password-changed', { formerEmail: 'old@example.test' })).not.toThrow();
    await waitForBackgroundWork();
    expect((mocks.dispatch.mock.calls[0] as unknown as [{ channels: string[] }])[0].channels).toHaveLength(1);
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });
});
