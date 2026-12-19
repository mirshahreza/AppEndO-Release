import { beforeEach, describe, expect, it, vi } from 'vitest';

const logSpy = vi.hoisted(() => ({ info: vi.fn() }));

vi.mock('../../../../core/logging/Logger', () => ({
  logger: {
    info: logSpy.info,
  },
}));

import { auditContextualChatLaunch } from '../chatContextEntityLaunchAudit';

describe('auditContextualChatLaunch (CACL-Q10)', () => {
  beforeEach(() => {
    logSpy.info.mockClear();
  });

  it('writes a structured CaclLaunch info line', () => {
    auditContextualChatLaunch({
      auth: { userId: 7 } as never,
      contextEntity: { type: 'feedback', id: 31 },
      channel: 'agent',
      launchSource: 'feedback-inbox',
    });
    expect(logSpy.info).toHaveBeenCalledWith(
      'CaclLaunch',
      'User opened AppEndO with attached record',
      expect.objectContaining({
        userId: '7',
        entityType: 'feedback',
        entityId: 31,
        channel: 'agent',
        launchSource: 'feedback-inbox',
      }),
    );
  });
});