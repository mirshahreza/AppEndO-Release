import { QueryTypes, type Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ current: null as unknown }));

vi.mock('../controlPlaneSequelize', async (importOriginal) => ({
  ...await importOriginal<typeof import('../controlPlaneSequelize')>(),
  getControlPlaneSequelize: () => db.current,
}));

import { getAuthThrottleModel } from '../../domain/auth/authSecuritySequelizeModels';
import { claimRecoveryCode, confirmPendingTotp, findUserTotp, savePendingTotp } from '../../domain/auth/userTotpRepository';
import { getOtpChallengeModel, getUserModel } from '../../domain/users/userSequelizeModels';
import { raiseTokenVersion, readTokenVersion } from '../../domain/users/userTokenVersion';
import { createOtpChallenge, verifyOtpChallenge } from '../../services/auth/otp.service';
import { createSqliteControlPlane } from '../../test/sqliteControlPlane';
import { ensureAuthSecuritySchema } from '../controlPlaneAuthSchemaPatches';

const plane = createSqliteControlPlane();
let sequelize: Sequelize;

const createUser = async (username: string): Promise<number> => {
  const user = await getUserModel().create({ username, email: `${username}@example.com`, passwordHash: 'x' });
  return Number(user.get('id'));
};
const createChallenge = (userId: number) => createOtpChallenge({
  userId, purpose: 'LOGIN', channel: 'EMAIL', target: 'user@example.com', expirySeconds: 300,
});

describe('upgrade of a database without the sign-in protection schema (#327)', () => {
  beforeAll(async () => {
    sequelize = plane.connect();
    db.current = sequelize;
    await plane.createTables(sequelize);
  }, 120_000);

  afterAll(() => plane.remove());

  it('adds the columns with 0 in the old rows, so users and one-time codes work again', async () => {
    const oldUser = await createUser('old');
    const otherUser = await createUser('other');
    const oldChallenge = await createChallenge(oldUser);
    await sequelize.query('ALTER TABLE base_users DROP COLUMN token_version');
    await sequelize.query('ALTER TABLE base_otp_challenges DROP COLUMN attempt_count');
    await expect(createUser('refused')).rejects.toThrow('token_version');
    await expect(createChallenge(otherUser)).rejects.toThrow('attempt_count');

    await ensureAuthSecuritySchema('sqlite');
    await raiseTokenVersion(oldUser);
    await ensureAuthSecuritySchema('sqlite');

    expect(await readTokenVersion(oldUser)).toBe(1);
    expect(await getOtpChallengeModel().findAll({ attributes: ['attemptCount'], raw: true })).toEqual([{ attemptCount: 0 }]);
    const verify = (challengeId: number, secret: string) => verifyOtpChallenge({ challengeId, purpose: 'LOGIN', secret, maxAttempts: 5 });
    expect(await verify(oldChallenge.challengeId, oldChallenge.secret)).toBeTruthy();

    const newUser = await createUser('new');
    expect(await readTokenVersion(newUser)).toBe(0);
    const challenge = await createChallenge(newUser);
    expect(await verify(challenge.challengeId, challenge.secret)).toBeTruthy();

    for (const [table, column] of [['base_users', 'token_version'], ['base_otp_challenges', 'attempt_count']]) {
      const columns = await sequelize.query<{ name: string; notnull: number }>(`PRAGMA table_info(${table})`, { type: QueryTypes.SELECT });
      expect(columns.find((entry) => entry.name === column)?.notnull).toBe(1);
    }
  });

  it('creates the tables of the counters and the second factor, and keeps their rows on the next run', async () => {
    const userId = await createUser('second-factor');
    const tables = ['base_auth_throttles', 'base_user_recovery_codes', 'base_user_totp'];
    for (const table of tables) await sequelize.query(`DROP TABLE ${table}`);
    await sequelize.query('DROP TABLE base_contact_messages');
    await expect(savePendingTotp(userId, 'ref')).rejects.toThrow('base_user_totp');

    await ensureAuthSecuritySchema('sqlite');
    await savePendingTotp(userId, 'ref');
    expect(await confirmPendingTotp(userId, 'ref', 1, ['hash'])).toBe(true);
    const now = new Date();
    const bucket = { bucketKind: 'user', bucketKey: 'key', failCount: 1, windowStartedAt: now, lastFailedAt: now, expiresAt: now };
    await getAuthThrottleModel().create(bucket);
    await ensureAuthSecuritySchema('sqlite');

    expect((await findUserTotp(userId))?.confirmedAt).toBeInstanceOf(Date);
    expect(await claimRecoveryCode(userId, 'hash')).toBe(true);
    await expect(getAuthThrottleModel().create(bucket)).rejects.toThrow();
    await expect(savePendingTotp(userId, 'other')).rejects.toThrow();
    // Only the tables of #327: another missing table is not this patch's to create.
    expect(await sequelize.getQueryInterface().tableExists('base_contact_messages')).toBe(false);

    await sequelize.query('DELETE FROM base_users WHERE id = :userId', { replacements: { userId } });
    expect(await findUserTotp(userId)).toBeUndefined();
  });
});
