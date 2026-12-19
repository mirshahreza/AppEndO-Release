import { Op } from 'sequelize';
import { fromDbDate, fromDbId, fromDbIdOrNull, toDbBigint, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import { getRoleModel, getUserRoleModel } from '../users/userSequelizeModels';
import { loadUserSummaries } from '../users/userSummaryLoader';
import {
  getScopeRoleMembershipEventModel,
  getScopeRoleMembershipModel,
  type ScopeRoleMembershipAttributes,
} from './scopeMembershipSequelizeModels';

type ScopeRoleMembershipRow = {
  id: number;
  roleName: string;
  dimensionKey: string;
  nodeId: string;
};

type ScopeRoleMembershipEventRow = {
  id: number;
  dimensionKey: string;
  nodeId: string;
  roleName: string;
  eventType: string;
  actorUserId: number | null;
  createdAt: string | null;
  actorDisplayName: string | null;
};

const toDisplayName = (
  username: string,
  firstname: string | null | undefined,
  lastname: string | null | undefined,
): string => {
  const full = [firstname, lastname].map((part) => String(part || '').trim()).filter(Boolean).join(' ');
  return full || username;
};

const toRoleMembershipRow = (row: ScopeRoleMembershipAttributes): ScopeRoleMembershipRow => ({
  id: fromDbId(row.id),
  roleName: row.roleName,
  dimensionKey: row.dimensionKey,
  nodeId: row.nodeId,
});

export async function listScopeRoleMembershipsByNode(dimensionKey: string, nodeId: string) {
  const rows = await getScopeRoleMembershipModel().findAll({
    where: { dimensionKey, nodeId },
    order: [['roleName', 'ASC'], ['id', 'ASC']],
    raw: true,
  });
  return rows.map(toRoleMembershipRow);
}

export async function findScopeRoleMembershipById(id: number) {
  const row = await getScopeRoleMembershipModel().findOne({ where: { id: toDbBigint(id) }, raw: true });
  return row ? toRoleMembershipRow(row) : null;
}

export async function findScopeRoleMembershipUnique(
  roleName: string,
  dimensionKey: string,
  nodeId: string,
) {
  const row = await getScopeRoleMembershipModel().findOne({
    where: { roleName, dimensionKey, nodeId },
    raw: true,
  });
  return row ? toRoleMembershipRow(row) : null;
}

export async function createScopeRoleMembership(input: {
  roleName: string;
  dimensionKey: string;
  nodeId: string;
  actorId: number | null;
}) {
  const row = await getScopeRoleMembershipModel().create({
    roleName: input.roleName,
    dimensionKey: input.dimensionKey,
    nodeId: input.nodeId,
    createdBy: toDbBigintOrNull(input.actorId),
    updatedBy: toDbBigintOrNull(input.actorId),
  });
  return {
    id: fromDbId(row.get('id')),
    roleName: input.roleName,
    dimensionKey: input.dimensionKey,
    nodeId: input.nodeId,
  } satisfies ScopeRoleMembershipRow;
}

export async function deleteScopeRoleMembership(id: number) {
  await getScopeRoleMembershipModel().destroy({ where: { id: toDbBigint(id) } });
}

export async function deleteScopeRoleMembershipsByNodeId(nodeId: string) {
  await getScopeRoleMembershipModel().destroy({ where: { nodeId } });
}

export async function roleExists(roleName: string) {
  const row = await getRoleModel().findOne({ attributes: ['name'], where: { name: roleName }, raw: true });
  return Boolean(row);
}

export async function listUserIdsForRole(roleName: string): Promise<number[]> {
  const rows = await getUserRoleModel().findAll({ attributes: ['userId'], where: { roleName }, raw: true });
  return rows.map((row) => fromDbId(row.userId));
}

async function listScopeRoleMembershipsForRoles(roleNames: string[]) {
  if (roleNames.length === 0) return [];
  return getScopeRoleMembershipModel().findAll({
    attributes: ['dimensionKey', 'nodeId', 'roleName'],
    where: { roleName: { [Op.in]: roleNames } },
    raw: true,
  });
}

export async function createScopeRoleMembershipEvent(input: {
  dimensionKey: string;
  nodeId: string;
  roleName: string;
  eventType: string;
  actorUserId: number | null;
}) {
  await getScopeRoleMembershipEventModel().create({
    dimensionKey: input.dimensionKey,
    nodeId: input.nodeId,
    roleName: input.roleName,
    eventType: input.eventType,
    actorUserId: toDbBigintOrNull(input.actorUserId),
  });
}

export async function listScopeRoleMembershipEventsByNode(
  dimensionKey: string,
  nodeId: string,
  limit = 50,
) {
  const rows = await getScopeRoleMembershipEventModel().findAll({
    where: { dimensionKey, nodeId },
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
    limit: Math.min(200, Math.max(1, limit)),
    raw: true,
  });
  const actors = await loadUserSummaries(rows.map((row) => row.actorUserId));

  return rows.map((row): ScopeRoleMembershipEventRow => {
    const actorUserId = fromDbIdOrNull(row.actorUserId);
    const actor = actorUserId !== null ? actors.get(actorUserId) : undefined;
    return {
      id: fromDbId(row.id),
      dimensionKey: row.dimensionKey,
      nodeId: row.nodeId,
      roleName: row.roleName,
      eventType: row.eventType,
      actorUserId,
      createdAt: fromDbDate(row.createdAt)?.toISOString() ?? null,
      actorDisplayName: actor
        ? toDisplayName(actor.username, actor.firstname, actor.lastname)
        : null,
    };
  });
}
