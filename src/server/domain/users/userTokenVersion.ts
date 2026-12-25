import { isControlPlaneSchemaMissing } from '../../db/controlPlaneMissingSchema';
import { toDbBigint } from '../../db/controlPlaneDbValues';
import { incrementColumn } from '../../db/controlPlaneTableModel';
import { getUserModel, getUserRoleModel } from './userSequelizeModels';

/**
 * #327 M3 — `base_users.token_version` goes up on a role change, a lock, a new password and "end all
 * sessions". Access tokens carry the version they were made with, so an older one stops working on admin
 * routes at once on this node, and within the cache time on the others, not after 15 minutes.
 */
export const TOKEN_VERSION_CACHE_MS = 15_000;
const CACHE_LIMIT = 10_000;

const cache = new Map<number, { version: number; expiresAt: number }>();

export const resetTokenVersionCacheForTests = (): void => cache.clear();

/** From the database. Zero while the column does not exist yet (an upgrade in progress); null for no such user. */
export const readTokenVersion = async (userId: number): Promise<number | null> => {
  try {
    const row = await getUserModel().findOne({
      attributes: ['tokenVersion'],
      where: { id: toDbBigint(userId) },
      raw: true,
    });
    return row ? Number(row.tokenVersion) : null;
  } catch (error) {
    if (await isControlPlaneSchemaMissing('base_users', 'token_version')) return 0;
    throw error;
  }
};

export const isCurrentTokenVersion = async (userId: number, version: number): Promise<boolean> => {
  const now = Date.now();
  const cached = cache.get(userId);
  if (cached && cached.expiresAt > now && cached.version === version) return true;
  // A mismatch is always read again: the token may be newer than the cached value.
  const current = await readTokenVersion(userId);
  if (current === null) return false;
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(userId, { version: current, expiresAt: now + TOKEN_VERSION_CACHE_MS });
  return current === version;
};

export const raiseTokenVersion = async (userId: number): Promise<void> => {
  try {
    await getUserModel().update(
      { tokenVersion: incrementColumn('token_version') as unknown as number },
      { where: { id: toDbBigint(userId) } },
    );
  } catch (error) {
    if (!(await isControlPlaneSchemaMissing('base_users', 'token_version'))) throw error;
  } finally {
    cache.delete(userId);
  }
};

/** Runs a change to a role (rename, delete), then raises the version of everyone who held it before. */
export const changeRoleOfHolders = async (roleName: string, change: () => Promise<unknown>): Promise<void> => {
  const rows = await getUserRoleModel().findAll({ attributes: ['userId'], where: { roleName }, raw: true });
  await change();
  for (const row of rows) await raiseTokenVersion(Number(row.userId));
};
