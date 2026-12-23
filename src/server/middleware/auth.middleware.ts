import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  getAccessTokenSecret,
  getRefreshTokenSecret,
} from '../constants/auth';
import { delegationIdOf } from '../../core/ai/agent/runAttribution';
import { readAssistantDispatchMark } from '../domain/client-context/assistantDispatchMark';
import { withGuardRoles } from './routeGuardRoles';

type JwtAuthPayload = {
  sub: number;
  email: string;
  role: string;
  roles?: string[];
  type: 'access' | 'refresh';
  jti?: string;
  mustChangePassword: boolean;
  /** #243 — a background run's token: the grant it acts under. */
  delegatedGrantId?: string;
};

export type AuthRequestContext = {
  userId: number;
  email: string;
  role: string;
  roles: string[];
  /** #437 — only ever true on a route in `PASSWORD_CHANGE_ALLOWED_ROUTES`. */
  mustChangePassword?: boolean;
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
  const { sub, email, role, roles, type, jti, mustChangePassword, dg } = decoded as Record<string, unknown>;
  if ((type !== 'access' && type !== 'refresh') || typeof email !== 'string' || typeof role !== 'string') {
    return null;
  }
  if (dg !== undefined && (typeof dg !== 'string' || !dg)) return null;
  const userId = typeof sub === 'number' ? sub : Number(sub);
  if (!Number.isFinite(userId)) {
    return null;
  }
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
  };
};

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
  try {
    const decoded = jwt.verify(refreshToken, getRefreshTokenSecret());
    const payload = toJwtAuthPayload(decoded);
    return payload?.type === 'refresh' ? payload.jti || null : null;
  } catch {
    return null;
  }
};

export const tryAttachAuth = (req: Request): boolean => {
  const token = getAccessTokenFromRequest(req);
  if (!token) {
    return false;
  }

  try {
    const decoded = jwt.verify(token, getAccessTokenSecret());
    const payload = toJwtAuthPayload(decoded);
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
    };
    return true;
  } catch {
    return false;
  }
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

export const requireAdminOrDeveloper = (req: Request, res: Response, next: NextFunction) => {
  if (hasAdminRole(req)) {
    next();
    return;
  }
  const roles = normalizeAuthRoles(req).map((role) => role.toUpperCase());
  if (roles.includes('DEVELOPER')) {
    next();
    return;
  }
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
    next();
  }, normalized);
};
