import express from 'express';
import fs from 'node:fs';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyDashboardFramePolicy,
  applySecurityHeadersToResponse,
  BASE_SECURITY_HEADERS,
  PRODUCTION_HSTS_VALUE,
  securityHeadersMiddleware,
} from '../securityHeaders.middleware';
import { PRODUCT_BRANDS, rewriteIndexHtmlForProductBrand } from '../../../config/productBrandRegistry';
import { firstRequestsScript } from '../../../../scripts/vite/firstRequestsScript';
import { env } from '../../config/env';
import { invalidateSettingsObjectCache } from '../../config/settingsFile';
import {
  BASE_CSP,
  buildFullCsp,
  collectInlineScriptHashes,
  readClientCsp,
  readCspMode,
  replaceFrameAncestors,
} from '../../http/contentSecurityPolicy';

const collectHeaders = (isProduction: boolean): Record<string, string> => {
  const headers: Record<string, string> = {};
  applySecurityHeadersToResponse(
    { setHeader: (name, value) => { headers[name] = String(value); } },
    isProduction,
  );
  return headers;
};

describe('applySecurityHeadersToResponse (SEC-2-3)', () => {
  it('sets clickjacking, sniffing, and referrer headers in every environment', () => {
    const headers = collectHeaders(false);
    expect(headers).toMatchObject(BASE_SECURITY_HEADERS);
    expect(headers['Strict-Transport-Security']).toBeUndefined();
  });

  it('adds HSTS only in production', () => {
    const headers = collectHeaders(true);
    expect(headers['Strict-Transport-Security']).toBe(PRODUCTION_HSTS_VALUE);
  });
});

describe('applyDashboardFramePolicy', () => {
  it('keeps SAMEORIGIN when no allowlisted origins are present', () => {
    const headers: Record<string, string> = { 'X-Frame-Options': 'SAMEORIGIN' };
    applyDashboardFramePolicy(
      {
        setHeader: (name, value) => { headers[name] = String(value); },
        removeHeader: (name) => { delete headers[name]; },
        getHeader: (name) => headers[name],
      },
      [],
    );
    expect(headers['X-Frame-Options']).toBe('SAMEORIGIN');
    expect(headers['Content-Security-Policy']).toBeUndefined();
  });

  it('changes only frame-ancestors and drops X-Frame-Options when origins are allowlisted', () => {
    const headers: Record<string, string> = {
      'X-Frame-Options': 'SAMEORIGIN',
      'Content-Security-Policy': BASE_CSP,
      'Content-Security-Policy-Report-Only': buildFullCsp([]),
    };
    applyDashboardFramePolicy(
      {
        setHeader: (name, value) => { headers[name] = String(value); },
        removeHeader: (name) => { delete headers[name]; },
        getHeader: (name) => headers[name],
      },
      ['https://partner.example'],
    );
    expect(headers['X-Frame-Options']).toBeUndefined();
    expect(headers['Content-Security-Policy']).toBe(
      "object-src 'none'; base-uri 'self'; frame-ancestors 'self' https://partner.example",
    );
    expect(headers['Content-Security-Policy-Report-Only']).toBe(
      replaceFrameAncestors(buildFullCsp([]), "frame-ancestors 'self' https://partner.example"),
    );
  });
});

describe('stage one policy', () => {
  it('is enforced on every response', () => {
    expect(collectHeaders(false)['Content-Security-Policy']).toBe("object-src 'none'; base-uri 'self'; frame-ancestors 'self'");
  });
});

describe('full policy', () => {
  const builtIndexHtml = (): string => fs.readFileSync(path.resolve('index.html'), 'utf8')
    .replace('<meta charset="UTF-8" />', (tag) => `${tag}\n<script>\n${firstRequestsScript()}\n</script>`);

  it('has a hash for every inline script of the page', () => {
    const html = builtIndexHtml();
    const inline = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>/g)].length;
    const hashes = collectInlineScriptHashes(html);
    expect(inline).toBeGreaterThan(0);
    expect(hashes).toHaveLength(inline);
    for (const hash of hashes) expect(buildFullCsp(hashes)).toContain(hash);
  });

  it('hashes the text a browser sees, whatever line ends the file has', () => {
    expect(collectInlineScriptHashes('<script>\r\na();\r\n</script>'))
      .toEqual(collectInlineScriptHashes('<script>\na();\n</script>'));
    // Value from the CSP specification.
    expect(collectInlineScriptHashes("<script>alert('Hello, world.');</script>"))
      .toEqual(["'sha256-qznLcsROx4GACP2dm0UCKCzCG+HiZ1guq6ZZDob/Tng='"]);
  });

  it('keeps the same hashes after a product brand rewrites the page', () => {
    const html = builtIndexHtml();
    for (const brand of PRODUCT_BRANDS) {
      expect(collectInlineScriptHashes(rewriteIndexHtmlForProductBrand(html, brand))).toEqual(collectInlineScriptHashes(html));
    }
  });

  it('has no way to switch it off', () => {
    expect(readCspMode({ securityHeaders: { csp: 'enforce' } })).toBe('enforce');
    for (const csp of ['off', '', false, null, undefined]) expect(readCspMode({ securityHeaders: { csp } })).toBe('report-only');
    expect(readCspMode({})).toBe('report-only');
  });

});

describe('securityHeadersMiddleware', () => {
  let folder = '';

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-csp-'));
    fs.mkdirSync(path.join(folder, 'dist'));
    fs.writeFileSync(path.join(folder, 'dist', 'index.html'), '<script>a()</script>');
    vi.spyOn(process, 'cwd').mockReturnValue(folder);
    invalidateSettingsObjectCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(folder, { recursive: true, force: true });
  });

  const request = async (pathname: string, isProduction: boolean, init?: RequestInit) => {
    vi.spyOn(env, 'isProduction', 'get').mockReturnValue(isProduction);
    const app = express();
    app.use(securityHeadersMiddleware);
    app.use((_req, res) => { res.send('ok'); });
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      return (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${pathname}`, init)).headers;
    } finally {
      server.close();
    }
  };

  it('reports the full policy on production pages only', async () => {
    const page = await request('/en/studio', true);
    expect(page.get('content-security-policy-report-only')).toBe(readClientCsp());
    expect(page.get('content-security-policy-report-only')).toContain("'sha256-");
    expect(page.get('reporting-endpoints')).toBe('csp="/api/csp-report"');
    // A dot in the address does not make it a file: the server answers it with the page too.
    expect((await request('/en/a.b', true)).get('content-security-policy-report-only')).toBe(readClientCsp());
    expect((await request('/en/studio', false)).get('content-security-policy-report-only')).toBeNull();
    expect((await request('/api/boot', true)).get('content-security-policy-report-only')).toBeNull();
  });

  it('hides the framework and keeps API answers for this origin', async () => {
    const api = await request('/api/boot', true);
    expect(api.get('x-powered-by')).toBeNull();
    expect(api.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(api.get('cross-origin-opener-policy')).toBe('same-origin-allow-popups');
    expect(api.get('clear-site-data')).toBeNull();
  });

  it('drops kept pages at sign-out', async () => {
    expect((await request('/api/auth/logout', true, { method: 'POST' })).get('clear-site-data')).toBe('"cache"');
  });
});
