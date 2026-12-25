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
/** Ties an external sign-in to the browser that started it. */
export const OAUTH_BROWSER_COOKIE_NAME = `oauth_browser${devAuthCookieSuffix()}`;
/** Proves that this browser did the first step of a sign-in that still needs the code (#327). */
export const LOGIN_CHALLENGE_COOKIE_NAME = `login_challenge${devAuthCookieSuffix()}`;
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
/** From the password (or the identity provider) to the code; long enough to reach for the phone. */
export const SECOND_FACTOR_CHALLENGE_TTL_SECONDS = 5 * 60;
/** #327 L7 — a login-as session ends this long after it starts; refreshing does not move the end. */
export const LOGIN_AS_SESSION_TTL_SECONDS = 60 * 60;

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
