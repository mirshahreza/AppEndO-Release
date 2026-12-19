import type { Request } from 'express';

type AuthCookieSecureMode = 'auto' | 'true' | 'false';

const AUTH_COOKIE_SECURE_ENV = 'APPENDO_COOKIE_SECURE';

export const parseAuthCookieSecureMode = (
  raw: string | undefined = process.env[AUTH_COOKIE_SECURE_ENV],
): AuthCookieSecureMode => {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') {
    return 'true';
  }
  if (normalized === 'false' || normalized === '0') {
    return 'false';
  }
  return 'auto';
};

const readTrustProxyEnabled = (req: Pick<Request, 'app'>): boolean => {
  const trustProxy = req.app?.get('trust proxy');
  if (trustProxy === true) {
    return true;
  }
  if (typeof trustProxy === 'number' && trustProxy > 0) {
    return true;
  }
  if (typeof trustProxy === 'string' && trustProxy.trim().length > 0) {
    return true;
  }
  return false;
};

/** Whether the client connection is HTTPS (direct TLS or trusted forwarded proto). */
export const resolveRequestUsesHttps = (
  req: Pick<Request, 'secure' | 'headers' | 'app'>,
): boolean => {
  if (req.secure) {
    return true;
  }

  if (!readTrustProxyEnabled(req)) {
    return false;
  }

  const forwarded = req.headers['x-forwarded-proto'];
  const first = typeof forwarded === 'string'
    ? forwarded.split(',')[0]?.trim().toLowerCase()
    : '';
  return first === 'https';
};

export const resolveAuthCookieSecureFlag = (
  req: Pick<Request, 'secure' | 'headers' | 'app'>,
  mode: AuthCookieSecureMode = parseAuthCookieSecureMode(),
): boolean => {
  if (mode === 'true') {
    return true;
  }
  if (mode === 'false') {
    return false;
  }
  return resolveRequestUsesHttps(req);
};