import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import {
  getAccessTokenSecret,
  getRefreshTokenSecret,
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
} from '../../constants/auth';
import type { AuthUser, LoginAsActor, SessionClaims } from './types';

export const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

/** #437 — the claim is present only while the user must change their password. */
const mustChangePasswordClaim = (user: AuthUser) => (user.mustChangePassword ? { mustChangePassword: true } : {});

/** RFC 8693 `act`: the token acts as `sub`, and this is who holds it. */
const actorClaim = (actor?: LoginAsActor) => (actor ? { act: { sub: actor.userId } } : {});

/** `auth_time` (OpenID Connect) and the token version the user has now. */
const sessionClaims = ({ actor, authTime, tokenVersion }: SessionClaims) => ({
  ...actorClaim(actor),
  ...(authTime !== undefined && !actor ? { auth_time: authTime } : {}),
  tv: tokenVersion,
});

const NEW_USER: SessionClaims = { tokenVersion: 0 };

/** A login-as token never outlives the session it belongs to. */
const lifetime = (ttlSeconds: number, actor?: LoginAsActor): number => (
  actor ? Math.max(1, Math.min(ttlSeconds, actor.sessionEndsAt - Math.floor(Date.now() / 1000))) : ttlSeconds
);

export const signAccessToken = (user: AuthUser, claims: SessionClaims = NEW_USER) => jwt.sign(
  { sub: user.id, email: user.email, role: user.role, roles: user.roles, type: 'access', ...mustChangePasswordClaim(user), ...sessionClaims(claims) },
  getAccessTokenSecret(),
  { expiresIn: lifetime(ACCESS_TOKEN_TTL_SECONDS, claims.actor) },
);

/** #243 — one operation of a background run: long enough to dispatch it, and no longer. */
const DELEGATED_TOKEN_TTL_SECONDS = 60;

/**
 * #243 — the token of a call that acts for its user without their session: a background run under a
 * grant, or an outside program (#203). `dg` is its `delegationIdOf`. It is accepted only together with
 * this process's own signed mark for the same one, so a leaked token opens nothing.
 */
export const signDelegatedAccessToken = (user: AuthUser, delegationId: string) => jwt.sign(
  { sub: user.id, email: user.email, role: user.role, roles: user.roles, type: 'access', dg: delegationId },
  getAccessTokenSecret(),
  { expiresIn: DELEGATED_TOKEN_TTL_SECONDS },
);

export const signRefreshToken = (user: AuthUser, jti: string, claims: SessionClaims = NEW_USER) => jwt.sign(
  { sub: user.id, email: user.email, role: user.role, roles: user.roles, type: 'refresh', jti, ...mustChangePasswordClaim(user), ...sessionClaims(claims) },
  getRefreshTokenSecret(),
  { expiresIn: lifetime(REFRESH_TOKEN_TTL_SECONDS, claims.actor) },
);

export { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS };
