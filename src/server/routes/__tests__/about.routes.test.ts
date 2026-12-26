import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express, { type Request } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const signedIn = vi.hoisted(() => ({ role: null as string | null }));
vi.mock('../../middleware/auth.middleware', async (original) => ({
  ...(await original<typeof import('../../middleware/auth.middleware')>()),
  tryAttachAuth: (req: Request) => {
    if (!signedIn.role) return false;
    req.auth = { userId: 1, email: 'user@example.com', role: signedIn.role, roles: [signedIn.role] };
    return true;
  },
}));
vi.mock('../../services/nodeReadiness.service', () => ({
  evaluateNodeReadiness: async () => ({ status: 'ready', nodeName: 'n', identity: { release: 'release/v1.2.3', commit: 'abc' } }),
}));
vi.mock('../../services/about/about.service', () => ({
  buildAboutPayload: async () => ({ product: 'demo', version: '1.2.3', commit: 'abc' }),
  sqlServerAboutProbe: () => undefined,
}));

import { mountReadyRoute } from '../ready.routes';

let server: http.Server;
beforeAll(async () => {
  const app = express();
  mountReadyRoute(app, { settingsPath: '', capabilities: [], nodeName: 'n' });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
});
afterAll(() => server.close());

const get = (headers: Record<string, string> = {}, path = '/api/about') =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: (server.address() as AddressInfo).port, path, headers }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
    }).on('error', reject);
  });

describe('GET /api/about', () => {
  it('answers the deploy tooling on the same machine', async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body).version).toBe('1.2.3');
  });

  it.each([
    ['a client behind nginx', { 'x-forwarded-for': '203.0.113.9' }, '/api/about'],
    ['another spelling of the path', { 'x-real-ip': '203.0.113.9' }, '/API/About/'],
    ['a proxy that forwards no client IP', { host: 'app.example.com' }, '/api/about'],
  ])('gives nothing to %s', async (_name, headers, path) => {
    const res = await get(headers, path);
    expect(res.status).toBe(403);
    expect(res.body).not.toContain('1.2.3');
  });

  it.each([['ADMIN', 200], ['DEVELOPER', 200], ['USER', 403]])('answers a signed-in %s from outside with %i', async (role, status) => {
    signedIn.role = role;
    expect((await get({ 'x-forwarded-for': '203.0.113.9' })).status).toBe(status);
    signedIn.role = null;
  });
});

describe('GET /api/ready', () => {
  it('gives the release identity to the deploy tooling and to an admin', async () => {
    expect(JSON.parse((await get({}, '/api/ready')).body).identity.commit).toBe('abc');
    signedIn.role = 'ADMIN';
    expect(JSON.parse((await get({ 'x-forwarded-for': '203.0.113.9' }, '/api/ready')).body).identity.commit).toBe('abc');
    signedIn.role = null;
  });

  it.each([null, 'USER'])('gives only the status to %s from outside', async (role) => {
    signedIn.role = role;
    const res = await get({ 'x-forwarded-for': '203.0.113.9' }, '/api/ready');
    signedIn.role = null;
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ status: 'ready', nodeName: 'n' });
  });
});
