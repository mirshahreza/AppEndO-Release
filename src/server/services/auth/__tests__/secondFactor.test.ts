import bcrypt from 'bcryptjs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import cookieParser from 'cookie-parser';
import express from 'express';
import jwt from 'jsonwebtoken';
import type { Sequelize } from 'sequelize';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  db: null as unknown,
  events: [] as Array<{ event: string; userId?: number; success?: boolean }>,
  notices: [] as Array<{ userId: number; change: string }>,
  oauthUserId: 0,
  oauthClaims: {} as Record<string, unknown>,
}));

vi.mock('../../../db/controlPlaneSequelize', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../db/controlPlaneSequelize')>(),
  getControlPlaneSequelize: () => state.db,
}));
vi.mock('../../../domain/users/userQueryHelpers', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../domain/users/userQueryHelpers')>(),
  readControlPlaneProvider: () => 'sqlite',
}));
vi.mock('../../email/email.service', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../email/email.service')>(),
  sendEmail: vi.fn(async () => ({ delivered: false, mode: 'log' as const })),
}));
vi.mock('../accountChangeNotice.service', () => ({
  notifyAccountChange: (userId: number, change: string) => state.notices.push({ userId, change }),
}));
vi.mock('../../../../core/identity/TokenExchangeEngine', () => ({
  exchangeOAuthToken: vi.fn(async () => ({ accessToken: 'provider-token' })),
  fetchOAuthProfile: vi.fn(async () => ({ subject: 's', emailVerified: true, rawClaims: state.oauthClaims })),
}));
vi.mock('../../../../core/identity/IdentityLinkService', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../../core/identity/IdentityLinkService')>(),
  resolveOAuthUserLink: vi.fn(async () => ({ kind: 'login', userId: state.oauthUserId })),
}));
vi.mock('../sessionAudit.service', () => ({
  logAuthEvent: vi.fn(async (_audit: unknown, event: string, options?: { userId?: number; success?: boolean }) => {
    state.events.push({ event, userId: options?.userId, success: options?.success });
  }),
}));
vi.mock('../authSettings.service', () => ({
  readAuthLoginSettings: () => ({ allowUsername: true, allowEmail: true, allowMobile: false }),
  readAuthOtpSettings: () => ({ enabled: true, channelEmail: true, expirySeconds: 300, maxAttempts: 5 }),
  readAuthVerificationSettings: () => ({ emailVerifyEnabled: true, emailVerifyRequired: false }),
}));
vi.mock('../../settings/appSettings.service', () => ({
  readAuthLockoutSettings: () => ({ enabled: true, maxFailures: 5, windowMs: 900_000, lockMs: 900_000 }),
}));
vi.mock('../../attributes/requiredAttributes.service', () => ({
  resolveMissingRequiredAttributes: vi.fn(async () => []),
  formatMissingRequiredAttributesMessage: vi.fn(),
  REQUIRED_ATTRIBUTES_MISSING_CODE: 'REQUIRED_ATTRIBUTES_MISSING',
}));
vi.mock('../../attributes/sessionContext.service', () => ({
  resolveAndCacheSessionContext: vi.fn(async () => ({ clientContext: {}, serverContext: {} })),
}));
vi.mock('../../../domain/users/userRolesCache', () => ({
  setCachedUserRoles: vi.fn(),
  getCachedUserRoles: vi.fn(async () => null),
  invalidateUserRolesCache: vi.fn(),
}));

