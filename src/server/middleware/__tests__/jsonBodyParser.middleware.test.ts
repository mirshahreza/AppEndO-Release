import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import express, { type RequestHandler } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { applyBaseMiddleware } from '../../app';
import { logger } from '../../../core/logging/Logger';

const MB = 1024 * 1024;
const rolesByToken: Record<string, string[]> = { user: ['USER'], admin: ['ADMIN'] };

/** Stands in for the exposure guard: `/api/public` is open, the rest needs a session. */
const apiGuard: RequestHandler = (req, res, next) => {
  const roles = rolesByToken[String(req.headers['x-test-user'])];
  if (roles) req.auth = { userId: 1, email: 'u@example.test', role: roles[0]!, roles };
  if (!roles && !req.path.startsWith('/public')) {
    res.status(401).json({ success: false, error: 'Unauthorized' });
    return;
  }
  next();
};

const jsonOf = (bytes: number): string => JSON.stringify({ text: 'x'.repeat(bytes) });

describe('JSON request bodies (#327 R1)', () => {
  let server: Server;
  let base = '';
  const parsed = vi.fn();

  beforeAll(async () => {
    const app = express();
    applyBaseMiddleware(app, {
      resolveHttpMethodLogId: (req) => `HTTP ${req.method}`,
      sanitizeClientPayloadForLog: (payload) => ({ sanitized: payload, stats: null }),
      apiGuard,
    });
    app.use((req, res) => {
      parsed();
      res.json({ length: req.body?.text?.length ?? null });
    });
    await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', () => resolve()); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => { await new Promise((resolve) => { server.close(resolve); }); });

  const post = async (path: string, body: string | Uint8Array<ArrayBuffer>, headers: Record<string, string> = {}) => {
    const response = await fetch(`${base}${path}`, { method: 'POST', body, headers: { 'content-type': 'application/json', ...headers } });
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };

  it('refuses a request without a session before reading its body', async () => {
    // Invalid JSON: had the parser run first, the answer would be 400.
    expect(await post('/api/packages/x/repack', '{broken')).toEqual({ status: 401, body: { success: false, error: 'Unauthorized' } });
    expect(await post('/api/users', jsonOf(6 * MB))).toMatchObject({ status: 401 });
  });

  it('takes 5 MB everywhere, also in the places that took 20 and 100 MB', async () => {
    expect(await post('/api/public/x', jsonOf(4 * MB))).toEqual({ status: 200, body: { length: 4 * MB } });
    for (const path of ['/api/public/x', '/api/packages', '/api/file-manager/content', '/api/users', '/api/component-designer/data']) {
      expect(await post(path, jsonOf(6 * MB), { 'x-test-user': 'admin' }))
        .toEqual({ status: 413, body: { success: false, error: 'Uploaded payload is too large.' } });
    }
  });

  it('takes more on the listed routes, only from those who may use them', async () => {
    const body = jsonOf(6 * MB);
    expect(await post('/api/component-designer/drafts', body, { 'x-test-user': 'user' })).toMatchObject({ status: 200 });
    expect(await post('/api/component-designer/drafts/7/publish', body, { 'x-test-user': 'user' })).toMatchObject({ status: 413 });
    expect(await post('/api/packages/x/repack', body, { 'x-test-user': 'user' })).toMatchObject({ status: 413 });
    expect(await post('/api/packages/x/repack?a=1', body, { 'x-test-user': 'admin' })).toMatchObject({ status: 200 });
  });

  it('refuses a compressed body with 415 and broken JSON with 400', async () => {
    parsed.mockClear();
    const packed = new Uint8Array(gzipSync(jsonOf(1000)));
    expect(await post('/api/public/x', packed, { 'content-encoding': 'gzip' })).toMatchObject({ status: 415, body: { success: false } });
    expect(await post('/api/public/x', '{broken')).toMatchObject({ status: 400, body: { success: false } });
    expect(parsed).not.toHaveBeenCalled();
  });

  it('refuses more values than any real body has, and counts none inside texts', async () => {
    const list = (count: number) => JSON.stringify({ text: 'x', list: Array.from({ length: count }, () => 1) });
    expect(await post('/api/public/x', list(499_000))).toMatchObject({ status: 200 });
    expect(await post('/api/public/x', list(500_001))).toEqual({ status: 413, body: { success: false, error: 'The request body has too many values.' } });
    const text = ',[{\\"'.repeat(200_000);
    expect(await post('/api/public/x', JSON.stringify({ text }))).toEqual({ status: 200, body: { length: text.length } });
    expect(await post('/api/public/x', new Uint8Array(Buffer.from('{}', 'utf16le')), { 'content-type': 'application/json; charset=utf-16le' })).toMatchObject({ status: 415 });
  });

  it('leaves multipart bodies to the upload code', async () => {
    expect(await post('/api/public/x', '--b--', { 'content-type': 'multipart/form-data; boundary=b' })).toEqual({ status: 200, body: { length: null } });
  });

  it('logs refused requests, without the query string or a webhook token', async () => {
    vi.spyOn(logger, 'shouldLogMethod').mockReturnValue(true);
    const info = vi.spyOn(logger, 'info').mockImplementation(() => undefined);
    await post('/api/workflow-hooks/short-token?code=abc', '{}');
    await vi.waitFor(() => expect(info).toHaveBeenCalled());
    expect(info.mock.calls[0]?.[1]).toBe('POST /api/workflow-hooks/[REDACTED]');
    vi.restoreAllMocks();
  });
});
