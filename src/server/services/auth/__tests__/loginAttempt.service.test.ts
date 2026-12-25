import type { Sequelize } from 'sequelize';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ current: null as unknown }));

vi.mock('../../../db/controlPlaneSequelize', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../db/controlPlaneSequelize')>(),
  getControlPlaneSequelize: () => db.current,
}));

vi.mock('../../settings/appSettings.service', () => ({
  readAuthLockoutSettings: vi.fn(),
}));

import { getAuthThrottleModel } from '../../../domain/auth/authSecuritySequelizeModels';
import { persistRefreshToken } from '../../../domain/auth/authRefreshTokenRepository';
import { getUserModel } from '../../../domain/users/userSequelizeModels';
import { createSqliteControlPlane } from '../../../test/sqliteControlPlane';
import { readAuthLockoutSettings } from '../../settings/appSettings.service';
import {
  clearLoginFailures,
  registerLoginFailure,
  reserveOtpSend,
  resetLoginAttemptsForTests,
  runLoginAttempt,
  type LoginAttempt,
} from '../loginAttempt.service';

const plane = createSqliteControlPlane();
let first: Sequelize;
let second: Sequelize;

const START = new Date('2026-01-01T00:00:00.000Z');
const minutes = (count: number) => vi.setSystemTime(new Date(Date.now() + count * 60_000));

const user = (userId: number, ip = '203.0.113.1'): LoginAttempt => ({ subject: { userId }, ip });

/** One wrong password: refused, or checked and counted. */
const guess = async (attempt: LoginAttempt): Promise<'refused' | 'checked'> => {
  const outcome = await runLoginAttempt(attempt, () => registerLoginFailure(attempt));
  return 'throttle' in outcome ? 'refused' : 'checked';
};

const waitOf = async (attempt: LoginAttempt): Promise<number> => {
  const outcome = await runLoginAttempt(attempt, async () => undefined);
  return 'throttle' in outcome ? outcome.throttle.retryAfterSeconds : 0;
};

