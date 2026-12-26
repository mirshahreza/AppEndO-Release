import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express, { type NextFunction, type Request, type Response } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ role: null as string | null }));
vi.mock('../../middleware/auth.middleware', async (original) => ({
  ...(await original<typeof import('../../middleware/auth.middleware')>()),
  optionalAuth: (req: Request, _res: Response, next: NextFunction) => {
    if (session.role) req.auth = { userId: 1, email: 'user@example.com', role: session.role, roles: [session.role] };
    next();
  },
}));
vi.mock('../../services/releaseInfo/releaseInfo.service', () => ({
  ReleaseInfoService: class {
    getReleaseInfo() { return { success: true, platformVersion: '0.0.98' }; }
    getDetails() { return { runningPlatformVersion: '0.0.58', packages: [{ id: 'demo', name: 'Demo', version: '1.2.3' }] }; }
    getChangelog() { return { success: true, sections: [] }; }
  },
}));

import { mountReleaseInfoRoutes } from '../releaseInfo.routes';

let server: http.Server;
beforeAll(async () => {
  const app = express();
  mountReleaseInfoRoutes(app);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
});
afterAll(() => server.close());

const read = async (role: string | null) => {
  session.role = role;
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/release-info`);
  return await res.json() as { platformVersion: string; details?: unknown };
};

describe('GET /api/release-info', () => {
  it.each(['ADMIN', 'DEVELOPER'])('gives the installed packages to %s', async (role) => {
    expect((await read(role)).details).toMatchObject({ packages: [{ id: 'demo', version: '1.2.3' }] });
  });

  it.each([null, 'USER'])('gives no package list to %s', async (role) => {
    const body = await read(role);
    expect(body.platformVersion).toBe('0.0.98');
    expect(body).not.toHaveProperty('details');
  });
});
