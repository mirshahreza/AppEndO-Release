import crypto from 'crypto';
import {
  consumeRefreshToken,
  findRefreshTokenByJti,
  findRefreshTokenSession,
  listRefreshTokensForUser,
  persistRefreshToken as persistRefreshTokenRow,
  revokeAllUserRefreshTokensExcept,
  revokeRefreshToken as revokeRefreshTokenRow,
} from '../../domain/auth/authRefreshTokenRepository';
import { findAuthUserById } from '../../domain/users/userRepository';
import { readTokenVersion } from '../../domain/users/userTokenVersion';
import { setCachedUserRoles } from '../../domain/users/userRolesCache';
import { HttpError } from '../../errors/HttpError';
import { verifyRefreshToken } from '../../middleware/auth.middleware';
import type { AuthAuditContext } from '../../types/requestContext';
import { assertMayManageUser } from '../users/assertMayManageUser';
import { logAuthEvent } from './sessionAudit.service';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS } from '../../constants/auth';
import { hashToken, signAccessToken, signRefreshToken } from './token.service';
import type { AuthUser, LoginAsActor, SessionClaims, SessionCookies } from './types';

const persistRefreshToken = async (
  audit: AuthAuditContext,
  userId: number,
  jti: string,
  refreshToken: string,
  actor?: LoginAsActor,
): Promise<void> => {
  await persistRefreshTokenRow({
    userId,
    jti,
    tokenHash: hashToken(refreshToken),
    expiresAt: actor ? actor.sessionEndsAt * 1000 : Date.now() + (REFRESH_TOKEN_TTL_SECONDS * 1000),
    userAgent: audit.userAgent || null,
    ipAddress: audit.ipAddress || null,
  });
};

/** Every call follows a full sign-in, or is a login-as, where the person at the keyboard is not the user. */
const claimsOfNewSession = async (userId: number, actor?: LoginAsActor, signedInAt?: number): Promise<SessionClaims> => {
  const now = Math.floor(Date.now() / 1000);
  return {
    ...(actor ? { actor } : { authTime: Math.min(now, signedInAt ?? now) }),
    tokenVersion: (await readTokenVersion(userId)) ?? 0,
  };
};

export const issueSessionTokens = async (
  audit: AuthAuditContext,
  sessionUser: AuthUser,
  auditMetadata?: Record<string, unknown>,
  actor?: LoginAsActor,
  signedInAt?: number,
): Promise<SessionCookies> => {
  const claims = await claimsOfNewSession(sessionUser.id, actor, signedInAt);
  const accessToken = signAccessToken(sessionUser, claims);
  const refreshJti = crypto.randomUUID();
  const refreshToken = signRefreshToken(sessionUser, refreshJti, claims);

  await persistRefreshToken(audit, sessionUser.id, refreshJti, refreshToken, actor);
  await logAuthEvent(audit, 'LOGIN_SUCCESS', {
    userId: sessionUser.id,
    email: sessionUser.email,
    success: true,
    metadata: { refreshJti, ...auditMetadata },
  });

  return { accessToken, refreshToken };
};

/** A just-rotated refresh token may be presented again by a second tab. */
export const REFRESH_ROTATION_GRACE_MS = 30_000;

type RefreshSessionResult = {
  cookies: SessionCookies;
  body: {
    success: true;
    accessToken: string;
    tokenType: 'Bearer';
    expiresIn: number;
  };
};

const recentRotationByPreviousJti = new Map<string, { result: RefreshSessionResult; expiresAt: number }>();
const refreshInflightByJti = new Map<string, Promise<RefreshSessionResult>>();

export const resetRefreshRotationGraceForTests = (): void => {
  recentRotationByPreviousJti.clear();
  refreshInflightByJti.clear();
};

const readRecentRotation = (jti: string): RefreshSessionResult | null => {
  const cached = recentRotationByPreviousJti.get(jti);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    recentRotationByPreviousJti.delete(jti);
    return null;
  }
  return cached.result;
};

/** An entry holds live tokens, so it must not outlast the grace time. */
const dropExpiredRotations = (): void => {
  const now = Date.now();
  for (const [jti, cached] of recentRotationByPreviousJti) {
    if (cached.expiresAt > now) break;
    recentRotationByPreviousJti.delete(jti);
  }
};

export const refreshSession = async (refreshToken: string | undefined, audit: AuthAuditContext) => {
  if (!refreshToken) {
    throw new HttpError(401, 'Missing refresh token.', { clearCookies: true });
  }
  const jti = verifyRefreshToken(refreshToken)?.jti ?? '';
  if (jti) {
    const inflight = refreshInflightByJti.get(jti);
    if (inflight) return inflight;
    const recent = readRecentRotation(jti);
    if (recent) return recent;
  }
  const promise = rotateRefreshSession(refreshToken, audit).then((result) => {
    if (jti) {
      dropExpiredRotations();
      recentRotationByPreviousJti.set(jti, {
        result,
        expiresAt: Date.now() + REFRESH_ROTATION_GRACE_MS,
      });
    }
    return result;
  });
  if (jti) {
    refreshInflightByJti.set(jti, promise);
  }
  try {
    return await promise;
  } finally {
    if (jti && refreshInflightByJti.get(jti) === promise) {
      refreshInflightByJti.delete(jti);
    }
  }
};

