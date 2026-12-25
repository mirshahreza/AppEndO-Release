/**
 * #437 — force a password change on first sign-in.
 * - The flag is set for a generated bootstrap admin password and for admin password resets.
 * - A session with the flag reaches only GET /api/auth/me and POST /api/auth/change-password (server-enforced).
 */
import type { AddressInfo } from 'node:net';
import express from 'express';
import cookieParser from 'cookie-parser';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const userModel = vi.hoisted(() => ({
  findOne: vi.fn(),
  update: vi.fn(),
}));

vi.mock('../../domain/users/userSequelizeModels', () => ({
  getUserModel: () => userModel,
}));

vi.mock('../../domain/users/userRepository', () => ({
  findUserIdEmail: vi.fn(async (userId: number) => ({ id: userId, email: 'user@example.test' })),
  findAuthUserRecordById: vi.fn(async (userId: number) => ({ id: userId, email: 'user@example.test', username: 'user', roles: [] })),
  revokeUserRefreshTokens: vi.fn(),
  updateUserPasswordHash: vi.fn(),
}));

vi.mock('../../domain/users/userRoleRepository', () => ({
  getUserRolesForRequest: vi.fn(async (userId: number) => (userId === 1 ? ['ADMIN'] : ['STAFF'])),
}));

vi.mock('../../services/auth.service', () => ({
  logAuthEvent: vi.fn(),
}));

vi.mock('../../utils/usersHelpers', () => ({
  dispatchResetPasswordNotification: vi.fn(),
  generateRandomPassword: vi.fn(() => 'Generated-Reset-9x'),
}));

import { loadAuthSecrets, resetAuthSecretsForTests } from '../../config/authSecrets';
import { ensureBootstrapAdminPassword } from '../../db/bootstrapAdminPassword';
import { updateUserPasswordHash } from '../../domain/users/userRepository';
import {
  isPasswordChangeAllowedRoute,
  optionalAuth,
  PASSWORD_CHANGE_REQUIRED_CODE,
  requireAuth,
} from '../../middleware/auth.middleware';
import { signAccessToken } from '../../services/auth/token.service';
import { adminChangePassword, adminResetPassword } from '../../services/users/userPassword.service';

const actor = { userId: 1, email: 'admin@example.test', role: 'ADMIN', roles: ['ADMIN'] } as never;
const audit = { ip: '127.0.0.1', userAgent: 'vitest' } as never;

describe('#437 the flag is set where someone else chose the password', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sets the flag when the bootstrap admin gets a generated password', async () => {
    userModel.findOne.mockResolvedValue({ id: '1', email: '', passwordHash: 'stub' });
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      await expect(ensureBootstrapAdminPassword({}, true)).resolves.toBe('generated');
    } finally {
      log.mockRestore();
    }
    expect(userModel.update).toHaveBeenCalledTimes(1);
    expect(userModel.update.mock.calls[0][0].mustChangePassword).toBe(true);
  });

  it('does not set the flag for an operator-chosen or dev password', async () => {
    userModel.findOne.mockResolvedValue({ id: '1', email: '', passwordHash: 'stub' });
    await expect(ensureBootstrapAdminPassword({ APPENDO_ADMIN_PASSWORD: 'operator-chosen' }, true)).resolves.toBe('env');
    await expect(ensureBootstrapAdminPassword({}, false)).resolves.toBe('dev-default');
    expect(userModel.update.mock.calls.map((call) => call[0].mustChangePassword)).toEqual([false, false]);
  });

  it('sets the flag when an admin resets a password', async () => {
    await adminResetPassword(actor, audit, 42);
    expect(updateUserPasswordHash).toHaveBeenCalledWith(expect.stringMatching(/^\$2/), 42, true);
  });

  it('sets the flag when an admin sets a password for a user', async () => {
    await adminChangePassword(actor, audit, 42, 'Admin-Chosen-1x');
    expect(updateUserPasswordHash).toHaveBeenCalledWith(expect.stringMatching(/^\$2/), 42, true);
  });
});

describe('#437 the server allows only a password change while the flag is set', () => {
  let baseUrl = '';
  let server: ReturnType<express.Express['listen']>;

  beforeAll(async () => {
    loadAuthSecrets({
      accessTokenSecret: 'test-access-secret-437-0123456789abcdef',
      refreshTokenSecret: 'test-refresh-secret-437-0123456789abcdef',
    });
    const app = express();
    app.use(cookieParser());
    app.get('/api/auth/me', optionalAuth, (req, res) => {
      res.json({ success: true, mustChangePassword: Boolean(req.auth?.mustChangePassword) });
    });
    app.post('/api/auth/change-password', requireAuth, (req, res) => {
      res.json({ success: true, userId: req.auth?.userId });
    });
    app.get('/api/users', requireAuth, (_req, res) => {
      res.json({ success: true });
    });
    app.get('/api/boot', optionalAuth, (req, res) => {
      res.json({ success: true, signedIn: Boolean(req.auth) });
    });
    app.post('/api/auth/login-as/:id', requireAuth, (_req, res) => {
      res.json({ success: true });
    });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    resetAuthSecretsForTests();
  });

  const tokenFor = (mustChangePassword: boolean) => signAccessToken({
    id: 7,
    email: 'admin@example.test',
    role: 'ADMIN',
    roles: ['ADMIN'],
    mustChangePassword,
  });

  const call = (method: 'GET' | 'POST', route: string, token: string) => fetch(`${baseUrl}${route}`, {
    method,
    headers: { authorization: `Bearer ${token}` },
  });

  it('answers 403 PASSWORD_CHANGE_REQUIRED on any other route', async () => {
    const token = tokenFor(true);
    for (const [method, route] of [['GET', '/api/users'], ['POST', '/api/auth/login-as/9']] as const) {
      const response = await call(method, route, token);
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ success: false, code: PASSWORD_CHANGE_REQUIRED_CODE });
    }
  });

  it('treats the session as anonymous on other optional-auth routes such as /api/boot', async () => {
    const response = await call('GET', '/api/boot', tokenFor(true));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, signedIn: false });
    expect(await (await call('GET', '/api/boot', tokenFor(false))).json()).toEqual({ success: true, signedIn: true });
  });

  it('lets the session read /api/auth/me and change the password', async () => {
    const token = tokenFor(true);
    const me = await call('GET', '/api/auth/me', token);
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual({ success: true, mustChangePassword: true });
    const change = await call('POST', '/api/auth/change-password', token);
    expect(change.status).toBe(200);
    expect(await change.json()).toEqual({ success: true, userId: 7 });
  });

  it('leaves a session without the flag unrestricted', async () => {
    const token = tokenFor(false);
    expect((await call('GET', '/api/users', token)).status).toBe(200);
    expect(await (await call('GET', '/api/auth/me', token)).json()).toEqual({ success: true, mustChangePassword: false });
  });

  it('matches allowed routes by method and exact path', () => {
    expect(isPasswordChangeAllowedRoute('GET', '/api/auth/me?x=1')).toBe(true);
    expect(isPasswordChangeAllowedRoute('post', '/api/auth/change-password/')).toBe(true);
    expect(isPasswordChangeAllowedRoute('GET', '/api/auth/change-password')).toBe(false);
    expect(isPasswordChangeAllowedRoute('GET', '/api/auth/me/extra')).toBe(false);
    expect(isPasswordChangeAllowedRoute('GET', '/api/users')).toBe(false);
  });
});
