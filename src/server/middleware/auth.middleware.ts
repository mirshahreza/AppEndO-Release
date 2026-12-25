import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  getAccessTokenSecret,
  getRefreshTokenSecret,
} from '../constants/auth';
import { logger } from '../../core/logging/Logger';
import { isCurrentTokenVersion } from '../domain/users/userTokenVersion';
import { delegationIdOf } from '../../core/ai/agent/runAttribution';
import { readAssistantDispatchMark } from '../domain/client-context/assistantDispatchMark';
import { withGuardRoles } from './routeGuardRoles';

export type JwtAuthPayload = {
  sub: number;
  email: string;
  role: string;
  roles?: string[];
  type: 'access' | 'refresh';
  jti?: string;
  mustChangePassword: boolean;
  /** #243 — a background run's token: the grant it acts under. */
  delegatedGrantId?: string;
  /** #327 — the real person behind a login-as session (RFC 8693 `act`). */
  actorUserId?: number;
  /** #327 — when the person last proved who they are (seconds since 1970); absent for a login-as session. */
  authTime?: number;
  /** #327 — `base_users.token_version` when the token was made. */
  tokenVersion: number;
  /** Expiry, in seconds since 1970. */
  exp?: number;
};

export type AuthRequestContext = {
  userId: number;
  email: string;
  role: string;
  roles: string[];
  /** #437 — only ever true on a route in `PASSWORD_CHANGE_ALLOWED_ROUTES`. */
  mustChangePassword?: boolean;
  /** #327 — set in a login-as session: the person who signed in as this user. */
  actorUserId?: number;
  /** #327 — see `requireRecentAuth`. */
  authTime?: number;
  /** #327 — compared on admin routes. Absent for a delegated call, whose token is made anew for each call. */
  tokenVersion?: number;
};

/** Error code of the 403 a user who must change their password gets on every other route (#437). */
export const PASSWORD_CHANGE_REQUIRED_CODE = 'PASSWORD_CHANGE_REQUIRED';

/**
 * #437 — the only routes a session with the `mustChangePassword` claim may use. Everywhere else the
 * session is not attached, so `requireAuth` answers 403 `PASSWORD_CHANGE_REQUIRED` and optional-auth
 * routes see an anonymous caller. Refresh and logout read the refresh cookie and need no entry here.
 */
const PASSWORD_CHANGE_ALLOWED_ROUTES: ReadonlySet<string> = new Set([
  'GET /api/auth/me',
  'POST /api/auth/change-password',
]);

export const isPasswordChangeAllowedRoute = (method: string, originalUrl: string): boolean => {
  const pathname = (originalUrl.split('?')[0] || '').replace(/\/+$/, '');
  return PASSWORD_CHANGE_ALLOWED_ROUTES.has(`${method.toUpperCase()} ${pathname}`);
};

export const toJwtAuthPayload = (decoded: string | jwt.JwtPayload): JwtAuthPayload | null => {
  if (!decoded || typeof decoded === 'string') return null;
  const { sub, email, role, roles, type, jti, mustChangePassword, dg, act, exp, auth_time: authTime, tv } = decoded as Record<string, unknown>;
  if ((type !== 'access' && type !== 'refresh') || typeof email !== 'string' || typeof role !== 'string') {
    return null;
  }
  if (dg !== undefined && (typeof dg !== 'string' || !dg)) return null;
  const userId = typeof sub === 'number' ? sub : Number(sub);
  if (!Number.isFinite(userId)) {
    return null;
  }
  // A login-as token whose actor cannot be read is refused, not treated as the user's own.
  const actorUserId = act === undefined ? undefined : Number((act as { sub?: unknown } | null)?.sub);
  if (actorUserId !== undefined && (!Number.isSafeInteger(actorUserId) || actorUserId <= 0)) return null;
  return {
    sub: userId,
    email,
    role,
    roles: Array.isArray(roles)
      ? roles.filter((item): item is string => typeof item === 'string').map((item) => item.toUpperCase())
      : undefined,
    type,
    jti: typeof jti === 'string' ? jti : undefined,
    mustChangePassword: mustChangePassword === true,
    ...(typeof dg === 'string' ? { delegatedGrantId: dg } : {}),
    ...(actorUserId !== undefined ? { actorUserId } : {}),
    ...(typeof exp === 'number' ? { exp } : {}),
    ...(typeof authTime === 'number' && actorUserId === undefined ? { authTime } : {}),
    // Tokens from before the claim existed count as version 0.
    tokenVersion: typeof tv === 'number' ? tv : 0,
  };
};

const verifyToken = (token: string, secret: string, type: JwtAuthPayload['type']): JwtAuthPayload | null => {
  try {
    const payload = toJwtAuthPayload(jwt.verify(token, secret, { algorithms: ['HS256'] }));
    return payload?.type === type ? payload : null;
  } catch {
    return null;
  }
};

/**
 * #327 L7 — the only places a session token is verified; null when it is not valid. A caller that serves a
 * request must also ask {@link isAccessTokenForRequest}.
 */
export const verifyAccessToken = (token: string): JwtAuthPayload | null =>
  verifyToken(token, getAccessTokenSecret(), 'access');

export const verifyRefreshToken = (token: string): JwtAuthPayload | null =>
  verifyToken(token, getRefreshTokenSecret(), 'refresh');

/**
 * #243 — a background run's token counts only on the request this process made for that run: the
 * signed mark must name the same grant (or, #203, the same outside program). Every place that verifies an access token asks this.
 */
