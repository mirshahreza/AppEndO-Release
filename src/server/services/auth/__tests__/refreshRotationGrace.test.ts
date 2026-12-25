import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hashToken, signRefreshToken } from '../token.service';
import type { AuthUser } from '../types';

vi.mock('../../../domain/users/userTokenVersion', () => ({ readTokenVersion: vi.fn(async () => 0) }));
vi.mock('../../../domain/auth/authRefreshTokenRepository', () => ({
  consumeRefreshToken: vi.fn(async () => true),
  findRefreshTokenByJti: vi.fn(),
  persistRefreshToken: vi.fn(),
  revokeRefreshToken: vi.fn(),
  findRefreshTokenSession: vi.fn(),
  listRefreshTokensForUser: vi.fn(),
  revokeAllUserRefreshTokensExcept: vi.fn(),
}));

vi.mock('../../../domain/users/userRepository', () => ({
  findAuthUserById: vi.fn(),
}));

vi.mock('../../../domain/users/userRolesCache', () => ({
  setCachedUserRoles: vi.fn(),
}));

vi.mock('../sessionAudit.service', () => ({
  logAuthEvent: vi.fn(),
}));

import { consumeRefreshToken, findRefreshTokenByJti, persistRefreshToken } from '../../../domain/auth/authRefreshTokenRepository';
import { findAuthUserById } from '../../../domain/users/userRepository';
import { REFRESH_ROTATION_GRACE_MS, refreshSession, resetRefreshRotationGraceForTests } from '../refreshToken.service';

const user: AuthUser = {
  id: 7,
  email: 'admin@append.os',
  role: 'ADMIN',
  roles: ['ADMIN'],
};

const audit = { userAgent: 'test', ipAddress: '127.0.0.1' };

describe('refresh token rotation grace', () => {
  it('keeps the reuse window at 30 seconds', () => {
    expect(REFRESH_ROTATION_GRACE_MS).toBe(30_000);
  });

  beforeEach(() => {
    resetRefreshRotationGraceForTests();
    vi.mocked(findRefreshTokenByJti).mockReset();
    vi.mocked(persistRefreshToken).mockReset();
    vi.mocked(consumeRefreshToken).mockReset().mockResolvedValue(true);
    vi.mocked(findAuthUserById).mockReset();
    vi.mocked(findAuthUserById).mockResolvedValue({
      id: user.id,
      email: user.email,
      role: user.role,
      roles: user.roles,
    } as never);
  });

  it('returns the same new session when two refreshes overlap', async () => {
    const current = signRefreshToken(user, 'jti-current');
    vi.mocked(findRefreshTokenByJti).mockResolvedValue({
      token_jti: 'jti-current',
      user_id: user.id,
      token_hash: hashToken(current),
      expires_at: Date.now() + 60_000,
      revoked_at: null,
      replaced_by_jti: null,
    });

    const [first, second] = await Promise.all([
      refreshSession(current, audit),
      refreshSession(current, audit),
    ]);

    expect(first.cookies.refreshToken).toBe(second.cookies.refreshToken);
    expect(first.body.accessToken).toBe(second.body.accessToken);
    expect(consumeRefreshToken).toHaveBeenCalledTimes(1);
    expect(persistRefreshToken).toHaveBeenCalledTimes(1);
  });

  it('replays a just-rotated session for about 30s instead of 401', async () => {
    const current = signRefreshToken(user, 'jti-once');
    vi.mocked(findRefreshTokenByJti).mockResolvedValue({
      token_jti: 'jti-once',
      user_id: user.id,
      token_hash: hashToken(current),
      expires_at: Date.now() + 60_000,
      revoked_at: null,
      replaced_by_jti: null,
    });

    const first = await refreshSession(current, audit);
    vi.mocked(findRefreshTokenByJti).mockResolvedValue({
      token_jti: 'jti-once',
      user_id: user.id,
      token_hash: hashToken(current),
      expires_at: Date.now() + 60_000,
      revoked_at: new Date(),
      replaced_by_jti: 'jti-next',
    });

    const replay = await refreshSession(current, audit);
    expect(replay.cookies.refreshToken).toBe(first.cookies.refreshToken);
    expect(persistRefreshToken).toHaveBeenCalledTimes(1);
  });
});
