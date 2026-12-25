import bcrypt from 'bcryptjs';
import type { Sequelize } from 'sequelize';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  db: null as unknown,
  mails: [] as Array<{ to: string; subject: string; text: string }>,
  events: [] as Array<{ event: string; actorUserId?: number; success?: boolean; metadata?: unknown }>,
  otpEnabled: false,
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
  sendEmail: vi.fn(async (mail: { to: string; subject: string; text: string }) => {
    state.mails.push(mail);
    return { delivered: false, mode: 'log' as const };
  }),
}));
vi.mock('../sessionAudit.service', () => ({
  logAuthEvent: vi.fn(async (audit: { actorUserId?: number }, event: string, options?: { success?: boolean; metadata?: unknown }) => {
    state.events.push({ event, actorUserId: audit.actorUserId, success: options?.success, metadata: options?.metadata });
  }),
}));
vi.mock('../authSettings.service', () => ({
  readAuthLoginSettings: () => ({ allowUsername: true, allowEmail: true, allowMobile: false }),
  readAuthOtpSettings: () => ({ enabled: state.otpEnabled, channelEmail: true, expirySeconds: 300, maxAttempts: 5 }),
  readAuthVerificationSettings: () => ({ emailVerifyEnabled: true, emailVerifyRequired: false }),
  readAuthRegistrationSettings: () => ({ enabled: true, requireTerms: false, defaultRole: '' }),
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
vi.mock('../../../domain/users/userRolesCache', () => ({ setCachedUserRoles: vi.fn() }));
vi.mock('../../../domain/users/userRoleRepository', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../domain/users/userRoleRepository')>(),
  getUserRolesForRequest: async (userId: number) => (await findAuthUserRecordById(userId))?.roles ?? [],
}));

import { getAuthThrottleModel } from '../../../domain/auth/authSecuritySequelizeModels';
import {
  findAuthUserRecordById,
  lockUser,
  updateUserEmail,
  updateUserPasswordHash,
} from '../../../domain/users/userRepository';
import { getAuthRefreshTokenModel, getRoleModel, getUserModel, getUserRoleModel } from '../../../domain/users/userSequelizeModels';
import type { Request } from 'express';
import { ACCESS_COOKIE_NAME } from '../../../constants/auth';
import { tryAttachAuth, verifyAccessToken, verifyRefreshToken } from '../../../middleware/auth.middleware';
import { createSqliteControlPlane } from '../../../test/sqliteControlPlane';
import { needsPasswordRehash } from '../../../utils/bcryptAsync';
import { waitForBackgroundWork } from '../authBackground';
import { resetLoginAttemptsForTests } from '../loginAttempt.service';
import { changePassword, login, loginAs } from '../login.service';
import { requestPasswordReset, resetPasswordWithToken } from '../passwordRecovery.service';
import { logoutSession, refreshSession, resetRefreshRotationGraceForTests } from '../refreshToken.service';
import { registerUser, resendVerificationEmail } from '../registration.service';
import { requestEmailChange, verifyEmailToken } from '../verification.service';

const plane = createSqliteControlPlane();
let sequelize: Sequelize;
let counter = 0;

const IP = '203.0.113.5';
const audit = { ipAddress: IP, userAgent: 'vitest' };
const PASSWORD = 'violet harbour lantern';

const addUser = async (options: { roles?: string[]; locked?: number; hash?: string; verified?: boolean } = {}) => {
  counter += 1;
  const row = await getUserModel(sequelize).create({
    username: `person${counter}`,
    email: `person${counter}@example.com`,
    passwordHash: options.hash ?? bcrypt.hashSync(PASSWORD, 4),
    locked: options.locked ?? 0,
    emailVerifiedAt: options.verified ? new Date() : null,
  });
  const id = Number(row.get('id'));
  for (const roleName of options.roles ?? []) {
    await getUserRoleModel(sequelize).create({ userId: String(id), roleName });
  }
  return { id, username: `person${counter}`, email: `person${counter}@example.com` };
};

const signIn = (identifier: string, password = PASSWORD, extra: { otpCode?: string; challengeId?: number } = {}) =>
  login({ identifier, password, ip: IP, audit, ...extra });

const sessionOf = async (identifier: string) => {
  const result = await signIn(identifier);
  if (!('cookies' in result)) throw new Error('No session.');
  return result.cookies;
};

const openSessions = (userId: number): Promise<number> =>
  getAuthRefreshTokenModel(sequelize).count({ where: { userId: String(userId), revokedAt: null } });

const tokenFromMail = (subject: string): string => {
  const mail = state.mails.find((item) => item.subject.includes(subject));
  return decodeURIComponent(/token=([^&\s]+)/.exec(mail?.text ?? '')?.[1] ?? '');
};

describe('account security (#327)', () => {
  beforeAll(async () => {
    sequelize = plane.connect();
    state.db = sequelize;
    await plane.createTables(sequelize);
    for (const name of ['ADMIN', 'STAFF']) await getRoleModel(sequelize).create({ name });
  }, 120_000);

  afterAll(() => plane.remove());

  beforeEach(async () => {
    state.mails.length = 0;
    state.events.length = 0;
    state.otpEnabled = false;
    resetLoginAttemptsForTests();
    resetRefreshRotationGraceForTests();
    await getAuthThrottleModel(sequelize).destroy({ where: {} });
    return waitForBackgroundWork;
  });

  describe('sign-in', () => {
    it('refuses a long identifier before any work (R3)', async () => {
      const compare = vi.spyOn(bcrypt, 'compare');
      await expect(signIn(`${'a'.repeat(250)}@x.io`)).rejects.toMatchObject({ statusCode: 400 });
      expect(compare).not.toHaveBeenCalled();
      expect(state.events).toEqual([]);
      expect(await getAuthThrottleModel(sequelize).count()).toBe(0);
      compare.mockRestore();
    });

    it('slows down guessing but never locks the account, not even the admin (L1)', async () => {
      const admin = await addUser({ roles: ['ADMIN'] });
      for (let i = 0; i < 5; i += 1) {
        await expect(signIn(admin.username, 'wrong')).rejects.toMatchObject({ statusCode: 401 });
      }
      await expect(signIn(admin.username)).rejects.toMatchObject({ statusCode: 429 });
      expect((await findAuthUserRecordById(admin.id))?.locked).toBe(false);
    });

    it('counts email and username as one account (L1)', async () => {
      const user = await addUser();
      for (let i = 0; i < 5; i += 1) {
        await expect(signIn(i % 2 ? user.username : user.email, 'wrong')).rejects.toMatchObject({ statusCode: 401 });
      }
      await expect(signIn(user.email)).rejects.toMatchObject({ statusCode: 429 });
    });

    it('says "locked" only after the right password (L8)', async () => {
      const user = await addUser({ locked: 1 });
      await expect(signIn(user.username, 'wrong')).rejects.toMatchObject({
        statusCode: 401,
        body: { errorKey: 'auth.public.invalidCredentials' },
      });
      await expect(signIn(user.username)).rejects.toMatchObject({
        statusCode: 403,
        body: { errorKey: 'auth.public.accountLocked' },
      });
    });

    it('brings an old hash to the current cost and keeps the sessions (L9)', async () => {
      const user = await addUser();
      await sessionOf(user.username);
      await vi.waitFor(async () => {
        expect(needsPasswordRehash((await findAuthUserRecordById(user.id))!.password_hash)).toBe(false);
      }, 10_000);
      expect(await openSessions(user.id)).toBe(1);
      await expect(sessionOf(user.username)).resolves.toBeTruthy();
    });

    it('does not forget failures before the code is right, and counts wrong codes (L1, L2)', async () => {
      const user = await addUser();
      state.otpEnabled = true;
      const step = await signIn(user.username);
      const challengeId = (step.body as { challengeId: number }).challengeId;
      for (let i = 0; i < 5; i += 1) {
        await expect(signIn(user.username, PASSWORD, { challengeId, otpCode: '000000' })).rejects.toMatchObject({ statusCode: 400 });
      }
      await expect(signIn(user.username)).rejects.toMatchObject({ statusCode: 429 });
    });

    it('signs in with the mailed code', async () => {
      const user = await addUser();
      state.otpEnabled = true;
      const step = await signIn(user.username);
      const code = /code is (\d{6})/.exec(state.mails[0]!.text)![1]!;
      const done = await signIn(user.username, '', { challengeId: (step.body as { challengeId: number }).challengeId, otpCode: code });
      expect('cookies' in done).toBe(true);
    });
  });

  describe('sessions', () => {
    it('end when the user is locked, and a locked user cannot refresh (L3)', async () => {
      const user = await addUser();
      const { refreshToken } = await sessionOf(user.username);
      await lockUser(null, user.id);
      expect(await openSessions(user.id)).toBe(0);
      await expect(refreshSession(refreshToken, audit)).rejects.toMatchObject({ statusCode: 401 });

      const other = await addUser();
      const session = await sessionOf(other.username);
      await getUserModel(sequelize).update({ locked: 1 }, { where: { id: String(other.id) } });
      await expect(refreshSession(session.refreshToken, audit)).rejects.toMatchObject({ statusCode: 401 });
      expect(await openSessions(other.id)).toBe(0);
    });

    it('end when the password is written by any path (L4)', async () => {
      const user = await addUser();
      await sessionOf(user.username);
      await updateUserPasswordHash(bcrypt.hashSync('another one', 4), user.id, true);
      expect(await openSessions(user.id)).toBe(0);
    });

    it('all end when an exchanged refresh token comes back later (L7)', async () => {
      const user = await addUser();
      const stolen = (await sessionOf(user.username)).refreshToken;
      await refreshSession(stolen, audit);
      await sessionOf(user.username);
      resetRefreshRotationGraceForTests();

      // Inside the 30 seconds it is another tab or node: refused, nobody is signed out.
      await expect(refreshSession(stolen, audit)).rejects.toMatchObject({ statusCode: 401 });
      expect(await openSessions(user.id)).toBe(2);

      const jti = verifyRefreshToken(stolen)!.jti!;
      await getAuthRefreshTokenModel(sequelize).update({ revokedAt: new Date(Date.now() - 31_000) }, { where: { tokenJti: jti } });
      await expect(refreshSession(stolen, audit)).rejects.toMatchObject({ statusCode: 401 });
      expect(await openSessions(user.id)).toBe(0);
      expect(state.events.map((item) => item.event)).toContain('REFRESH_REUSE_DETECTED');
    });

    it('are not all closed by the token of a session that was signed out (L7)', async () => {
      const user = await addUser();
      const { refreshToken } = await sessionOf(user.username);
      await sessionOf(user.username);
      await logoutSession(refreshToken, audit);
      await expect(refreshSession(refreshToken, audit)).rejects.toMatchObject({ statusCode: 401 });
      expect(await openSessions(user.id)).toBe(1);
    });
  });

  describe('login-as (L7)', () => {
    it('names the actor, ends within an hour and is not extended by a refresh', async () => {
      const admin = await addUser({ roles: ['ADMIN'] });
      const target = await addUser({ roles: ['STAFF'] });
      const { cookies } = await loginAs({ targetUserId: target.id, actorUserId: admin.id, actorRoles: ['ADMIN'], audit });
      const started = verifyRefreshToken(cookies.refreshToken)!;
      expect(started.actorUserId).toBe(admin.id);
      expect(started.exp! - Date.now() / 1000).toBeLessThanOrEqual(3600);
      expect(verifyAccessToken(cookies.accessToken)?.actorUserId).toBe(admin.id);
      const req = { method: 'GET', originalUrl: '/api/x', headers: {}, header: () => undefined, cookies: { [ACCESS_COOKIE_NAME]: cookies.accessToken } } as unknown as Request;
      expect(tryAttachAuth(req)).toBe(true);
      expect(req).toMatchObject({ auth: { userId: target.id, actorUserId: admin.id }, impersonatorId: admin.id });

      state.events.length = 0;
      const next = await refreshSession(cookies.refreshToken, audit);
      const refreshed = verifyRefreshToken(next.cookies.refreshToken)!;
      expect(refreshed.actorUserId).toBe(admin.id);
      expect(refreshed.exp!).toBeLessThanOrEqual(started.exp!);
      expect(state.events[0]).toMatchObject({ event: 'REFRESH_SUCCESS', actorUserId: admin.id });
    });

    it('ends when the actor is locked, and cannot be nested', async () => {
      const admin = await addUser({ roles: ['ADMIN'] });
      const target = await addUser({ roles: ['STAFF'] });
      const { cookies } = await loginAs({ targetUserId: target.id, actorUserId: admin.id, actorRoles: ['ADMIN'], audit });
      await lockUser(null, admin.id);
      await expect(refreshSession(cookies.refreshToken, audit)).rejects.toMatchObject({ statusCode: 401 });
      await expect(loginAs({
        targetUserId: target.id,
        actorUserId: target.id,
        actorRoles: ['ADMIN'],
        audit: { ...audit, actorUserId: admin.id },
      })).rejects.toMatchObject({ statusCode: 403 });
    });
  });

  describe('passwords (L9)', () => {
    it('must be 12 characters for an administrator and 8 for others', async () => {
      const admin = await addUser({ roles: ['ADMIN'] });
      const user = await addUser();
      const change = (userId: number, newPassword: string) =>
        changePassword({ userId, currentPassword: PASSWORD, newPassword, audit });
      await expect(change(admin.id, 'k7#mQz2p!v')).rejects.toMatchObject({ statusCode: 400, body: { minLength: 12 } });
      await expect(change(user.id, 'password123')).rejects.toMatchObject({ body: { code: 'PASSWORD_TOO_COMMON' } });
      await expect(change(user.id, 'k7#mQz2p!v')).resolves.toMatchObject({ clearCookies: true });
    });

    it('cannot be guessed from an open session without end', async () => {
      const user = await addUser();
      const guess = () => changePassword({ userId: user.id, currentPassword: 'wrong', newPassword: 'k7#mQz2p!v', audit });
      for (let i = 0; i < 5; i += 1) await expect(guess()).rejects.toMatchObject({ statusCode: 400 });
      await expect(guess()).rejects.toMatchObject({ statusCode: 429 });
    });

    it('a refused new password does not use up the reset link', async () => {
      const user = await addUser();
      await requestPasswordReset({ email: user.email, audit });
      await waitForBackgroundWork();
      const token = tokenFromMail('Reset');
      await expect(resetPasswordWithToken({ token, newPassword: 'short', audit })).rejects.toMatchObject({ statusCode: 400 });
      await expect(resetPasswordWithToken({ token, newPassword: 'k7#mQz2p!v', audit })).resolves.toBeTruthy();
      await expect(resetPasswordWithToken({ token, newPassword: 'k7#mQz2p!v2', audit })).rejects.toMatchObject({ statusCode: 400 });
    });

    it('a reset link for an old address is worth nothing', async () => {
      const user = await addUser();
      await requestPasswordReset({ email: user.email, audit });
      await waitForBackgroundWork();
      await updateUserEmail(`moved-${user.email}`, null, user.id);
      await expect(resetPasswordWithToken({ token: tokenFromMail('Reset'), newPassword: 'k7#mQz2p!v', audit }))
        .rejects.toMatchObject({ statusCode: 400 });
    });
  });

  describe('neutral answers (L8)', () => {
    it('registration answers the same for a taken email and tells its owner', async () => {
      const user = await addUser();
      const fresh = await registerUser({ email: 'fresh-person@example.com', password: PASSWORD, audit });
      const taken = await registerUser({ email: user.email, password: PASSWORD, audit });
      await waitForBackgroundWork();
      expect(taken).toEqual(fresh);
      expect(state.mails.find((mail) => mail.to === user.email)?.subject).toBe('You already have an account');
    });

    it('a derived user name that is taken does not break registration', async () => {
      const user = await addUser();
      await expect(registerUser({ email: `${user.username}@other.example`, password: PASSWORD, audit })).resolves.toBeTruthy();
    });

    it('resending answers the same for unknown, verified and unverified addresses', async () => {
      const verified = await addUser({ verified: true });
      const unverified = await addUser();
      const answers = await Promise.all(['nobody@example.com', verified.email, unverified.email]
        .map((email) => resendVerificationEmail({ email, audit })));
      await waitForBackgroundWork();
      expect(new Set(answers.map((answer) => JSON.stringify(answer))).size).toBe(1);
      expect(state.mails.map((mail) => mail.to)).toEqual([unverified.email]);
    });
  });

  describe('email change (L7)', () => {
    it('waits for the new inbox and tells the old one', async () => {
      const user = await addUser({ verified: true });
      await requestEmailChange({ userId: user.id, newEmail: 'new-inbox@example.com', audit });
      expect((await findAuthUserRecordById(user.id))?.email).toBe(user.email);
      expect(state.mails.map((mail) => mail.to)).toEqual(['new-inbox@example.com', user.email]);

      await verifyEmailToken({ token: tokenFromMail('Confirm'), audit });
      await waitForBackgroundWork();
      const after = await findAuthUserRecordById(user.id);
      expect(after?.email).toBe('new-inbox@example.com');
      expect(after?.email_verified_at).toBeTruthy();
      expect(state.mails.at(-1)?.to).toBe(user.email);
    });

    it('answers the same for a taken address and never moves it', async () => {
      const user = await addUser();
      const other = await addUser();
      await expect(requestEmailChange({ userId: user.id, newEmail: other.email, audit })).resolves.toBeUndefined();
      expect(state.mails.map((mail) => mail.to)).toEqual([user.email]);
    });

    it('an address set by somebody else is not verified', async () => {
      const user = await addUser({ verified: true });
      await updateUserEmail('set-by-admin@example.com', null, user.id);
      expect((await findAuthUserRecordById(user.id))?.email_verified_at).toBeNull();
    });
  });
});
