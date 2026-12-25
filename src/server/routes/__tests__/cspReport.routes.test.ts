import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../../../core/logging/Logger';
import { mountCspReportRoute, readCspViolations } from '../cspReport.routes';

const LEGACY = {
  'csp-report': {
    'document-uri': 'https://app.example/en/users?token=secret#x',
    'effective-directive': 'script-src-elem',
    'blocked-uri': 'https://cdn.example/lib.js?key=secret',
    'source-file': 'https://app.example/assets/a.js?v=secret',
    'line-number': 12,
    'script-sample': 'var password = "secret"',
  },
};

const send = async (body: string, contentType: string) => {
  const app = express();
  mountCspReportRoute(app);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/csp-report`;
  try {
    return (await fetch(url, { method: 'POST', body, headers: { 'content-type': contentType } })).status;
  } finally {
    server.close();
  }
};

describe('POST /api/csp-report', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('keeps no query, code sample or address', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    expect(await send(JSON.stringify(LEGACY), 'application/csp-report')).toBe(204);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[2]).toEqual({
      directive: 'script-src-elem',
      blocked: 'https://cdn.example',
      page: '/en/users',
      file: 'https://app.example/assets/a.js',
      line: 12,
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret');
  });

  it('reads at most 20 reports of one request', () => {
    const list = Array.from({ length: 50 }, (_, index) => ({
      type: 'csp-violation',
      body: { effectiveDirective: 'img-src', blockedURL: 'inline', documentURL: `https://app.example/${index}`, lineNumber: 1 },
    }));
    expect(readCspViolations(list)).toHaveLength(20);
    expect(readCspViolations([{ type: 'deprecation', body: { effectiveDirective: 'img-src' } }, null, 4])).toEqual([]);
  });

  it.each([
    ['a body over the limit', JSON.stringify({ 'csp-report': { 'document-uri': 'x'.repeat(20_000) } }), 'application/csp-report'],
    ['a body that is not JSON', '{', 'application/reports+json'],
    ['another content type', JSON.stringify(LEGACY), 'text/plain'],
  ])('answers 204 and logs nothing for %s', async (_name, body, contentType) => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    expect(await send(body, contentType)).toBe(204);
    expect(warn).not.toHaveBeenCalled();
  });
});
