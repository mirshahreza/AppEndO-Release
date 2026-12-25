import http from 'node:http';
import type { AddressInfo } from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorMiddleware } from '../../middleware/error.middleware';
import { mountInstallRoutes } from '../../routes/install.routes';
import { installSetupToken } from '../installSetupToken';

let server: http.Server | null = null;
let dir = '';

const start = async (nodeEnv: string): Promise<void> => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-setup-token-'));
  const settingsPath = path.join(dir, 'settings.json');
  fs.writeFileSync(settingsPath, JSON.stringify({ runtime: { nodeEnv }, install: { pending: true } }), 'utf8');
  const app = express();
  app.use(express.json());
  mountInstallRoutes(app, { settingsPath });
  app.use(errorMiddleware);
  await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', () => resolve()); });
};

const call = (method: string, url: string, headers: Record<string, string> = {}) => (
  new Promise<{ status: number; body: Record<string, unknown> }>((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port: (server!.address() as AddressInfo).port, method, path: url,
      headers: { 'content-type': 'application/json', ...headers },
    }, (res) => {
      let raw = '';
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: JSON.parse(raw) as Record<string, unknown> }));
    });
    req.on('error', reject);
    req.end(method === 'POST' ? '{}' : undefined);
  })
);
const save = (headers?: Record<string, string>) => call('POST', '/api/install/capabilities', headers);

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await new Promise<void>((resolve) => { server ? server.close(() => resolve()) : resolve(); });
  server = null;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('setup token of an unfinished install (#327 L12)', () => {
  it('is printed, and not needed by a browser on the server itself', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await start('development');
    expect(log.mock.calls.flat().join('\n')).toContain(installSetupToken());
    // 400: it reached the handler, which refuses the empty body.
    expect((await save()).status).toBe(400);
    expect((await call('GET', '/api/install/status')).body.setupTokenRequired).toBeUndefined();
  });

  it('is needed through a proxy, under another host name and from another site', async () => {
    await start('development');
    const callers: Record<string, string>[] = [
      { 'x-forwarded-for': '203.0.113.9' }, { host: 'setup.example.com' }, { origin: 'https://evil.example' },
    ];
    for (const headers of callers) {
      expect(await save(headers)).toMatchObject({ status: 403, body: { code: 'INSTALL_SETUP_TOKEN_REQUIRED' } });
      expect((await save({ ...headers, 'x-appendo-setup-token': 'wrong' })).status).toBe(403);
      expect((await save({ ...headers, 'x-appendo-setup-token': installSetupToken() })).status).toBe(400);
      const { body } = await call('GET', '/api/install/status', headers);
      expect(body.setupTokenRequired).toBe(true);
      expect(body.defaultDatabase).toBeUndefined();
    }
  });

  it('is always needed in production', async () => {
    vi.stubEnv('APPENDO_ALLOW_HTTP_INSTALL', '1');
    await start('production');
    expect((await save()).status).toBe(403);
    expect((await save({ 'x-appendo-setup-token': installSetupToken() })).status).toBe(400);
  });
});
