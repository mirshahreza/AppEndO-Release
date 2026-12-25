import { normalizeRoleName } from './roleUtils';
import { HttpError } from '../../errors/HttpError';
import { QueryTypes, type Transaction } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { fromDbId, toDbBigint } from '../../db/controlPlaneDbValues';
import { getRoleModel, getUserRoleModel } from './userSequelizeModels';
import { raiseTokenVersion } from './userTokenVersion';
import {
  getCachedUserRoles,
  invalidateUserRolesCache,
  setCachedUserRoles,
} from './userRolesCache';

export async function findFirstAdminUser(): Promise<
  { id: number; email: string; username: string } | undefined
> {
  const [row] = await getControlPlaneSequelize().query<{ id: unknown; email: string | null; username: string }>(
    `SELECT u.id, u.email, u.username FROM base_users u
     WHERE EXISTS (SELECT 1 FROM base_user_roles ur WHERE ur.user_id = u.id AND ur.role_name = 'ADMIN')
     ORDER BY u.id ASC`,
    { type: QueryTypes.SELECT },
  );
  if (!row) return undefined;
  return {
    id: fromDbId(row.id),
    email: row.email ?? '',
    username: row.username,
  };
}

type RoleMemberSummary = {
  userId: number;
  username: string;
  email: string | null;
  locked: boolean;
  displayName: string;
};

/** Members of a role for workflow routing / notify — never includes secrets. */
export async function listRoleMemberSummaries(
  roleName: string,
  options: { includeLocked?: boolean } = {},
): Promise<{ roleName: string; members: RoleMemberSummary[] } | { roleMissing: true }> {
  const { resolved, invalid } = await resolveCanonicalRoleNames([roleName]);
  if (invalid.length > 0 || resolved.length === 0) {
    return { roleMissing: true };
  }
  const canonical = resolved[0]!;
  const includeLocked = options.includeLocked === true;
  const rows = await getControlPlaneSequelize().query<{
    id: unknown;
    username: string;
    email: string | null;
    locked: number;
    firstname: string | null;
    lastname: string | null;
    nickname: string | null;
    company_name: string | null;
  }>(
    `SELECT u.id, u.username, u.email, u.locked, p.firstname, p.lastname, p.nickname, p.company_name
     FROM base_users u
     LEFT JOIN base_user_profiles p ON p.user_id = u.id
     WHERE EXISTS (SELECT 1 FROM base_user_roles ur WHERE ur.user_id = u.id AND ur.role_name = :roleName)
     ${includeLocked ? '' : 'AND u.locked = 0'}
     ORDER BY u.id ASC`,
    { type: QueryTypes.SELECT, replacements: { roleName: canonical } },
  );
  const members: RoleMemberSummary[] = rows.map((row) => {
    const personName = [row.firstname, row.lastname].filter(Boolean).join(' ').trim();
    const displayName =
      (row.nickname && row.nickname.trim()) ||
      personName ||
      (row.company_name && row.company_name.trim()) ||
      row.username;
    return {
      userId: fromDbId(row.id),
      username: row.username,
      email: row.email ?? null,
      locked: Number(row.locked) !== 0,
      displayName,
    };
  });
  return { roleName: canonical, members };
}

async function listAllUserRoleRows() {
  const rows = await getUserRoleModel().findAll({
    attributes: ['userId', 'roleName'],
    order: [['userId', 'ASC'], ['createdAt', 'ASC'], ['roleName', 'ASC']],
    raw: true,
  });
  return rows.map((row) => ({
    user_id: fromDbId(row.userId),
    role_name: row.roleName,
  }));
}

async function listUserRoleRows(userId: number) {
  const rows = await getUserRoleModel().findAll({
    attributes: ['roleName'],
    where: { userId: toDbBigint(userId) },
    order: [['createdAt', 'ASC'], ['roleName', 'ASC']],
    raw: true,
  });
  return rows.map((row) => ({ role_name: row.roleName }));
}

export async function deleteUserRoles(userId: number, transaction?: Transaction) {
  await getUserRoleModel().destroy({ where: { userId: toDbBigint(userId) }, transaction });
}

/**
 * #327 A3 — refuses to take the last usable administrator away. Call it in the transaction that
 * removes the role or the user: the update of the ADMIN role row makes two such changes wait for
 * each other, so they cannot both count the other one as the admin who stays.
 */
