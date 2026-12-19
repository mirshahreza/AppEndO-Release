import { normalizeRoleName } from './roleUtils';
import { SETTINGS_PATH } from '../../config/settingsFile';
import { readControlPlaneDatabaseSettings, type ControlPlaneDbProvider } from '../../db/controlPlaneDatabase';
import { Op } from 'sequelize';
import { fromDbId, toDbBigint } from '../../db/controlPlaneDbValues';
import { getUserModel, getUserRoleModel } from './userSequelizeModels';

let cachedControlPlaneProvider: ControlPlaneDbProvider | null = null;

export const toUserId = (id: number | bigint): bigint => BigInt(id);

export const fromUserId = (id: bigint | number): number => Number(id);

export const invalidateControlPlaneProviderCache = (): void => {
  cachedControlPlaneProvider = null;
};

export const readControlPlaneProvider = (): ControlPlaneDbProvider => {
  if (cachedControlPlaneProvider) {
    return cachedControlPlaneProvider;
  }
  cachedControlPlaneProvider = readControlPlaneDatabaseSettings(SETTINGS_PATH).provider;
  return cachedControlPlaneProvider;
};

export const parseDateStart = (isoDate: string): Date => new Date(`${isoDate.trim()}T00:00:00.000Z`);

export const parseDateEnd = (isoDate: string): Date => new Date(`${isoDate.trim()}T23:59:59.999Z`);

export const loadUserRoles = async (userId: number | bigint): Promise<string[]> => {
  const { getUserRolesForRequest } = await import('./userRoleRepository');
  return getUserRolesForRequest(fromUserId(toUserId(userId)));
};

/** WFV2-21 — all user ids that currently hold the given normalized role name. */
export const loadUserIdsWithRole = async (roleId: string): Promise<number[]> => {
  const normalizedRole = normalizeRoleName(roleId);
  const rows = await getUserRoleModel().findAll({
    attributes: ['userId'],
    where: { roleName: normalizedRole },
    order: [['userId', 'ASC']],
    raw: true,
  });
  return Array.from(new Set(rows.map((row) => fromDbId(row.userId)))).sort((a, b) => a - b);
};

export const loadUsernameMap = async (userIds: Array<bigint | number | null | undefined>) => {
  const ids = Array.from(
    new Set(
      userIds
        .filter((id): id is bigint | number => id !== null && id !== undefined)
        .map((id) => toDbBigint(id)),
    ),
  );
  if (ids.length === 0) {
    return new Map<number, string>();
  }
  const rows = await getUserModel().findAll({
    attributes: ['id', 'username'],
    where: { id: { [Op.in]: ids } },
    raw: true,
  });
  return new Map(rows.map((row) => [fromDbId(row.id), row.username]));
};
