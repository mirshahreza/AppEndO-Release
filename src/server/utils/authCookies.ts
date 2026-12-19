import type { Request, Response } from 'express';
import {
  ACCESS_COOKIE_NAME,
  ACCESS_TOKEN_TTL_SECONDS,
  buildCookieOptions,
  buildRefreshCookieOptions,
  buildSessionClearCookieOptions,
  REFRESH_COOKIE_NAME,
  REFRESH_TOKEN_TTL_SECONDS,
} from '../constants/auth';
import type { SessionCookies } from '../services/auth.service';
import { resolveAuthCookieSecureFlag } from './authCookieSecure';

type AuthCookieRequest = Pick<Request, 'secure' | 'headers' | 'app'>;

const setSessionCookies = (res: Response, cookies: SessionCookies, req: AuthCookieRequest) => {
  const secure = resolveAuthCookieSecureFlag(req);
  res.cookie(ACCESS_COOKIE_NAME, cookies.accessToken, buildCookieOptions(ACCESS_TOKEN_TTL_SECONDS, secure));
  res.cookie(REFRESH_COOKIE_NAME, cookies.refreshToken, buildRefreshCookieOptions(REFRESH_TOKEN_TTL_SECONDS, secure));
};

const clearSessionCookies = (res: Response, req: AuthCookieRequest) => {
  const clearOptions = buildSessionClearCookieOptions(resolveAuthCookieSecureFlag(req));
  res.clearCookie(ACCESS_COOKIE_NAME, clearOptions);
  res.clearCookie(REFRESH_COOKIE_NAME, clearOptions);
};

export const applyAuthSideEffects = (
  res: Response,
  result: { cookies?: SessionCookies; clearCookies?: boolean },
  req: AuthCookieRequest,
) => {
  if (result.cookies) {
    setSessionCookies(res, result.cookies, req);
  }
  if (result.clearCookies) {
    clearSessionCookies(res, req);
  }
};