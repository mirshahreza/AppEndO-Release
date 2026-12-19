import http from 'http';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { mountInstallRoutes } from '../install.routes';

const requestJson = async (
  server: http.Server,
  method: 'GET' | 'POST',
  pathName: string,
  body?: unknown,
): Promise<{ status: number; json: Record<string, unknown> }> => {
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const payload = body === undefined ? undefined : JSON.stringify(body);

  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        method,
        path: pathName,
        headers: payload
          ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
          : undefined,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          resolve({
            status: res.statusCode ?? 0,
            json: raw ? JSON.parse(raw) as Record<string, unknown> : {},
          });
        });
      },
    );
    req.on('error', reject);
    if (payload) {
      req.write(payload);
    }
    req.end();
  });
};

describe('mountInstallRoutes production gate', () => {
  let settingsPath = '';
  let server: http.Server;

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
    if (settingsPath && fs.existsSync(path.dirname(settingsPath))) {
      fs.rmSync(path.dirname(settingsPath), { recursive: true, force: true });
    }
  });

  const listenWithSettings = async (body: Record<string, unknown>) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-install-'));
    settingsPath = path.join(dir, 'settings.json');
    fs.writeFileSync(settingsPath, JSON.stringify(body, null, 2), 'utf8');

    const app = express();
    app.use(express.json());
    mountInstallRoutes(app, { settingsPath });

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
  };

  it('allows GET /api/install/status in production with sanitized body', async () => {
    await listenWithSettings({
      runtime: { nodeEnv: 'production' },
      install: {
        pending: false,
        completedAt: '2026-01-01T00:00:00.000Z',
      },
    });

    const response = await requestJson(server, 'GET', '/api/install/status');

    expect(response.status).toBe(200);
    expect(response.json.success).toBe(true);
    expect((response.json.install as Record<string, unknown>)?.completed).toBe(true);
    expect(response.json.defaultDatabase).toBeUndefined();
    expect(response.json.defaultCache).toBeUndefined();
    expect(response.json.defaultEmail).toBeUndefined();
  });

  it('blocks POST /api/install/database/test in production', async () => {
    await listenWithSettings({
      runtime: { nodeEnv: 'production' },
      install: { completedAt: '2026-01-01T00:00:00.000Z' },
    });

    const response = await requestJson(server, 'POST', '/api/install/database/test', {});

    expect(response.status).toBe(403);
    expect(response.json.success).toBe(false);
    expect(String(response.json.error)).toContain('HTTP install is disabled');
  });
});