const endSession = (message: string): HttpError => new HttpError(401, message, { clearCookies: true });

/** The person behind a login-as session may still act as the user: not locked, and still above them. */
const assertActorMayContinue = async (actorUserId: number, target: { id: number; roles: string[] }): Promise<void> => {
  const actor = await findAuthUserById(actorUserId);
  if (!actor || actor.locked) throw endSession('The login-as session has ended.');
  try {
    assertMayManageUser({ userId: actor.id, roles: actor.roles }, target);
  } catch {
    throw endSession('The login-as session has ended.');
  }
};

const rotateRefreshSession = async (refreshToken: string, requestAudit: AuthAuditContext): Promise<RefreshSessionResult> => {
  const payload = verifyRefreshToken(refreshToken);
  if (!payload?.jti) {
    await logAuthEvent(requestAudit, 'REFRESH_FAILED', {
      success: false,
      reason: 'Invalid refresh token payload/signature',
    });
    throw endSession('Invalid refresh token.');
  }
  const userId = Number(payload.sub);
  const audit: AuthAuditContext = payload.actorUserId === undefined
    ? requestAudit
    : { ...requestAudit, actorUserId: payload.actorUserId };

  const tokenRow = await findRefreshTokenByJti(payload.jti);
  const known = tokenRow && tokenRow.user_id === userId && tokenRow.token_hash === hashToken(refreshToken)
    ? tokenRow
    : undefined;

  if (known?.revoked_at && known.replaced_by_jti) {
    // Another tab or node exchanged it moments ago: this browser already has, or is getting, the new cookies.
    if (Date.now() - known.revoked_at.getTime() <= REFRESH_ROTATION_GRACE_MS) {
      throw new HttpError(401, 'Refresh token was just exchanged.');
    }
    // Two holders of one token: one of them stole it, and nothing tells which (RFC 9700, 4.14.2).
    const revokedCount = await revokeAllUserRefreshTokensExcept(userId, null);
    await logAuthEvent(audit, 'REFRESH_REUSE_DETECTED', {
      email: payload.email,
      userId,
      success: false,
      reason: 'An exchanged refresh token was used again. Every session of the user was closed.',
      metadata: { jti: payload.jti, revokedCount },
    });
    throw endSession('Refresh token expired or revoked.');
  }

  if (!known || known.revoked_at || Number(known.expires_at) <= Date.now()) {
    await logAuthEvent(audit, 'REFRESH_FAILED', {
      email: payload.email,
      userId,
      success: false,
      reason: 'Refresh token expired or revoked',
    });
    throw endSession('Refresh token expired or revoked.');
  }

  const user = await findAuthUserById(userId);
  if (!user) {
    throw endSession('User not found.');
  }
  if (user.locked) {
    await revokeAllUserRefreshTokensExcept(userId, null);
    await logAuthEvent(audit, 'REFRESH_FAILED', {
      email: user.email,
      userId,
      success: false,
      reason: 'Account locked',
    });
    throw endSession('Refresh token expired or revoked.');
  }

  let actor: LoginAsActor | undefined;
  if (payload.actorUserId !== undefined) {
    await assertActorMayContinue(payload.actorUserId, { id: user.id, roles: user.roles });
    actor = { userId: payload.actorUserId, sessionEndsAt: payload.exp ?? 0 };
  }

  const sessionUser: AuthUser = {
    id: user.id,
    email: user.email,
    role: user.role,
    roles: user.roles,
    mustChangePassword: user.must_change_password,
  };

  const nextJti = crypto.randomUUID();
  // A refresh proves nothing about the person, so the time of their sign-in stays as it was.
  const claims: SessionClaims = {
    ...(actor ? { actor } : { authTime: payload.authTime }),
    tokenVersion: (await readTokenVersion(user.id)) ?? 0,
  };
  const nextAccessToken = signAccessToken(sessionUser, claims);
  const nextRefreshToken = signRefreshToken(sessionUser, nextJti, claims);

  // The new token is stored first, so closing every session at this moment closes it too. Then one UPDATE
  // decides which request exchanges the old token, on any number of nodes.
  await persistRefreshToken(audit, user.id, nextJti, nextRefreshToken, actor);
  if (!(await consumeRefreshToken(payload.jti, nextJti))) {
    await revokeRefreshTokenRow(nextJti);
    throw new HttpError(401, 'Refresh token was just exchanged.');
  }
  await setCachedUserRoles(user.id, user.roles);
  await logAuthEvent(audit, 'REFRESH_SUCCESS', {
    userId: user.id,
    email: user.email,
    success: true,
    metadata: { previousJti: payload.jti, nextJti },
  });

  return {
    cookies: { accessToken: nextAccessToken, refreshToken: nextRefreshToken },
    body: {
      success: true as const,
      accessToken: nextAccessToken,
      tokenType: 'Bearer' as const,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    },
  };
};

