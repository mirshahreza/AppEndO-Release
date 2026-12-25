import type { Request, Response } from 'express';
import {
  ACCESS_COOKIE_NAME,
  ACCESS_TOKEN_TTL_SECONDS,
  buildCookieOptions,
  buildRefreshCookieOptions,
  buildSessionClearCookieOptions,
  LOGIN_CHALLENGE_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  REFRESH_TOKEN_TTL_SECONDS,
  SECOND_FACTOR_CHALLENGE_TTL_SECONDS,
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

const LOGIN_CHALLENGE_PATH = '/api/auth/login';

/** HttpOnly, so the second step of a sign-in works only in the browser that did the first. */
export const setLoginChallengeCookie = (res: Response, challengeSecret: string, req: AuthCookieRequest): void => {
  res.cookie(LOGIN_CHALLENGE_COOKIE_NAME, challengeSecret, {
    ...buildCookieOptions(SECOND_FACTOR_CHALLENGE_TTL_SECONDS, resolveAuthCookieSecureFlag(req)),
    path: LOGIN_CHALLENGE_PATH,
  });
};

export const clearLoginChallengeCookie = (res: Response): void => {
  res.clearCookie(LOGIN_CHALLENGE_COOKIE_NAME, { path: LOGIN_CHALLENGE_PATH });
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