import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express, { type NextFunction, type Request, type Response } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ role: null as string | null }));
vi.mock('../../middleware/auth.middleware', async (original) => ({
  ...(await original<typeof import('../../middleware/auth.middleware')>()),
  requireAuth: (req: Request, res: Response, next: NextFunction) => {
    if (!session.role) { res.status(401).json({ success: false }); return; }
    req.auth = { userId: 1, email: 'user@example.com', role: session.role, roles: [session.role] };
    next();
  },
  requireAdminOrDeveloper: (req: Request, res: Response, next: NextFunction) => {
    if (['ADMIN', 'DEVELOPER'].includes(req.auth!.role)) next();
    else res.status(403).json({ success: false });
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

const read = (role: string | null, path: string) => {
  session.role = role;
  return fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`);
};

describe('release info', () => {
  it.each(['ADMIN', 'DEVELOPER'])('gives versions, packages and release notes to %s', async (role) => {
    expect(await (await read(role, '/api/release-info')).json())
      .toMatchObject({ platformVersion: '0.0.98', details: { packages: [{ id: 'demo', version: '1.2.3' }] } });
    expect((await read(role, '/api/release-info/changelog')).status).toBe(200);
  });

  it.each([[null, 401], ['USER', 403]])('gives nothing to %s', async (role, status) => {
    for (const path of ['/api/release-info', '/api/release-info/changelog']) {
      const res = await read(role, path);
      expect(res.status).toBe(status);
      expect(await res.text()).not.toContain('0.0.98');
    }
  });
});
