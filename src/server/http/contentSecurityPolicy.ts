import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { readSettingsObject } from '../config/settingsFile';
import { resolveClientDistPath } from '../utils/clientDistPath';

export const CSP_HEADER = 'Content-Security-Policy';
export const CSP_REPORT_ONLY_HEADER = 'Content-Security-Policy-Report-Only';
export const CSP_REPORT_PATH = '/api/csp-report';

/**
 * Enforced on every response. `form-action` is not here: a designer form may post to another host on
 * purpose (its `action` field), so that directive is only reported until the owner enforces the
 * full policy.
 */
export const BASE_CSP = "object-src 'none'; base-uri 'self'; frame-ancestors 'self'";

/** `report-only` until a release shows no real violation; then the owner sets `enforce`. */
export type CspMode = 'report-only' | 'enforce';

/** `securityHeaders.csp` in settings.json. Any other value means `report-only`; there is no `off`. */
export const readCspMode = (settings: Record<string, unknown> = readSettingsObject()): CspMode => {
  const section = settings.securityHeaders;
  const value = section && typeof section === 'object' ? (section as Record<string, unknown>).csp : undefined;
  return value === 'enforce' ? 'enforce' : 'report-only';
};

const SCRIPT_TAG = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;

/** One `sha256-…` source for each inline script, over the text a browser hashes (line ends as LF). */
export const collectInlineScriptHashes = (html: string): string[] => {
  const hashes = new Set<string>();
  for (const [, attributes, body] of html.matchAll(SCRIPT_TAG)) {
    if (/\ssrc\s*=/i.test(attributes ?? '')) continue;
    const text = (body ?? '').replace(/\r\n?/g, '\n');
    hashes.add(`'sha256-${crypto.createHash('sha256').update(text, 'utf8').digest('base64')}'`);
  }
  return [...hashes];
};

export const buildFullCsp = (scriptHashes: readonly string[]): string => [
  "default-src 'self'",
  ["script-src 'self' 'unsafe-eval' blob:", ...scriptHashes].join(' '),
  "script-src-attr 'none'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "frame-src 'self' blob: https:",
  "media-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  `report-uri ${CSP_REPORT_PATH}`,
  'report-to csp',
].join('; ');

/** Changes who may frame the page and nothing else in the policy. */
export const replaceFrameAncestors = (policy: string, directive: string): string => [
  ...policy.split(';').map((part) => part.trim()).filter((part) => part && !/^frame-ancestors(\s|$)/i.test(part)),
  directive,
].join('; ');

let cachedPolicy: { file: string; mtimeMs: number; size: number; policy: string } | null = null;

/** The full policy for the built client that is being served, or null when there is no build. */
export const readClientCsp = (indexPath: string = path.join(resolveClientDistPath(), 'index.html')): string | null => {
  try {
    const { mtimeMs, size } = fs.statSync(indexPath);
    if (cachedPolicy?.file === indexPath && cachedPolicy.mtimeMs === mtimeMs && cachedPolicy.size === size) {
      return cachedPolicy.policy;
    }
    const policy = buildFullCsp(collectInlineScriptHashes(fs.readFileSync(indexPath, 'utf8')));
    cachedPolicy = { file: indexPath, mtimeMs, size, policy };
    return policy;
  } catch {
    return null;
  }
};