import { completeOAuthCallback } from '../../../../core/identity/OAuthFlowEngine';
import { bootstrapProviderRegistry } from '../../../../core/identity/ProviderRegistry';
import { createOAuthSession } from '../../../../core/identity/stateStore';
import { getAccessTokenSecret, LOGIN_CHALLENGE_COOKIE_NAME } from '../../../constants/auth';
import { AuthController } from '../../../controllers/auth.controller';
import { SecondFactorController } from '../../../controllers/secondFactor.controller';
import { getAuthThrottleModel, getUserRecoveryCodeModel, getUserTotpModel } from '../../../domain/auth/authSecuritySequelizeModels';
import { signAssistantDispatchMark, ASSISTANT_DISPATCH_HEADER } from '../../../domain/client-context/assistantDispatchMark';
import { getCredentialVaultModel } from '../../../domain/security/credentialVault/credentialVaultSequelizeModel';
import { lockUser, updateUserPasswordHash } from '../../../domain/users/userRepository';
import { assignUserRoles } from '../../../domain/users/userRoleRepository';
import { getRoleModel, getUserModel, getUserRoleModel } from '../../../domain/users/userSequelizeModels';
import { resetTokenVersionCacheForTests } from '../../../domain/users/userTokenVersion';
import { requireAuth, requireRole, verifyAccessToken } from '../../../middleware/auth.middleware';
import { errorMiddleware } from '../../../middleware/error.middleware';
import { requireOwnSession, requireRecentAuth } from '../../../middleware/requireRecentAuth';
import { createSqliteControlPlane } from '../../../test/sqliteControlPlane';
import { resetLoginAttemptsForTests } from '../loginAttempt.service';
import { login, loginAs } from '../login.service';
import { refreshSession, resetRefreshRotationGraceForTests } from '../refreshToken.service';
import { signAccessToken } from '../token.service';
import { decodeBase32, totpCodeOfStep, totpStepAt } from '../totp';
import {
  confirmTotpEnrolment,
  isSecondFactorOn,
  removeSecondFactor,
  renewRecoveryCodes,
  startTotpEnrolment,
  turnSecondFactorOff,
  useSecondFactorCode,
} from '../totp.service';

const plane = createSqliteControlPlane();
let sequelize: Sequelize;
let server: Server;
let counter = 0;

const IP = '203.0.113.9';
const audit = { ipAddress: IP, userAgent: 'vitest' };
const PASSWORD = 'violet harbour lantern';
const START = new Date('2026-05-01T10:00:00Z').getTime();

const addUser = async (roles: string[] = []) => {
  counter += 1;
  const row = await getUserModel(sequelize).create({
    username: `person${counter}`,
    email: null,
    passwordHash: bcrypt.hashSync(PASSWORD, 4),
    locked: 0,
  });
  const id = Number(row.get('id'));
  for (const roleName of roles) await getUserRoleModel(sequelize).create({ userId: String(id), roleName });
  return { id, username: `person${counter}` };
};

const codeNow = (secret: string, offset = 0): string =>
  totpCodeOfStep(decodeBase32(secret), totpStepAt(Date.now()) + offset);

const nextStep = (): void => { vi.setSystemTime(Date.now() + 30_000); };

const enrol = async (userId: number) => {
  const { secret } = await startTotpEnrolment({ userId, audit, password: PASSWORD });
  const { recoveryCodes } = await confirmTotpEnrolment({ userId, audit, code: codeNow(secret) });
  nextStep();
  return { secret, recoveryCodes };
};

const firstStep = async (identifier: string) => {
  const result = await login({ identifier, password: PASSWORD, ip: IP, audit });
  if (!('challengeSecret' in result)) throw new Error('No challenge.');
  return { challengeId: result.body.challengeId, challengeSecret: result.challengeSecret };
};

const secondStep = (challenge: { challengeId: number; challengeSecret: string }, otpCode: string) =>
  login({ password: '', ip: IP, audit, otpCode, ...challenge });

type Answer = { status: number; body: Record<string, unknown>; setCookie: string };

const call = async (method: string, path: string, options: { headers?: Record<string, string>; body?: object } = {}): Promise<Answer> => {
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...options.headers },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  return {
    status: response.status,
    body: await response.json() as Record<string, unknown>,
    setCookie: response.headers.getSetCookie().join('\n'),
  };
};

const statusOf = (promise: Promise<unknown>) => promise.then(() => 200, (error: { statusCode?: number }) => error.statusCode);

