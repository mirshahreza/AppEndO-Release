import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../../errors/HttpError';

vi.mock('../../../domain/users/userRepository', () => ({
  deleteUser: vi.fn(),
  deleteUserProfile: vi.fn(),
  findAuthUserById: vi.fn(),
  findUserIdBuiltin: vi.fn(),
  revokeUserRefreshTokens: vi.fn(),
  updateUserLastLoginAt: vi.fn(),
}));

vi.mock('../../../domain/users/userProfileRepository', () => ({
  getLoginProfileSummary: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../attributes/requiredAttributes.service', () => ({
  resolveMissingRequiredAttributes: vi.fn(),
  formatMissingRequiredAttributesMessage: vi.fn(),
  REQUIRED_ATTRIBUTES_MISSING_CODE: 'REQUIRED_ATTRIBUTES_MISSING',
}));

vi.mock('../../attributes/sessionContext.service', () => ({
  resolveAndCacheSessionContext: vi.fn(async () => ({ clientContext: {} })),
}));

vi.mock('../../../domain/users/userRolesCache', () => ({
  setCachedUserRoles: vi.fn(),
}));

vi.mock('../loginAttempt.service', () => ({
  clearLoginFailures: vi.fn(),
  registerLoginFailure: vi.fn(),
  reserveOtpSend: vi.fn(async () => ({ blocked: false, retryAfterSeconds: 0 })),
  runLoginAttempt: vi.fn(async (_attempt: unknown, check: () => Promise<unknown>) => ({ result: await check() })),
}));

vi.mock('../refreshToken.service', () => ({
  issueSessionTokens: vi.fn(),
}));

vi.mock('../loginSession.service', () => ({
  assertRequiredAttributesOrThrow: vi.fn(),
  completeLoginSession: vi.fn(),
}));

vi.mock('../sessionAudit.service', () => ({
  logAuthEvent: vi.fn(),
}));

vi.mock('../authSettings.service', () => ({
  readAuthOtpSettings: vi.fn(() => ({
    enabled: false,
    channelEmail: true,
    expirySeconds: 300,
    maxAttempts: 5,
  })),
}));

vi.mock('../loginIdentifier.service', () => ({
  assertLoginMethodAllowed: vi.fn(),
  resolveUserByIdentifier: vi.fn(),
}));

vi.mock('../verification.service', () => ({
  assertEmailVerifiedForLogin: vi.fn(),
}));

import { findAuthUserById } from '../../../domain/users/userRepository';
import { issueSessionTokens } from '../refreshToken.service';
import { logAuthEvent } from '../sessionAudit.service';
import { loginAs } from '../login.service';

const audit = { ipAddress: '127.0.0.1', userAgent: 'vitest' };

const userWithRoles = (id: number, roles: string[]) => ({
  id,
  email: `u${id}@example.com`,
  username: `u${id}`,
  role: roles[0] ?? 'USER',
  roles,
  locked: false,
});

describe('loginAs — delegable permission (owner decision A2)', () => {
  beforeEach(() => {
    vi.mocked(issueSessionTokens).mockResolvedValue([] as never);
    vi.mocked(logAuthEvent).mockResolvedValue(undefined as never);
  });

  it('lets a delegated non-admin role log in as a regular user and audits LOGIN_AS', async () => {
    vi.mocked(findAuthUserById).mockResolvedValue(userWithRoles(9, ['USER']) as never);

    const result = await loginAs({ targetUserId: 9, actorUserId: 3, actorRoles: ['SUPPORT'], audit });

    expect(result.body.user.id).toBe(9);
    expect(logAuthEvent).toHaveBeenCalledWith(audit, 'LOGIN_AS', expect.objectContaining({ userId: 9 }));
  });

  it('refuses a non-admin actor who targets an admin user', async () => {
    vi.mocked(findAuthUserById).mockResolvedValue(userWithRoles(1, ['ADMIN']) as never);

    await expect(loginAs({ targetUserId: 1, actorUserId: 3, actorRoles: ['DEVELOPER'], audit }))
      .rejects.toMatchObject({ statusCode: 403 });
  });

  it('refuses a non-admin actor who targets a DEVELOPER, and a locked target (#327 A3)', async () => {
    vi.mocked(findAuthUserById).mockResolvedValue(userWithRoles(1, ['DEVELOPER']) as never);
    await expect(loginAs({ targetUserId: 1, actorUserId: 3, actorRoles: ['SUPPORT'], audit }))
      .rejects.toMatchObject({ statusCode: 403 });

    vi.mocked(findAuthUserById).mockResolvedValue({ ...userWithRoles(9, ['USER']), locked: true } as never);
    await expect(loginAs({ targetUserId: 9, actorUserId: 2, actorRoles: ['ADMIN'], audit }))
      .rejects.toMatchObject({ statusCode: 403 });
  });

  it('lets an admin log in as another admin', async () => {
    vi.mocked(findAuthUserById).mockResolvedValue(userWithRoles(1, ['ADMIN']) as never);

    const result = await loginAs({ targetUserId: 1, actorUserId: 2, actorRoles: ['ADMIN'], audit });

    expect(result.body.user.id).toBe(1);
  });
});
