import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../constants/auth';

/**
 * SEC-3-1 — CSRF protection by request origin (owner decision 2026-12-08: server-side, no client token).
 *
 * Only state-changing requests that carry a session cookie are checked. Webhooks, MCP API keys and
 * other non-browser callers send no session cookie, so they are never affected.
 *
 * 1. `Sec-Fetch-Site` (set by the browser, cannot be forged by page script) decides first:
 *    `same-origin` / `none` pass; `same-site` / `cross-site` pass only for a trusted origin.
 * 2. Older browsers without it: the `Origin` (or `Referer`) hostname must match the request
 *    hostname or a trusted origin. Hostname only, so a reverse proxy that drops the port still works.
 * 3. No `Sec-Fetch-Site`, `Origin` or `Referer` at all → not a browser form/fetch → allowed.
 */
export const CSRF_TRUSTED_ORIGINS_ENV = 'APPENDO_CSRF_TRUSTED_ORIGINS';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export type CsrfOriginInput = {
  method: string;
  hasSessionCookie: boolean;
  secFetchSite?: string | null;
  origin?: string | null;
  referer?: string | null;
  requestHostname: string;
  isProduction: boolean;
  trustedOrigins: readonly string[];
};

const parseOrigin = (raw: string | null | undefined): URL | null => {
  const value = raw?.trim();
  if (!value || value === 'null') {
    return null;
  }
  try {
    return new URL(value);
  } catch {
    return null;
  }
};

const isTrustedOrigin = (source: URL | null, input: CsrfOriginInput): boolean => {
  if (!source) {
    return false;
  }
  if (input.trustedOrigins.includes(source.origin)) {
    return true;
  }
  // Development: the Vite child port and the Express port are both loopback (same machine).
  return !input.isProduction
    && LOOPBACK_HOSTNAMES.has(source.hostname)
    && LOOPBACK_HOSTNAMES.has(input.requestHostname);
};

export const isCsrfOriginAllowed = (input: CsrfOriginInput): boolean => {
  if (!STATE_CHANGING_METHODS.has(input.method.toUpperCase()) || !input.hasSessionCookie) {
    return true;
  }
  const origin = parseOrigin(input.origin);
  const secFetchSite = input.secFetchSite?.trim().toLowerCase() ?? '';
  if (secFetchSite) {
    if (secFetchSite === 'same-origin' || secFetchSite === 'none') {
      return true;
    }
    return isTrustedOrigin(origin, input);
  }

  if (input.origin?.trim() === 'null') {
    return false;
  }
  const source = origin ?? parseOrigin(input.referer);
  if (!source) {
    return !input.origin?.trim() && !input.referer?.trim();
  }
  if (source.hostname.toLowerCase() === input.requestHostname.toLowerCase()) {
    return true;
  }
  return isTrustedOrigin(source, input);
};

export const readCsrfTrustedOrigins = (raw: string | undefined = process.env[CSRF_TRUSTED_ORIGINS_ENV]): string[] => (
  (raw ?? '')
    .split(',')
    .map((entry) => parseOrigin(entry)?.origin ?? '')
    .filter((entry) => entry.length > 0)
);

const headerValue = (req: Request, name: string): string | null => {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
};

export const csrfOriginGuardMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const cookies = (req.cookies ?? {}) as Record<string, unknown>;
  const allowed = isCsrfOriginAllowed({
    method: req.method,
    hasSessionCookie: Boolean(cookies[ACCESS_COOKIE_NAME] || cookies[REFRESH_COOKIE_NAME]),
    secFetchSite: headerValue(req, 'sec-fetch-site'),
    origin: headerValue(req, 'origin'),
    referer: headerValue(req, 'referer'),
    requestHostname: req.hostname,
    isProduction: env.isProduction,
    trustedOrigins: readCsrfTrustedOrigins(),
  });
  if (!allowed) {
    res.status(403).json({ success: false, error: 'Cross-site request blocked.' });
    return;
  }
  next();
};
