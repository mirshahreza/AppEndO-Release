import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { shouldServeSpaIndexHtmlForPath } from '../utils/requestPaths';
import { buildDashboardFrameAncestorsCsp } from '../../shared/lib/dashboardCanvas';
import {
  BASE_CSP,
  CSP_HEADER,
  CSP_REPORT_ONLY_HEADER,
  CSP_REPORT_PATH,
  readClientCsp,
  readCspMode,
  replaceFrameAncestors,
} from '../http/contentSecurityPolicy';

/** SEC-2-3 — baseline HTTP hardening, on every response. */
export const BASE_SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-DNS-Prefetch-Control': 'off',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self)',
  [CSP_HEADER]: BASE_CSP,
  // Sign-in windows that this app opens keep working; a page that opens this app loses its handle.
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
};

export const PRODUCTION_HSTS_VALUE = 'max-age=15552000; includeSubDomains';

export const applySecurityHeadersToResponse = (
  res: Pick<Response, 'setHeader'>,
  isProduction: boolean,
): void => {
  for (const [name, value] of Object.entries(BASE_SECURITY_HEADERS)) {
    res.setHeader(name, value);
  }
  if (isProduction) {
    res.setHeader('Strict-Transport-Security', PRODUCTION_HSTS_VALUE);
  }
};

/** The full policy, on pages of the built client only: Vite's dev server needs inline scripts and sockets. */
const applyClientPageCsp = (res: Pick<Response, 'setHeader'>): void => {
  const policy = readClientCsp();
  if (!policy) {
    return;
  }
  res.setHeader('Reporting-Endpoints', `csp="${CSP_REPORT_PATH}"`);
  res.setHeader(readCspMode() === 'enforce' ? CSP_HEADER : CSP_REPORT_ONLY_HEADER, policy);
};

/**
 * When origins are allowlisted, drop X-Frame-Options so CSP frame-ancestors can permit those parents.
 * Every other directive of the page stays.
 */
export const applyDashboardFramePolicy = (
  res: Pick<Response, 'getHeader' | 'setHeader' | 'removeHeader'>,
  origins: unknown,
): void => {
  const frameAncestors = buildDashboardFrameAncestorsCsp(origins);
  if (!frameAncestors) {
    return;
  }
  res.removeHeader('X-Frame-Options');
  res.setHeader(CSP_HEADER, replaceFrameAncestors(String(res.getHeader(CSP_HEADER) ?? BASE_CSP), frameAncestors));
  const reported = res.getHeader(CSP_REPORT_ONLY_HEADER);
  if (reported) {
    res.setHeader(CSP_REPORT_ONLY_HEADER, replaceFrameAncestors(String(reported), frameAncestors));
  }
};

export const securityHeadersMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  res.removeHeader('X-Powered-By');
  applySecurityHeadersToResponse(res, env.isProduction);
  if (/^\/api(\/|$)/i.test(req.path)) {
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (req.method === 'POST' && /^\/api\/auth\/logout\/?$/i.test(req.path)) {
      // Pages and answers the browser kept for the back button. Local storage is cleared by the client.
      res.setHeader('Clear-Site-Data', '"cache"');
    }
  } else if (env.isProduction && shouldServeSpaIndexHtmlForPath(req.path)) {
    applyClientPageCsp(res);
  }
  next();
};
