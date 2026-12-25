import { fromDbDate, fromDbId, fromDbIdOrNull, toDbBigint, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import { loadUsernameMap } from './userQueryHelpers';
import { getRoleModel, getUserRoleModel, type RoleAttributes } from './userSequelizeModels';
import { changeRoleOfHolders } from './userTokenVersion';

const mapRoleRow = (row: RoleAttributes, usernameById: Map<number, string>) => {
  const createdBy = fromDbIdOrNull(row.createdBy);
  const updatedBy = fromDbIdOrNull(row.updatedBy);
  return {
    id: fromDbId(row.id),
    name: row.name,
    note: row.note,
    created_at: fromDbDate(row.createdAt),
    created_by: createdBy,
    created_by_username: createdBy !== null ? usernameById.get(createdBy) ?? null : null,
    updated_at: fromDbDate(row.updatedAt),
    updated_by: updatedBy,
    updated_by_username: updatedBy !== null ? usernameById.get(updatedBy) ?? null : null,
  };
};

export async function listRoleRows() {
  const rows = await getRoleModel().findAll({ order: [['name', 'ASC']], raw: true });
  const usernameById = await loadUsernameMap(
    rows.flatMap((row) => [fromDbIdOrNull(row.createdBy), fromDbIdOrNull(row.updatedBy)]),
  );
  return rows.map((row) => mapRoleRow(row, usernameById));
}

export async function insertRole(name: string, note: unknown, actorId: number | null) {
  const actor = toDbBigintOrNull(actorId);
  await getRoleModel().create({
    name,
    note: note ? String(note) : null,
    createdBy: actor,
    updatedBy: actor,
  });
}

export async function findRoleIdByName(name: string) {
  const row = await getRoleModel().findOne({ attributes: ['id'], where: { name }, raw: true });
  return row ? { id: fromDbId(row.id) } : undefined;
}

export async function findRoleById(roleId: number) {
  const row = await getRoleModel().findOne({
    attributes: ['id', 'name', 'note'],
    where: { id: toDbBigint(roleId) },
    raw: true,
  });
  if (!row) return undefined;
  return { id: fromDbId(row.id), name: row.name, note: row.note };
}

export async function updateRole(name: string, note: unknown, actorId: number | null, roleId: number) {
  await getRoleModel().update(
    {
      name,
      note: note ? String(note) : null,
      updatedBy: toDbBigintOrNull(actorId),
      updatedAt: new Date(),
    },
    { where: { id: toDbBigint(roleId) } },
  );
}

export async function renameUserRoleAssignments(nextName: string, currentName: string) {
  await changeRoleOfHolders(currentName, () => (
    getUserRoleModel().update({ roleName: nextName }, { where: { roleName: currentName } })
  ));
}

export async function findRoleNameById(roleId: number) {
  const row = await getRoleModel().findOne({
    attributes: ['name'],
    where: { id: toDbBigint(roleId) },
    raw: true,
  });
  return row ? { name: row.name } : undefined;
}

export async function deleteUserRolesByName(roleName: string) {
  await changeRoleOfHolders(roleName, () => getUserRoleModel().destroy({ where: { roleName } }));
}

export async function deleteRole(roleId: number) {
  await getRoleModel().destroy({ where: { id: toDbBigint(roleId) } });
}