describe('loginAttempt.service', () => {
  beforeAll(async () => {
    first = plane.connect();
    await plane.createTables(first);
    second = plane.connect();
  }, 120_000);

  afterAll(() => plane.remove());

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: START });
    db.current = first;
    resetLoginAttemptsForTests();
    await getAuthThrottleModel(first).destroy({ where: {} });
    vi.mocked(readAuthLockoutSettings).mockReturnValue({
      enabled: true,
      maxFailures: 5,
      windowMs: 15 * 60_000,
      lockMs: 15 * 60_000,
    });
    return () => vi.useRealTimers();
  });

  it('slows down guessing one account from 100 addresses', async () => {
    const outcomes: string[] = [];
    for (let i = 0; i < 100; i += 1) outcomes.push(await guess(user(1, `198.51.100.${i}`)));
    expect(outcomes.filter((outcome) => outcome === 'checked')).toHaveLength(5);
  });

  it('doubles the wait up to 15 minutes, and every wait ends by itself', async () => {
    const waits: number[] = [];
    for (let i = 0; i < 4; i += 1) await guess(user(2));
    for (let i = 0; i < 7; i += 1) {
      expect(await guess(user(2))).toBe('checked');
      waits.push(await waitOf(user(2)));
      minutes(waits.at(-1)! / 60);
      expect(await waitOf(user(2))).toBe(0);
    }
    expect(waits).toEqual([30, 60, 120, 240, 480, 900, 900]);
  });

  it('counts parallel failures one by one', async () => {
    vi.mocked(readAuthLockoutSettings).mockReturnValue({ enabled: true, maxFailures: 20, windowMs: 900_000, lockMs: 900_000 });
    await Promise.all(Array.from({ length: 12 }, () => registerLoginFailure(user(3))));
    const row = await getAuthThrottleModel(first).findOne({ where: { bucketKind: 'account' }, raw: true });
    expect(Number(row?.failCount)).toBe(12);
  });

  it('gives a burst of parallel guesses no more tries than a slow one', async () => {
    const outcomes = await Promise.all(Array.from({ length: 40 }, () => guess(user(4))));
    expect(outcomes.filter((outcome) => outcome === 'checked').length).toBeLessThanOrEqual(5);
  });

  it('is shared by two servers on one database', async () => {
    for (let i = 0; i < 5; i += 1) await guess(user(5));
    // Another process: other memory, other connection.
    db.current = second;
    resetLoginAttemptsForTests();
    expect(await guess(user(5))).toBe('refused');
  });

  it('refuses a network after 100 failures over many accounts, for a limited time', async () => {
    for (let i = 0; i < 100; i += 1) await registerLoginFailure({ subject: { identifier: `nobody${i}` }, ip: '192.0.2.7' });
    expect(await guess(user(6, '192.0.2.7'))).toBe('refused');
    expect(await guess(user(6, '192.0.2.8'))).toBe('checked');
    minutes(15);
    expect(await guess(user(6, '192.0.2.7'))).toBe('checked');
  });

  it('lets the owner in from their usual network while a stranger attacks, with a small count of its own', async () => {
    const owner = await getUserModel(first).create({ username: 'owner', email: 'owner@example.com', passwordHash: 'x' });
    const userId = Number(owner.get('id'));
    await persistRefreshToken({
      userId,
      jti: 'owner-session',
      tokenHash: 'hash',
      expiresAt: Date.now() + 60_000,
      userAgent: null,
      ipAddress: '203.0.113.50',
    });
    for (let i = 0; i < 6; i += 1) await guess(user(userId, '198.51.100.9'));
    expect(await guess(user(userId, '198.51.100.10'))).toBe('refused');
    const own = [];
    for (let i = 0; i < 7; i += 1) own.push(await guess(user(userId, '203.0.113.50')));
    expect(own).toEqual(['checked', 'checked', 'checked', 'checked', 'checked', 'refused', 'refused']);
  });

  it('forgets the account after a good sign-in, but not the network', async () => {
    for (let i = 0; i < 5; i += 1) await guess(user(7));
    await clearLoginFailures(user(7));
    expect(await waitOf(user(7))).toBe(0);
    const network = await getAuthThrottleModel(first).findOne({ where: { bucketKind: 'ip' }, raw: true });
    expect(Number(network?.failCount)).toBe(5);
  });

  it('keeps a floor when the setting is off', async () => {
    vi.mocked(readAuthLockoutSettings).mockReturnValue({ enabled: false, maxFailures: 3, windowMs: 1, lockMs: 1 });
    const outcomes: string[] = [];
    for (let i = 0; i < 30; i += 1) outcomes.push(await guess(user(8)));
    expect(outcomes.filter((outcome) => outcome === 'checked')).toHaveLength(20);
    expect(await waitOf(user(8))).toBeLessThanOrEqual(60);
  });

  it('counts in memory while the table is missing, and sign-in still works', async () => {
    const empty = createSqliteControlPlane();
    db.current = empty.connect();
    try {
      expect(await waitOf(user(9))).toBe(0);
      const outcomes: string[] = [];
      for (let i = 0; i < 8; i += 1) outcomes.push(await guess(user(9)));
      expect(outcomes.filter((outcome) => outcome === 'checked')).toHaveLength(5);
    } finally {
      await empty.remove();
    }
  });

  it('stores no address and no user name', async () => {
    await registerLoginFailure({ subject: { identifier: 'someone@example.com' }, ip: '192.0.2.99' });
    const rows = JSON.stringify(await getAuthThrottleModel(first).findAll({ raw: true }));
    expect(rows).not.toContain('someone');
    expect(rows).not.toContain('192.0.2.99');
  });

  it('sends a user at most five codes in 15 minutes', async () => {
    const sent = [];
    for (let i = 0; i < 6; i += 1) sent.push((await reserveOtpSend(10)).blocked);
    expect(sent).toEqual([false, false, false, false, false, true]);
    minutes(15);
    expect((await reserveOtpSend(10)).blocked).toBe(false);
  });
});