export async function assertAnotherAdminRemains(userId: number, transaction: Transaction): Promise<void> {
  await getRoleModel().update({ name: 'ADMIN' }, { where: { name: 'ADMIN' }, transaction });
  const admins = await getControlPlaneSequelize().query<{ id: unknown }>(
    `SELECT u.id FROM base_users u
     WHERE u.locked = 0
     AND EXISTS (SELECT 1 FROM base_user_roles ur WHERE ur.user_id = u.id AND ur.role_name = 'ADMIN')`,
    { type: QueryTypes.SELECT, transaction },
  );
  if (!admins.some((row) => fromDbId(row.id) !== userId)) {
    throw new HttpError(409, 'This is the last active administrator. Give another user the ADMIN role first.');
  }
}

export async function insertUserRole(userId: number, roleName: string) {
  await getUserRoleModel().create({ userId: toDbBigint(userId), roleName });
  await raiseTokenVersion(userId);
  await invalidateUserRolesCache(userId);
}

async function deleteUserRole(userId: number, roleName: string) {
  await getUserRoleModel().destroy({ where: { userId: toDbBigint(userId), roleName } });
  await invalidateUserRolesCache(userId);
}

export async function listRoleNameRows() {
  const rows = await getRoleModel().findAll({ attributes: ['name'], order: [['name', 'ASC']], raw: true });
  return rows.map((row) => ({ name: row.name }));
}

async function getAllowedRoles() {
  const rows = await listRoleNameRows();
  return new Set(rows.map((row) => normalizeRoleName(row.name)).filter(Boolean));
}

async function resolveCanonicalRoleNames(roles: string[]) {
  const rows = await listRoleNameRows();
  const byNormalized = new Map<string, string>();
  for (const row of rows) {
    const key = normalizeRoleName(row.name);
    if (key) {
      byNormalized.set(key, row.name);
    }
  }

  const resolved: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();

  for (const role of roles) {
    const key = normalizeRoleName(role);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const canonical = byNormalized.get(key);
    if (!canonical) {
      invalid.push(key);
      continue;
    }
    resolved.push(canonical);
  }

  return { resolved, invalid };
}

export async function getUserRolesForRequest(userId: number, fallbackRole?: string) {
  const cached = await getCachedUserRoles(userId);
  if (cached !== null) {
    return cached;
  }

  const rows = await listUserRoleRows(userId);
  const normalized = rows.map((row) => normalizeRoleName(row.role_name)).filter(Boolean);
  const roles = normalized.length > 0
    ? Array.from(new Set(normalized))
    : (() => {
      const fallback = normalizeRoleName(fallbackRole || '');
      return fallback ? [fallback] : [];
    })();

  await setCachedUserRoles(userId, roles);
  return roles;
}

export async function assignUserRoles(userId: number, roles: string[]) {
  const { resolved, invalid } = await resolveCanonicalRoleNames(roles);
  if (invalid.length > 0) {
    throw new HttpError(400, `Invalid roles: ${invalid.join(', ')}`);
  }
  const keepsAdmin = resolved.some((roleName) => normalizeRoleName(roleName) === 'ADMIN');
  const changed = await getControlPlaneSequelize().transaction(async (transaction) => {
    const current = (await getUserRoleModel().findAll({
      attributes: ['roleName'], where: { userId: toDbBigint(userId) }, raw: true, transaction,
    })).map((row) => row.roleName);
    if (!keepsAdmin && current.some((roleName) => normalizeRoleName(roleName) === 'ADMIN')) {
      await assertAnotherAdminRemains(userId, transaction);
    }
    await deleteUserRoles(userId, transaction);
    for (const roleName of resolved) {
      await getUserRoleModel().create({ userId: toDbBigint(userId), roleName }, { transaction });
    }
    return [...current].sort().join('\n') !== [...resolved].sort().join('\n');
  });
  // #327 M3 — a token with the roles from before stops working on admin routes.
  if (changed) await raiseTokenVersion(userId);

  const cachedRoles = Array.from(
    new Set(resolved.map((roleName) => normalizeRoleName(roleName)).filter(Boolean)),
  );
  await invalidateUserRolesCache(userId);
  await setCachedUserRoles(userId, cachedRoles);
}

export async function validateRoles(roles: string[]) {
  const { invalid } = await resolveCanonicalRoleNames(roles);
  const allowedRoles = await getAllowedRoles();
  return { invalid, allowedRoles };
}