describe('second factor and recent sign-in (#327)', () => {
  beforeAll(async () => {
    sequelize = plane.connect();
    state.db = sequelize;
    await plane.createTables(sequelize);
    await getCredentialVaultModel(sequelize).sync();
    for (const name of ['ADMIN', 'STAFF']) await getRoleModel(sequelize).create({ name });

    const auth = new AuthController();
    const own = new SecondFactorController();
    const app = express();
    app.use(express.json(), cookieParser());
    app.post('/api/auth/login', auth.login);
    app.post('/api/auth/reauth', requireAuth, requireOwnSession, own.reauth);
    app.get('/api/auth/second-factor', requireAuth, requireOwnSession, own.status);
    app.post('/sensitive', requireAuth, requireRecentAuth, (_req, res) => { res.json({ done: true }); });
    app.get('/admin', requireAuth, requireRole('ADMIN'), (_req, res) => { res.json({ done: true }); });
    app.use(errorMiddleware);
    await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  }, 120_000);

  afterAll(async () => {
    await new Promise((resolve) => { server.close(resolve); });
    await plane.remove();
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: START });
    state.events.length = 0;
    state.notices.length = 0;
    resetLoginAttemptsForTests();
    resetRefreshRotationGraceForTests();
    resetTokenVersionCacheForTests();
    await getAuthThrottleModel(sequelize).destroy({ where: {} });
  });

  afterEach(() => { vi.useRealTimers(); });

  describe('setup', () => {
    it('needs the password, and is on only after a right code', async () => {
      const user = await addUser();
      expect(await statusOf(startTotpEnrolment({ userId: user.id, audit, password: 'wrong' }))).toBe(400);
      const { secret } = await startTotpEnrolment({ userId: user.id, audit, password: PASSWORD });
      expect(await isSecondFactorOn(user.id)).toBe(false);
      expect(await statusOf(confirmTotpEnrolment({ userId: user.id, audit, code: '000000' }))).toBe(400);
      expect(await isSecondFactorOn(user.id)).toBe(false);
      const { recoveryCodes } = await confirmTotpEnrolment({ userId: user.id, audit, code: codeNow(secret) });
      expect(new Set(recoveryCodes).size).toBe(10);
      expect(await isSecondFactorOn(user.id)).toBe(true);
      expect(state.notices).toEqual([{ userId: user.id, change: 'second-factor-on' }]);
      // A second setup would replace the app of the user.
      expect(await statusOf(startTotpEnrolment({ userId: user.id, audit, password: PASSWORD }))).toBe(409);
    });

    it('forgets an unconfirmed key after ten minutes', async () => {
      const user = await addUser();
      const { secret } = await startTotpEnrolment({ userId: user.id, audit, password: PASSWORD });
      vi.setSystemTime(Date.now() + 10 * 60_000);
      expect(await statusOf(confirmTotpEnrolment({ userId: user.id, audit, code: codeNow(secret) }))).toBe(400);
    });

    it('stores neither the key nor a recovery code as text', async () => {
      const user = await addUser();
      const { secret, recoveryCodes } = await enrol(user.id);
      const rows = JSON.stringify([
        await getUserTotpModel(sequelize).findAll({ raw: true }),
        await getUserRecoveryCodeModel(sequelize).findAll({ raw: true }),
        await getCredentialVaultModel(sequelize).findAll({ raw: true }),
      ]);
      expect(rows).not.toContain(secret);
      for (const code of recoveryCodes) {
        expect(rows).not.toContain(code);
        expect(rows).not.toContain(code.replace(/-/g, ''));
      }
    });

    it('turns off only with the password and a code, and removes the key', async () => {
      const user = await addUser();
      const { secret } = await enrol(user.id);
      const { secretRef } = (await getUserTotpModel(sequelize).findOne({ where: { userId: String(user.id) }, raw: true }))!;
      const off = (password: string, code: string) => statusOf(turnSecondFactorOff({ userId: user.id, audit, password, code }));
      expect(await off('wrong', codeNow(secret))).toBe(400);
      expect(await off(PASSWORD, '000000')).toBe(400);
      expect(await isSecondFactorOn(user.id)).toBe(true);
      expect(await off(PASSWORD, codeNow(secret))).toBe(200);
      expect(await isSecondFactorOn(user.id)).toBe(false);
      expect(await getUserRecoveryCodeModel(sequelize).count({ where: { userId: String(user.id) } })).toBe(0);
      expect(await getCredentialVaultModel(sequelize).count({ where: { ownerId: secretRef } })).toBe(0);
    });
  });

  describe('sign-in', () => {
    it('gives a challenge after the right password, and no session', async () => {
      const user = await addUser();
      await enrol(user.id);
      const result = await login({ identifier: user.username, password: PASSWORD, ip: IP, audit });
      expect(result).not.toHaveProperty('cookies');
      expect(result.body).toMatchObject({ requiresOtp: true, secondFactor: true });
      expect(JSON.stringify(result.body)).not.toContain((result as { challengeSecret: string }).challengeSecret);
    });

    it('signs in with the code, and never twice with the same one', async () => {
      const user = await addUser();
      const { secret } = await enrol(user.id);
      const code = codeNow(secret);
      expect(await secondStep(await firstStep(user.username), code)).toHaveProperty('cookies');
      expect(await statusOf(secondStep(await firstStep(user.username), code))).toBe(400);
      nextStep();
      expect(await secondStep(await firstStep(user.username), codeNow(secret))).toHaveProperty('cookies');
    });

    it('lets one of two parallel uses of a code through', async () => {
      const user = await addUser();
      const { secret } = await enrol(user.id);
      const code = codeNow(secret);
      const results = await Promise.all([useSecondFactorCode(user.id, code), useSecondFactorCode(user.id, code)]);
      expect(results.filter(Boolean)).toHaveLength(1);
    });

    it('works only in the browser that did the first step', async () => {
      const user = await addUser();
      const { secret } = await enrol(user.id);
      const challenge = await firstStep(user.username);
      expect(await statusOf(secondStep({ ...challenge, challengeSecret: '' }, codeNow(secret)))).toBe(400);
      // The refused try used nothing up.
      expect(await secondStep(challenge, codeNow(secret))).toHaveProperty('cookies');
    });

    it('keeps the first step in an HttpOnly cookie', async () => {
      const user = await addUser();
      const { secret } = await enrol(user.id);
      const first = await call('POST', '/api/auth/login', { body: { identifier: user.username, password: PASSWORD } });
      const cookie = first.setCookie;
      expect(cookie).toContain(`${LOGIN_CHALLENGE_COOKIE_NAME}=`);
      expect(cookie).toContain('HttpOnly');
      expect(cookie).not.toContain('access_token');
      const body = { challengeId: first.body.challengeId, otpCode: codeNow(secret) };
      expect((await call('POST', '/api/auth/login', { body })).status).toBe(400);
      const second = await call('POST', '/api/auth/login', { body, headers: { Cookie: cookie.split(';')[0]! } });
      expect(second.status).toBe(200);
      expect(second.setCookie).toContain('access_token=');
    });

    it('takes a recovery code once', async () => {
      const user = await addUser();
      const { recoveryCodes } = await enrol(user.id);
      expect(await secondStep(await firstStep(user.username), recoveryCodes[0]!.toLowerCase())).toHaveProperty('cookies');
      expect(await statusOf(secondStep(await firstStep(user.username), recoveryCodes[0]!))).toBe(400);
      expect(await secondStep(await firstStep(user.username), recoveryCodes[1]!)).toHaveProperty('cookies');
    });

    it('drops the old recovery codes when new ones are made', async () => {
      const user = await addUser();
      const { secret, recoveryCodes } = await enrol(user.id);
      const fresh = await renewRecoveryCodes({ userId: user.id, audit, code: codeNow(secret) });
      expect(await useSecondFactorCode(user.id, recoveryCodes[0]!)).toBeNull();
      expect(await useSecondFactorCode(user.id, fresh.recoveryCodes[0]!)).toBe('recovery');
    });

    it('counts wrong codes over all challenges, although the password was right', async () => {
      const user = await addUser();
      await enrol(user.id);
      const statuses: unknown[] = [];
      for (let round = 0; round < 6; round += 1) {
        const challenge = await firstStep(user.username).catch((error: { statusCode?: number }) => error.statusCode);
        statuses.push(typeof challenge === 'object' ? await statusOf(secondStep(challenge, '000000')) : challenge);
      }
      expect(statuses).toEqual([400, 400, 400, 400, 400, 429]);
    });

    describe('through an identity provider', () => {
      const redirectUri = 'http://localhost/api/auth/oauth/idp/callback';
      const signInOutside = async (userId: number, returnTo?: string) => {
        bootstrapProviderRegistry([{
          id: 'idp', kind: 'google-oauth', label: 'IdP', enabled: true, clientId: 'c', clientSecret: 's', redirectUri, autoProvision: false,
        } as never]);
        state.oauthUserId = userId;
        const { sessionId, state: nonce, browserKey } = createOAuthSession({ providerId: 'idp', redirectUri, returnTo });
        return completeOAuthCallback({ providerId: 'idp', code: 'x', stateParam: `${sessionId}.${nonce}`, browserKey, audit });
      };

      beforeEach(() => { state.oauthClaims = {}; });

      it('asks for the code there too', async () => {
        const user = await addUser();
        expect(await signInOutside(user.id, '/settings')).toMatchObject({ sessionResult: { cookies: expect.anything() }, returnTo: '/settings' });
        await enrol(user.id);
        const result = await signInOutside(user.id);
        expect(result).not.toHaveProperty('sessionResult');
        expect(result).toMatchObject({ secondFactor: { challengeSecret: expect.any(String), body: { requiresOtp: true } }, returnTo: '/' });
      });

      it('opens no other site afterwards', async () => {
        const user = await addUser();
        for (const target of ['//evil.example', '/\\evil.example', 'https://evil.example', '/a\nb']) {
          expect(await signInOutside(user.id, target)).toMatchObject({ returnTo: '/' });
        }
      });

      it('takes the time of the sign-in from the provider when it tells it', async () => {
        const user = await addUser();
        state.oauthClaims = { auth_time: START / 1000 - 3600 };
        const result = await signInOutside(user.id);
        const cookies = (result as { sessionResult: { cookies: { accessToken: string } } }).sessionResult.cookies;
        expect(verifyAccessToken(cookies.accessToken)?.authTime).toBe(START / 1000 - 3600);
      });
    });

    it('is a normal sign-in again after a reset', async () => {
      const user = await addUser();
      await enrol(user.id);
      expect(await removeSecondFactor(user.id)).toBe(true);
      expect(await removeSecondFactor(user.id)).toBe(false);
      expect(await login({ identifier: user.username, password: PASSWORD, ip: IP, audit })).toHaveProperty('cookies');
    });
  });

  describe('recent sign-in', () => {
    const sessionOf = async (username: string) => {
      const result = await login({ identifier: username, password: PASSWORD, ip: IP, audit });
      if (!('cookies' in result)) throw new Error('No session.');
      return result.cookies;
    };
    const cookiesOf = (tokens: { accessToken: string; refreshToken: string }) =>
      `access_token=${tokens.accessToken}; refresh_token=${tokens.refreshToken}`;
    const sensitive = (accessToken: string, headers: Record<string, string> = {}) =>
      call('POST', '/sensitive', { headers: { Authorization: `Bearer ${accessToken}`, ...headers } });

    it('passes for ten minutes; a refresh does not make it longer', async () => {
      const user = await addUser();
      const first = await sessionOf(user.username);
      expect((await sensitive(first.accessToken)).status).toBe(200);

      vi.setSystemTime(Date.now() + 10 * 60_000 + 1000);
      const next = await refreshSession(first.refreshToken, audit);
      expect(verifyAccessToken(next.cookies.accessToken)?.authTime).toBe(verifyAccessToken(first.accessToken)?.authTime ?? START / 1000);
      const refused = await sensitive(next.cookies.accessToken);
      expect(refused.status).toBe(403);
      expect(refused.body).toMatchObject({ code: 'REAUTH_REQUIRED', errorKey: 'auth.public.reauth.required' });
    });

    it('starts again after the password was given', async () => {
      const user = await addUser();
      const first = await sessionOf(user.username);
      vi.setSystemTime(Date.now() + 11 * 60_000);
      const reauth = (password: string) =>
        call('POST', '/api/auth/reauth', { headers: { Cookie: cookiesOf(first) }, body: { password } });
      expect((await reauth('wrong')).status).toBe(400);
      const answer = await reauth(PASSWORD);
      expect(answer.status).toBe(200);
      const token = /access_token=([^;]+)/.exec(answer.setCookie)![1]!;
      expect((await sensitive(token)).status).toBe(200);
      // The old refresh token was exchanged, so it opens nothing any more.
      expect(await statusOf(refreshSession(first.refreshToken, audit))).toBe(401);
    });

    it('asks for the code, not the password, when a second factor is on', async () => {
      const user = await addUser();
      const first = await sessionOf(user.username);
      const { secret } = await enrol(user.id);
      const reauth = (body: object) => call('POST', '/api/auth/reauth', { headers: { Cookie: cookiesOf(first) }, body });
      expect((await reauth({ password: PASSWORD })).status).toBe(400);
      expect((await reauth({ otpCode: codeNow(secret) })).status).toBe(200);
    });

    it('refuses a token without a sign-in time', async () => {
      const token = jwt.sign({ sub: 1, email: '', role: 'ADMIN', roles: ['ADMIN'], type: 'access' }, getAccessTokenSecret(), { expiresIn: 60 });
      expect((await sensitive(token)).body.code).toBe('REAUTH_REQUIRED');
    });

    it('never passes in a login-as session', async () => {
      const admin = await addUser(['ADMIN']);
      const user = await addUser();
      const result = await loginAs({ targetUserId: user.id, actorUserId: admin.id, actorRoles: ['ADMIN'], audit });
      const refused = await sensitive(result.cookies.accessToken);
      expect(refused.body.code).toBe('REAUTH_NOT_POSSIBLE');
      const reauth = await call('POST', '/api/auth/reauth', { headers: { Cookie: cookiesOf(result.cookies) }, body: { password: PASSWORD } });
      expect(reauth.body.code).toBe('REAUTH_NOT_POSSIBLE');
    });

    it('never passes for the assistant, and says why', async () => {
      const user = await addUser();
      const { accessToken } = await sessionOf(user.username);
      const refused = await sensitive(accessToken, { [ASSISTANT_DISPATCH_HEADER]: signAssistantDispatchMark({ runId: 'run-1' }) });
      expect(refused.status).toBe(403);
      expect(refused.body.code).toBe('REAUTH_NOT_POSSIBLE');
      expect(refused.body.error).toContain('assistant');
    });
  });

  describe('token version', () => {
    const admin = async (token: string) => (await call('GET', '/admin', { headers: { Authorization: `Bearer ${token}` } })).status;

    const adminToken = async () => {
      const user = await addUser(['ADMIN']);
      await addUser(['ADMIN']);
      const result = await login({ identifier: user.username, password: PASSWORD, ip: IP, audit });
      if (!('cookies' in result)) throw new Error('No session.');
      expect(await admin(result.cookies.accessToken)).toBe(200);
      return { user, tokens: result.cookies };
    };

    it('ends an access token on admin routes after a role change', async () => {
      const { user, tokens } = await adminToken();
      await assignUserRoles(user.id, ['STAFF']);
      expect(await admin(tokens.accessToken)).toBe(401);
    });

    it('keeps the token when the roles stay the same', async () => {
      const { user, tokens } = await adminToken();
      await assignUserRoles(user.id, ['ADMIN']);
      expect(await admin(tokens.accessToken)).toBe(200);
    });

    it('ends it after a lock and after a new password', async () => {
      const locked = await adminToken();
      await lockUser(null, locked.user.id);
      expect(await admin(locked.tokens.accessToken)).toBe(401);
      const changed = await adminToken();
      await updateUserPasswordHash(bcrypt.hashSync('another long phrase', 4), changed.user.id, false);
      expect(await admin(changed.tokens.accessToken)).toBe(401);
    });

    it('sees a change made on another node within fifteen seconds', async () => {
      const { user, tokens } = await adminToken();
      await getUserModel(sequelize).update({ tokenVersion: 9 }, { where: { id: String(user.id) } });
      expect(await admin(tokens.accessToken)).toBe(200);
      vi.setSystemTime(Date.now() + 15_001);
      expect(await admin(tokens.accessToken)).toBe(401);
    });

    it('counts as version 0 while the column does not exist yet', async () => {
      const old = plane.connect();
      state.db = old;
      try {
        await sequelize.query('ALTER TABLE base_users RENAME COLUMN token_version TO token_version_later');
        const token = signAccessToken({ id: 1, email: '', role: 'ADMIN', roles: ['ADMIN'] });
        expect(await admin(token)).toBe(200);
      } finally {
        await sequelize.query('ALTER TABLE base_users RENAME COLUMN token_version_later TO token_version');
        state.db = sequelize;
      }
    });
  });
});
