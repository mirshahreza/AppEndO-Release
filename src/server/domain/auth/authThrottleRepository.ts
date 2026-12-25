import { Op, UniqueConstraintError, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { fromDbDate } from '../../db/controlPlaneDbValues';
import { incrementColumn } from '../../db/controlPlaneTableModel';
import { getAuthThrottleModel } from './authSecuritySequelizeModels';
import type { AuthThrottleBucket } from './authThrottleKeys';

export type AuthThrottleState = {
  failCount: number;
  windowStartedAt: Date;
  blockedUntil: Date | null;
  expiresAt: Date;
};

export type AuthThrottleHit = {
  now: Date;
  /** When the count is forgotten if nothing else happens. */
  expiresAt: Date;
};

const model = (sequelize: Sequelize = getControlPlaneSequelize()) => getAuthThrottleModel(sequelize);

const whereOf = (bucket: AuthThrottleBucket) => ({ bucketKind: bucket.kind, bucketKey: bucket.key });

const bucketId = (bucket: AuthThrottleBucket): string => `${bucket.kind}:${bucket.key}`;

/** Live counters of the given buckets, keyed by `kind:key`. An expired row reads as absent. */
export const readAuthThrottles = async (
  buckets: readonly AuthThrottleBucket[],
  now: Date,
): Promise<Map<string, AuthThrottleState>> => {
  const rows = await model().findAll({
    attributes: ['bucketKind', 'bucketKey', 'failCount', 'windowStartedAt', 'blockedUntil', 'expiresAt'],
    where: { [Op.or]: buckets.map(whereOf), expiresAt: { [Op.gt]: now } },
    raw: true,
  });
  return new Map(rows.map((row) => [`${row.bucketKind}:${row.bucketKey}`, {
    failCount: Number(row.failCount),
    windowStartedAt: fromDbDate(row.windowStartedAt) as Date,
    blockedUntil: fromDbDate(row.blockedUntil),
    expiresAt: fromDbDate(row.expiresAt) as Date,
  }]));
};

/**
 * Adds one to the counter and returns the row as it now stands. The addition is one UPDATE, so
 * parallel attempts on any number of nodes are all counted.
 */
export const hitAuthThrottle = async (
  bucket: AuthThrottleBucket,
  hit: AuthThrottleHit,
): Promise<AuthThrottleState> => {
  const { now, expiresAt } = hit;
  const table = model();
  const where = whereOf(bucket);

  const addToLiveRow = async (): Promise<boolean> => {
    const [count] = await table.update(
      { failCount: incrementColumn('fail_count') as unknown as number, lastFailedAt: now },
      { where: { ...where, expiresAt: { [Op.gt]: now } } },
    );
    return count > 0;
  };
  const restartExpiredRow = async (): Promise<boolean> => {
    const [count] = await table.update(
      { failCount: 1, windowStartedAt: now, lastFailedAt: now, blockedUntil: null, expiresAt },
      { where: { ...where, expiresAt: { [Op.lte]: now } } },
    );
    return count > 0;
  };

  if (!(await addToLiveRow()) && !(await restartExpiredRow())) {
    try {
      await table.create({ ...where, failCount: 1, windowStartedAt: now, lastFailedAt: now, blockedUntil: null, expiresAt });
    } catch (error) {
      // Another request created or restarted the row in between.
      if (!(error instanceof UniqueConstraintError)) throw error;
      await addToLiveRow();
    }
  }
  const state = (await readAuthThrottles([bucket], now)).get(bucketId(bucket));
  return state ?? { failCount: 1, windowStartedAt: now, blockedUntil: null, expiresAt };
};

/** Moves the block and the expiry later; never earlier, so parallel failures cannot shorten a block. */
export const blockAuthThrottle = async (
  bucket: AuthThrottleBucket,
  blockedUntil: Date,
  expiresAt: Date,
): Promise<void> => {
  await model().update(
    { blockedUntil, expiresAt },
    {
      where: {
        ...whereOf(bucket),
        [Op.or]: [{ blockedUntil: null }, { blockedUntil: { [Op.lt]: blockedUntil } }],
      },
    },
  );
};

export const clearAuthThrottles = async (buckets: readonly AuthThrottleBucket[]): Promise<void> => {
  await model().destroy({ where: { [Op.or]: buckets.map(whereOf) } });
};

export const deleteExpiredAuthThrottles = async (now: Date): Promise<void> => {
  await model().destroy({ where: { expiresAt: { [Op.lte]: now } } });
};
