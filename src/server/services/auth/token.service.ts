import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import {
  getAccessTokenSecret,
  getRefreshTokenSecret,
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
} from '../../constants/auth';
import type { AuthUser } from './types';

export const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

/** #437 — the claim is present only while the user must change their password. */
const mustChangePasswordClaim = (user: AuthUser) => (user.mustChangePassword ? { mustChangePassword: true } : {});

export const signAccessToken = (user: AuthUser) => jwt.sign(
  { sub: user.id, email: user.email, role: user.role, roles: user.roles, type: 'access', ...mustChangePasswordClaim(user) },
  getAccessTokenSecret(),
  { expiresIn: ACCESS_TOKEN_TTL_SECONDS },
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

export const signRefreshToken = (user: AuthUser, jti: string) => jwt.sign(
  { sub: user.id, email: user.email, role: user.role, roles: user.roles, type: 'refresh', jti, ...mustChangePasswordClaim(user) },
  getRefreshTokenSecret(),
  { expiresIn: REFRESH_TOKEN_TTL_SECONDS },
);

export { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS };
