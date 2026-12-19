import { getAuthSecrets } from '../config/authSecrets';

/** Browsers ignore the port when storing cookies, so each dev port gets its own cookie name. */
export function devAuthCookieSuffix(env: NodeJS.ProcessEnv = process.env): string {
  if (env.NODE_ENV === 'production' || env.NODE_ENV === 'test') return '';
  const port = Number(env.PORT || 0);
  if (port < 1000 || port > 1019) return '';
  return `_${port}`;
}

export const ACCESS_COOKIE_NAME = `access_token${devAuthCookieSuffix()}`;
export const REFRESH_COOKIE_NAME = `refresh_token${devAuthCookieSuffix()}`;
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 3;
const LOGIN_LOCK_MS = 15 * 60 * 1000;

export const getAccessTokenSecret = (): string => getAuthSecrets().accessTokenSecret;
export const getRefreshTokenSecret = (): string => getAuthSecrets().refreshTokenSecret;

export const buildCookieOptions = (maxAgeSeconds: number, secure: boolean) => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure,
  maxAge: maxAgeSeconds * 1000,
  path: '/',
});

/** SEC-3-1 — the refresh cookie is only ever needed by same-site `/api/auth/refresh` calls. */
export const buildRefreshCookieOptions = (maxAgeSeconds: number, secure: boolean) => ({
  ...buildCookieOptions(maxAgeSeconds, secure),
  sameSite: 'strict' as const,
});

export const buildSessionClearCookieOptions = (secure: boolean) => ({
  path: '/',
  httpOnly: true,
  sameSite: 'lax' as const,
  secure,
});