export const isAccessTokenForRequest = (req: Request, payload: JwtAuthPayload): boolean => (
  payload.type === 'access'
  && (payload.delegatedGrantId === undefined || delegationIdOf(readAssistantDispatchMark(req)) === payload.delegatedGrantId)
);

export const getAccessTokenFromRequest = (req: Request) => {
  const authHeader = req.header('authorization') || '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return req.cookies?.[ACCESS_COOKIE_NAME] as string | undefined;
};

export const normalizeAuthRoles = (req: Request): string[] => (
  req.auth?.roles && req.auth.roles.length > 0
    ? req.auth.roles
    : req.auth?.role
      ? [req.auth.role]
      : []
).map((role) => role.toUpperCase());

export const hasAdminRole = (req: Request): boolean => normalizeAuthRoles(req).includes('ADMIN');

export const getCurrentRefreshJti = (req: Request) => {
  const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
  if (!refreshToken) return null;
  return verifyRefreshToken(refreshToken)?.jti || null;
};

export const tryAttachAuth = (req: Request): boolean => {
  const token = getAccessTokenFromRequest(req);
  if (!token) {
    return false;
  }

  const payload = verifyAccessToken(token);
  if (!payload || !isAccessTokenForRequest(req, payload)) {
    return false;
  }
  if (payload.mustChangePassword && !isPasswordChangeAllowedRoute(req.method, req.originalUrl || req.url || '')) {
    req.passwordChangeRequired = true;
    return false;
  }
  const effectiveRoles = payload.roles && payload.roles.length > 0
    ? payload.roles.map((role) => role.toUpperCase())
    : [payload.role.toUpperCase()];
  req.auth = {
    userId: Number(payload.sub),
    email: payload.email,
    role: effectiveRoles[0] || payload.role,
    roles: effectiveRoles,
    ...(payload.mustChangePassword ? { mustChangePassword: true } : {}),
    ...(payload.actorUserId !== undefined ? { actorUserId: payload.actorUserId } : {}),
    ...(payload.delegatedGrantId === undefined
      ? { authTime: payload.authTime, tokenVersion: payload.tokenVersion }
      : {}),
  };
  // Login-as: record events and the request log name the person behind the session.
  if (payload.actorUserId !== undefined) req.impersonatorId = payload.actorUserId;
  return true;
};

const sendPasswordChangeRequired = (res: Response) => {
  res.status(403).json({
    success: false,
    code: PASSWORD_CHANGE_REQUIRED_CODE,
    error: 'You must change your password before you continue.',
  });
};

export const requireAuth = (req: Request, res: Response, next: NextFunction) => {
  if (tryAttachAuth(req)) {
    next();
    return;
  }
  if (req.passwordChangeRequired) {
    sendPasswordChangeRequired(res);
    return;
  }

  const token = getAccessTokenFromRequest(req);
  if (!token) {
    res.status(401).json({ success: false, error: 'Missing access token.' });
    return;
  }

  res.status(401).json({ success: false, error: 'Access token expired or invalid.' });
};

withGuardRoles(requireAuth, []);

/** Attach auth when valid; allow anonymous when no token; 401 only for stale credentials. */
export const optionalAuth = (req: Request, res: Response, next: NextFunction) => {
  if (tryAttachAuth(req)) {
    next();
    return;
  }
  // #437 — a session that must change its password is anonymous here, so public routes such as
  // /api/boot still serve the shell that shows the change-password screen.
  if (req.passwordChangeRequired) {
    next();
    return;
  }

  const token = getAccessTokenFromRequest(req);
  if (!token) {
    next();
    return;
  }

  res.status(401).json({ success: false, error: 'Access token expired or invalid.' });
};

/**
 * #327 M3 — goes on only when the token is not older than the last change to the user's roles, lock, password
 * or sessions. The 401 makes the client refresh, which brings the roles of now or ends the session.
 */
export const continueWithCurrentToken = (req: Request, res: Response, next: NextFunction): void | Promise<void> => {
  const { userId, tokenVersion } = req.auth ?? {};
  if (userId === undefined || tokenVersion === undefined) {
    next();
    return undefined;
  }
  return isCurrentTokenVersion(userId, tokenVersion).then(
    (current) => {
      if (current) next();
      else res.status(401).json({ success: false, error: 'Access token expired or invalid.' });
    },
    (error: unknown) => {
      logger.error('Auth', 'The token version could not be read.', { reason: error instanceof Error ? error.message : 'unknown' });
      res.status(503).json({ success: false, error: 'Your access could not be checked. Try again shortly.' });
    },
  );
};

export const requireAdminOrDeveloper = (req: Request, res: Response, next: NextFunction) => {
  const roles = normalizeAuthRoles(req);
  if (roles.includes('ADMIN') || roles.includes('DEVELOPER')) return continueWithCurrentToken(req, res, next);
  res.status(403).json({ success: false, error: 'Forbidden.' });
};
withGuardRoles(requireAdminOrDeveloper, ['ADMIN', 'DEVELOPER']);

export const requireRole = (...roles: string[]) => {
  const normalized = roles.map((role) => role.toUpperCase());
  return withGuardRoles((req: Request, res: Response, next: NextFunction) => {
    const authRoles = normalizeAuthRoles(req);
    if (authRoles.length === 0) {
      res.status(401).json({ success: false, error: 'Unauthorized.' });
      return;
    }
    if (!normalized.some((role) => authRoles.includes(role))) {
      res.status(403).json({ success: false, error: 'Forbidden.' });
      return;
    }
    return continueWithCurrentToken(req, res, next);
  }, normalized);
};
