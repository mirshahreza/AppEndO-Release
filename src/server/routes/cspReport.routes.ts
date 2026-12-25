import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { logger } from '../../core/logging/Logger';
import { CSP_REPORT_PATH } from '../http/contentSecurityPolicy';

const MAX_REPORTS = 20;
const MAX_REMEMBERED = 500;
const REPEAT_WINDOW_MS = 60 * 60 * 1000;

export type CspViolation = {
  directive: string;
  blocked: string;
  page: string;
  file: string | null;
  line: number | null;
};

const text = (value: unknown): string => (typeof value === 'string' ? value.slice(0, 2048) : '');

const parseUrl = (value: string): URL | null => {
  try {
    return new URL(value);
  } catch {
    return null;
  }
};

const hasHost = (url: URL): boolean => /^(https?|wss?):$/.test(url.protocol);

/** An origin, a scheme, or one of the browser's own words (`inline`, `eval`). */
const toBlocked = (value: string): string => {
  const url = parseUrl(value);
  if (url) return hasHost(url) ? url.origin : url.protocol;
  return value.replace(/[^a-z-]/gi, '').slice(0, 40) || 'unknown';
};

/** Origin and path. A query can hold a token or a name, so it is never kept. */
const toLocation = (value: string, withOrigin: boolean): string | null => {
  const url = parseUrl(value);
  if (!url || !hasHost(url)) return null;
  return `${withOrigin ? url.origin : ''}${url.pathname}`.slice(0, 300);
};

const toViolation = (raw: unknown): CspViolation | null => {
  if (!raw || typeof raw !== 'object') return null;
  const body = raw as Record<string, unknown>;
  const directive = text(body['effective-directive'] ?? body.effectiveDirective ?? body['violated-directive'])
    .split(' ')[0]!.replace(/[^a-z-]/gi, '').slice(0, 40);
  if (!directive) return null;
  const line = Number(body['line-number'] ?? body.lineNumber);
  return {
    directive,
    blocked: toBlocked(text(body['blocked-uri'] ?? body.blockedURL)),
    page: toLocation(text(body['document-uri'] ?? body.documentURL), false) ?? 'unknown',
    file: toLocation(text(body['source-file'] ?? body.sourceFile), true),
    line: Number.isInteger(line) && line > 0 ? line : null,
  };
};

/** Reads both forms: `report-uri` sends one object, the Reporting API sends a list. */
export const readCspViolations = (body: unknown): CspViolation[] => {
  const entries = Array.isArray(body)
    ? body.slice(0, MAX_REPORTS)
      .filter((entry) => (entry as { type?: unknown } | null)?.type === 'csp-violation')
      .map((entry) => (entry as { body?: unknown }).body)
    : [(body as { 'csp-report'?: unknown } | null | undefined)?.['csp-report']];
  return entries.map(toViolation).filter((entry): entry is CspViolation => entry !== null);
};

/** The same violation comes from every visitor, so each one is written once an hour. */
const createRepeatFilter = () => {
  let seen = new Set<string>();
  let since = 0;
  return (violation: CspViolation, now: number): boolean => {
    if (now - since > REPEAT_WINDOW_MS) {
      seen = new Set();
      since = now;
    }
    const key = JSON.stringify(violation);
    if (seen.has(key) || seen.size >= MAX_REMEMBERED) return false;
    seen.add(key);
    return true;
  };
};

/** #327 C2 — receives browser reports about the content policy. The answer is always 204. */
export const mountCspReportRoute = (app: Express): void => {
  const isNew = createRepeatFilter();
  app.post(
    CSP_REPORT_PATH,
    express.json({ type: ['application/csp-report', 'application/reports+json'], limit: '16kb' }),
    (req: Request, res: Response) => {
      if (req.is(['application/csp-report', 'application/reports+json'])) {
        for (const violation of readCspViolations(req.body)) {
          if (isNew(violation, Date.now())) logger.warn('CSP', 'Content policy violation.', violation);
        }
      }
      res.status(204).end();
    },
    // Too large or not JSON: the browser has no use for the reason.
    (_error: unknown, _req: Request, res: Response, _next: NextFunction) => {
      res.status(204).end();
    },
  );
};