/**
 * #327 M2 — the user just proved again who they are: the session goes on with new tokens and a new
 * `auth_time`. The old refresh token is exchanged, so another tab that holds it follows as after a refresh.
 */
export const renewSessionAfterReauth = async (
  user: AuthUser,
  refreshToken: string | undefined,
  audit: AuthAuditContext,
): Promise<SessionCookies> => {
  const claims = await claimsOfNewSession(user.id);
  const jti = crypto.randomUUID();
  const next = signRefreshToken(user, jti, claims);
  await persistRefreshToken(audit, user.id, jti, next);
  const previous = refreshToken ? verifyRefreshToken(refreshToken) : null;
  if (previous?.jti && Number(previous.sub) === user.id) await consumeRefreshToken(previous.jti, jti);
  return { accessToken: signAccessToken(user, claims), refreshToken: next };
};

export const logoutSession = async (refreshToken: string | undefined, audit: AuthAuditContext) => {
  const payload = refreshToken ? verifyRefreshToken(refreshToken) : null;
  if (payload?.jti) {
    await revokeRefreshTokenRow(payload.jti);
    await logAuthEvent(
      payload.actorUserId === undefined ? audit : { ...audit, actorUserId: payload.actorUserId },
      'LOGOUT',
      {
        userId: Number(payload.sub),
        email: payload.email,
        success: true,
        metadata: { jti: payload.jti },
      },
    );
  }

  return {
    clearCookies: true,
    body: { success: true as const },
  };
};

export const listUserSessions = async (input: {
  requesterId: number;
  requestedUserId: number;
  hasAdmin: boolean;
  currentJti: string | null;
}) => {
  const { requesterId, requestedUserId, hasAdmin, currentJti } = input;
  const targetUserId = hasAdmin ? requestedUserId : requesterId;

  const items = await listRefreshTokensForUser(targetUserId);

  return {
    body: {
      success: true as const,
      items: items.map((item) => ({
        jti: item.token_jti,
        userId: item.user_id,
        createdAt: item.created_at,
        expiresAt: item.expires_at,
        revokedAt: item.revoked_at,
        replacedByJti: item.replaced_by_jti,
        userAgent: item.user_agent,
        ipAddress: item.ip_address,
        isCurrent: currentJti ? currentJti === item.token_jti : false,
      })),
    },
  };
};

export const revokeUserSession = async (input: {
  requesterId: number;
  jti: string;
  hasAdmin: boolean;
  actorEmail?: string;
  audit: AuthAuditContext;
}) => {
  const { requesterId, jti, hasAdmin, actorEmail, audit } = input;

  const sessionRow = await findRefreshTokenSession(jti);
  if (!sessionRow) {
    throw new HttpError(404, 'Session not found.');
  }

  if (!hasAdmin && Number(sessionRow.user_id) !== requesterId) {
    throw new HttpError(403, 'Forbidden.');
  }

  if (!sessionRow.revoked_at) {
    await revokeRefreshTokenRow(jti);
  }

  await logAuthEvent(audit, 'SESSION_REVOKE', {
    userId: Number(sessionRow.user_id),
    email: actorEmail,
    success: true,
    metadata: { jti },
  });

  return { body: { success: true as const } };
};

export const revokeAllUserSessions = async (input: {
  requesterId: number;
  requestedUserId: number;
  hasAdmin: boolean;
  exceptCurrent: boolean;
  currentJti: string | null;
  actorEmail?: string;
  audit: AuthAuditContext;
}) => {
  const {
    requesterId,
    requestedUserId,
    hasAdmin,
    exceptCurrent,
    currentJti,
    actorEmail,
    audit,
  } = input;

  const targetUserId = hasAdmin ? requestedUserId : requesterId;

  const revokedCount = await revokeAllUserRefreshTokensExcept(
    targetUserId,
    exceptCurrent ? currentJti : null,
  );

  await logAuthEvent(audit, 'SESSION_REVOKE_ALL', {
    userId: targetUserId,
    email: actorEmail,
    success: true,
    metadata: { exceptCurrent, changed: revokedCount },
  });

  const clearCookies = !exceptCurrent || requesterId === targetUserId;

  return {
    clearCookies,
    body: { success: true as const, revokedCount },
  };
};
