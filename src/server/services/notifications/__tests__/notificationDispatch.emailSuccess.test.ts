import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The successful-EMAIL-send branch of `dispatchNotification` can't be exercised in a real-DB
 * integration test in this repo: doing so would require `bootstrapAuthE2eEnvironment`'s app-settings
 * cache init, which creates or changes schema (see `notificationDispatch.test.ts`'s own comment). This mocked unit test
 * — same style as `userNotification.service.test.ts` — covers exactly the one branch that leaves
 * uncovered otherwise: a successful `sendEmail` must short-circuit before the IN_APP fallback.
 */
const getUserNotificationPreference = vi.fn();
const queueNotificationDigestItem = vi.fn();
const createUserNotification = vi.fn();
const findUserIdEmail = vi.fn();
const sendEmail = vi.fn();
const listRoleMemberSummaries = vi.fn();
const createUserMessageDispatch = vi.fn(async () => ({ id: 1 }));

vi.mock('../userMessageDispatch.service', () => ({
  createUserMessageDispatch: (...args: unknown[]) => createUserMessageDispatch(...args),
  mergeDispatchMetadata: (metadata: unknown, link: { dispatchId: number; correlationId: string }) => ({
    ...(metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata : {}),
    msgiDispatchId: link.dispatchId,
    msgiCorrelationId: link.correlationId,
  }),
  newMessageDispatchCorrelationId: () => 'corr-test',
}));

vi.mock('../../../domain/users/userNotificationPreferenceRepository', () => ({
  getUserNotificationPreference: (...args: unknown[]) => getUserNotificationPreference(...args),
}));
vi.mock('../../../domain/users/userNotificationDigestRepository', () => ({
  queueNotificationDigestItem: (...args: unknown[]) => queueNotificationDigestItem(...args),
}));
vi.mock('../userNotification.service', () => ({
  createUserNotification: (...args: unknown[]) => createUserNotification(...args),
  parseNotificationUserId: (v: unknown) => (typeof v === 'number' ? v : null),
}));
vi.mock('../../../domain/users/userRepository', () => ({
  findUserIdEmail: (...args: unknown[]) => findUserIdEmail(...args),
}));
vi.mock('../../../domain/users/userRoleRepository', () => ({
  listRoleMemberSummaries: (...args: unknown[]) => listRoleMemberSummaries(...args),
}));
vi.mock('../../email/email.service', () => ({
  sendEmail: (...args: unknown[]) => sendEmail(...args),
  buildAppLink: (path: string) => `https://app.test${path}`,
}));

import { dispatchNotification } from '../notificationDispatch';

describe('dispatchNotification — successful EMAIL send (mocked, HWF-4.2)', () => {
  beforeEach(() => {
    createUserNotification.mockResolvedValue({ id: 99 });
    createUserMessageDispatch.mockResolvedValue({ id: 1 });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('a successful sendEmail short-circuits before the IN_APP fallback', async () => {
    getUserNotificationPreference.mockResolvedValue({ channel: 'EMAIL', digest: false });
    findUserIdEmail.mockResolvedValue({ id: 7, email: 'user@example.test' });
    sendEmail.mockResolvedValue({ delivered: true, mode: 'smtp' });

    await dispatchNotification({ userId: 7, title: 'Hi', body: 'Body', eventType: 'workflow.comment' });

    expect(sendEmail).toHaveBeenCalledWith({ to: 'user@example.test', subject: 'Hi', text: 'Body', channelKey: 'platform' });
    expect(createUserNotification).not.toHaveBeenCalled();
    expect(queueNotificationDigestItem).not.toHaveBeenCalled();
    expect(createUserMessageDispatch).toHaveBeenCalledWith(expect.objectContaining({
      userId: 7,
      channel: 'EMAIL:platform',
      deliveryStatus: 'sent',
    }));
  });

  it('a thrown sendEmail error still falls back to IN_APP (mocked equivalent of the real-DB failure test)', async () => {
    getUserNotificationPreference.mockResolvedValue({ channel: 'EMAIL', digest: false });
    findUserIdEmail.mockResolvedValue({ id: 7, email: 'user@example.test' });
    sendEmail.mockRejectedValue(new Error('SMTP auth failed'));

    await dispatchNotification({ userId: 7, title: 'Hi', body: 'Body', eventType: 'workflow.comment' });

    expect(createUserNotification).toHaveBeenCalledWith(expect.objectContaining({ userId: 7, title: 'Hi', body: 'Body', source: 'workflow.comment' }));
  });

  it('an email that was only logged is not a sent one: it falls back to IN_APP', async () => {
    getUserNotificationPreference.mockResolvedValue({ channel: 'EMAIL', digest: false });
    findUserIdEmail.mockResolvedValue({ id: 7, email: 'user@example.test' });
    sendEmail.mockResolvedValue({ delivered: false, mode: 'log' });

    await dispatchNotification({ userId: 7, title: 'Hi', body: 'Body', eventType: 'workflow.comment' });

    expect(createUserNotification).toHaveBeenCalled();
    expect(createUserMessageDispatch).toHaveBeenCalledWith(expect.objectContaining({ channel: 'EMAIL:platform', deliveryStatus: 'failed' }));
  });
});

describe('dispatchNotification — the preference for all notifications', () => {
  const forAll = (digest: boolean) => async (_userId: number, eventType: string) => (eventType === '*' ? { channel: 'EMAIL', digest } : undefined);
  const notice = { userId: 7, title: 'Note', body: 'Body', href: '/notes/my-notes/1', eventType: 'notes.opened' };

  beforeEach(() => {
    createUserNotification.mockResolvedValue({ id: 99 });
    createUserMessageDispatch.mockResolvedValue({ id: 1 });
    findUserIdEmail.mockResolvedValue({ id: 7, email: 'user@example.test' });
    sendEmail.mockResolvedValue({ delivered: true, mode: 'smtp' });
  });
  afterEach(() => vi.clearAllMocks());

  it('keeps the notification in the panel and sends a copy with its address', async () => {
    getUserNotificationPreference.mockImplementation(forAll(false));
    await dispatchNotification(notice);
    expect(createUserNotification).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ text: 'Body\n\nhttps://app.test/notes/my-notes/1' }));
    expect(createUserMessageDispatch).toHaveBeenCalledWith(expect.objectContaining({ channel: 'EMAIL:platform', deliveryStatus: 'sent' }));
  });

  it('records a failed copy and shows the notification once', async () => {
    getUserNotificationPreference.mockImplementation(forAll(false));
    sendEmail.mockRejectedValue(new Error('SMTP auth failed'));
    await dispatchNotification(notice);
    expect(createUserNotification).toHaveBeenCalledTimes(1);
    expect(createUserMessageDispatch).toHaveBeenCalledWith(expect.objectContaining({ channel: 'EMAIL:platform', deliveryStatus: 'failed', errorSummary: 'SMTP auth failed' }));
  });

  it('puts the copy in the daily digest', async () => {
    getUserNotificationPreference.mockImplementation(forAll(true));
    await dispatchNotification(notice);
    expect(createUserNotification).toHaveBeenCalledTimes(1);
    expect(queueNotificationDigestItem).toHaveBeenCalledTimes(1);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('does not add a copy where the event type has its own preference', async () => {
    getUserNotificationPreference.mockImplementation(async (_userId: number, eventType: string) => ({ channel: eventType === '*' ? 'EMAIL' : 'IN_APP', digest: false }));
    await dispatchNotification(notice);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('links only a path of this application', async () => {
    getUserNotificationPreference.mockImplementation(forAll(false));
    for (const href of ['//evil.test/x', 'https://evil.test', 'javascript:alert(1)', 'my-inbox', null]) {
      await dispatchNotification({ ...notice, href });
      expect(sendEmail).toHaveBeenLastCalledWith(expect.objectContaining({ text: 'Body' }));
    }
  });
});
