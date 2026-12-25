import type { Sequelize } from 'sequelize';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ current: null as unknown }));

vi.mock('../../../db/controlPlaneSequelize', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../db/controlPlaneSequelize')>(),
  getControlPlaneSequelize: () => db.current,
}));

import { getOtpChallengeModel, getUserModel } from '../../../domain/users/userSequelizeModels';
import { createSqliteControlPlane } from '../../../test/sqliteControlPlane';
import {
  consumeLinkChallenge,
  createOtpChallenge,
  findLinkChallenge,
  findOtpChallengeUserId,
  verifyOtpChallenge,
} from '../otp.service';

const plane = createSqliteControlPlane();
let sequelize: Sequelize;
let userId = 0;

const loginCode = () => createOtpChallenge({
  userId,
  purpose: 'LOGIN',
  channel: 'EMAIL',
  target: 'otp@example.com',
  expirySeconds: 300,
});
const wrongCodeFor = (secret: string) => (secret === '999999' ? '100000' : '999999');
const tryCode = (challengeId: number, secret: string, maxAttempts = 5) =>
  verifyOtpChallenge({ challengeId, purpose: 'LOGIN', secret, maxAttempts });

describe('otp.service', () => {
  beforeAll(async () => {
    sequelize = plane.connect();
    db.current = sequelize;
    await plane.createTables(sequelize);
    const user = await getUserModel(sequelize).create({ username: 'otp', email: 'otp@example.com', passwordHash: 'x' });
    userId = Number(user.get('id'));
  }, 120_000);

  afterAll(() => plane.remove());

  beforeEach(async () => {
    await getOtpChallengeModel(sequelize).destroy({ where: {} });
  });

  it('makes six-digit codes without Math.random', async () => {
    const random = vi.spyOn(Math, 'random');
    const { secret } = await loginCode();
    expect(secret).toMatch(/^[1-9]\d{5}$/);
    expect(random).not.toHaveBeenCalled();
    random.mockRestore();
  });

  it('refuses even the right code after the allowed wrong ones', async () => {
    const { challengeId, secret } = await loginCode();
    for (let i = 0; i < 3; i += 1) {
      await expect(tryCode(challengeId, wrongCodeFor(secret), 3)).rejects.toMatchObject({ statusCode: 400 });
    }
    await expect(tryCode(challengeId, secret, 3)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('counts parallel guesses before comparing them', async () => {
    const { challengeId, secret } = await loginCode();
    await Promise.allSettled(Array.from({ length: 20 }, () => tryCode(challengeId, wrongCodeFor(secret))));
    const row = await getOtpChallengeModel(sequelize).findByPk(String(challengeId), { raw: true });
    expect(Number(row?.attemptCount)).toBe(5);
  });

  it('accepts a code once, also when it is sent twice at the same time', async () => {
    const { challengeId, secret } = await loginCode();
    const results = await Promise.allSettled([tryCode(challengeId, secret), tryCode(challengeId, secret)]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    await expect(tryCode(challengeId, secret)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('does not accept the secret of another purpose', async () => {
    const reset = await createOtpChallenge({
      userId,
      purpose: 'RESET_PASSWORD',
      channel: 'EMAIL',
      target: 'otp@example.com',
      expirySeconds: 300,
    });
    await expect(tryCode(reset.challengeId, reset.secret)).rejects.toMatchObject({ statusCode: 400 });
    await expect(findLinkChallenge({ purposes: ['VERIFY_EMAIL'], secret: reset.secret })).rejects.toMatchObject({ statusCode: 400 });
    expect(await findOtpChallengeUserId(reset.challengeId, 'LOGIN')).toBeUndefined();

    const login = await loginCode();
    await expect(findLinkChallenge({ purposes: ['LOGIN', 'RESET_PASSWORD'], secret: login.secret })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('keeps a link usable until it is used, then only once', async () => {
    const { secret } = await createOtpChallenge({
      userId,
      purpose: 'RESET_PASSWORD',
      channel: 'EMAIL',
      target: 'otp@example.com',
      expirySeconds: 300,
    });
    await findLinkChallenge({ purposes: ['RESET_PASSWORD'], secret });
    const link = await findLinkChallenge({ purposes: ['RESET_PASSWORD'], secret });
    await consumeLinkChallenge(link);
    await expect(consumeLinkChallenge(link)).rejects.toMatchObject({ statusCode: 400 });
    await expect(findLinkChallenge({ purposes: ['RESET_PASSWORD'], secret })).rejects.toMatchObject({ statusCode: 400 });
  });
});
