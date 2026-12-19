import http from 'http';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const updateEuaSettings = vi.fn(async (body: unknown) => body);

vi.mock('../../middleware/auth.middleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../middleware/auth.middleware')>()),
  // The caller's roles come from a test header instead of a signed token.
  requireAuth: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
    const roles = String(req.headers['x-test-roles'] ?? '').split(',').filter(Boolean);
    (req as express.Request & { auth?: unknown }).auth = { userId: 7, email: 'test@example.com', role: roles[0] ?? '', roles };
    next();
  },
}));

vi.mock('../../services/ai/fieldAssist.service', () => ({
  FieldAssistService: class {
    getEuaSettings = () => ({ enabled: true });
    updateEuaSettings = updateEuaSettings;
  },
}));

describe('eua.routes settings', () => {
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    const { mountEuaRoutes } = await import('../eua.routes');
    mountEuaRoutes(app, { euaRateLimiter: (_req, _res, next) => next() });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const put = (roles: string) => fetch(`${baseUrl}/api/eua/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-test-roles': roles },
    body: JSON.stringify({ enabled: false }),
  });

  it('refuses a user who is not an admin or developer, and changes nothing', async () => {
    updateEuaSettings.mockClear();
    const response = await put('USER');
    expect(response.status).toBe(403);
    expect(updateEuaSettings).not.toHaveBeenCalled();
  });

  it('lets an admin or a developer change the settings', async () => {
    for (const roles of ['ADMIN', 'DEVELOPER']) {
      updateEuaSettings.mockClear();
      const response = await put(roles);
      expect(response.status).toBe(200);
      expect(updateEuaSettings).toHaveBeenCalledWith({ enabled: false });
    }
  });

  it('still lets any signed-in user read the settings', async () => {
    const response = await fetch(`${baseUrl}/api/eua/settings`, { headers: { 'x-test-roles': 'USER' } });
    expect(response.status).toBe(200);
  });
});
