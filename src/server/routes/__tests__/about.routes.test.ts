import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const signedIn = vi.hoisted(() => ({ value: false }));
vi.mock('../../middleware/auth.middleware', async (original) => ({
  ...(await original<typeof import('../../middleware/auth.middleware')>()),
  tryAttachAuth: () => signedIn.value,
}));
vi.mock('../../services/about/about.service', () => ({
  buildAboutPayload: async () => ({ product: 'demo', version: '1.2.3', commit: 'abc' }),
  sqlServerAboutProbe: () => undefined,
}));

import { mountAboutRoute } from '../about.routes';

let server: http.Server;
beforeAll(async () => {
  const app = express();
  mountAboutRoute(app);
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

  it('answers a signed-in user from outside', async () => {
    signedIn.value = true;
    expect((await get({ 'x-forwarded-for': '203.0.113.9' })).status).toBe(200);
    signedIn.value = false;
  });
});
