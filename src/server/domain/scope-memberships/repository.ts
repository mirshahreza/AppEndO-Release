import { resolveUserAvatarXsSrc } from '../../../shared/api/contracts/users/avatar';
import type { Order, WhereOptions } from 'sequelize';
import { fromDbDate, fromDbId, fromDbIdOrNull, toDbBigint, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import { loadUserSummaries, userIdExists } from '../users/userSummaryLoader';
import {
  getScopeMembershipEventModel,
  getScopeMembershipModel,
  type ScopeMembershipAttributes,
} from './scopeMembershipSequelizeModels';

type ScopeMembershipRow = {
  id: number;
  userId: number;
  dimensionKey: string;
  nodeId: string;
  username: string;
  firstname: string | null;
  lastname: string | null;
  email: string | null;
  displayName: string;
  avatarUrl: string | null;
};

const toDisplayName = (
  username: string,
  firstname: string | null | undefined,
  lastname: string | null | undefined,
): string => {
  const full = [firstname, lastname].map((part) => String(part || '').trim()).filter(Boolean).join(' ');
  return full || username;
};

const toMembershipRows = async (rows: ScopeMembershipAttributes[]): Promise<ScopeMembershipRow[]> => {
  const users = await loadUserSummaries(rows.map((row) => row.userId));
  return rows.map((row) => {
    const userId = fromDbId(row.userId);
    const user = users.get(userId);
    const username = user?.username ?? '';
    const firstname = user?.firstname ?? null;
    const lastname = user?.lastname ?? null;
    const mime = user?.profileImageMime ?? null;
    return {
      id: fromDbId(row.id),
      userId,
      dimensionKey: row.dimensionKey,
      nodeId: row.nodeId,
      username,
      firstname,
      lastname,
      email: user?.email ?? null,
      displayName: toDisplayName(username, firstname, lastname),
      avatarUrl: resolveUserAvatarXsSrc({
        id: userId,
        has_profile_image_xs: Boolean(mime?.trim()),
        profile_image_size: user?.profileImageSize ?? null,
        profile_updated_at: user?.profileUpdatedAt?.toISOString() ?? null,
      }),
    };
  });
};

const findMemberships = async (
  where: WhereOptions<ScopeMembershipAttributes>,
  order: Order,
): Promise<ScopeMembershipRow[]> => {
  const rows = await getScopeMembershipModel().findAll({ where, order, raw: true });
  return toMembershipRows(rows);
};

const findOneMembership = async (where: WhereOptions<ScopeMembershipAttributes>) => {
  const row = await getScopeMembershipModel().findOne({ where, raw: true });
  if (!row) return null;
  const [mapped] = await toMembershipRows([row]);
  return mapped;
};

export async function listScopeMembershipsByNode(dimensionKey: string, nodeId: string) {
  return findMemberships({ dimensionKey, nodeId }, [['id', 'ASC']]);
}

export async function listScopeMembershipsByDimension(dimensionKey: string) {
  return findMemberships({ dimensionKey }, [['nodeId', 'ASC'], ['id', 'ASC']]);
}

export async function listScopeMembershipsByUser(dimensionKey: string, userId: number) {
  return findMemberships({ dimensionKey, userId: toDbBigint(userId) }, [['nodeId', 'ASC'], ['id', 'ASC']]);
}

export async function findScopeMembershipById(id: number) {
  return findOneMembership({ id: toDbBigint(id) });
}

export async function findScopeMembershipUnique(
  userId: number,
  dimensionKey: string,
  nodeId: string,
) {
  return findOneMembership({ userId: toDbBigint(userId), dimensionKey, nodeId });
}

export async function createScopeMembership(input: {
  userId: number;
  dimensionKey: string;
  nodeId: string;
  actorId: number | null;
}) {
  const created = await getScopeMembershipModel().create({
    userId: toDbBigint(input.userId),
    dimensionKey: input.dimensionKey,
    nodeId: input.nodeId,
    createdBy: toDbBigintOrNull(input.actorId),
    updatedBy: toDbBigintOrNull(input.actorId),
  });
  const row = await findScopeMembershipById(fromDbId(created.get('id')));
  if (!row) {
    throw new Error('Scope membership was not found after insert.');
  }
  return row;
}

export async function deleteScopeMembership(id: number) {
  await getScopeMembershipModel().destroy({ where: { id: toDbBigint(id) } });
}

export async function deleteScopeMembershipsByNodeId(nodeId: string) {
  await getScopeMembershipModel().destroy({ where: { nodeId } });
}

type ScopeMembershipEventRow = {
  id: number;
  dimensionKey: string;
  nodeId: string;
  userId: number;
  eventType: string;
  actorUserId: number | null;
  createdAt: string | null;
  displayName: string;
  actorDisplayName: string | null;
};

export async function createScopeMembershipEvent(input: {
  dimensionKey: string;
  nodeId: string;
  userId: number;
  eventType: string;
  actorUserId: number | null;
}) {
  await getScopeMembershipEventModel().create({
    dimensionKey: input.dimensionKey,
    nodeId: input.nodeId,
    userId: toDbBigint(input.userId),
    eventType: input.eventType,
    actorUserId: toDbBigintOrNull(input.actorUserId),
  });
}

export async function listScopeMembershipEventsByNode(
  dimensionKey: string,
  nodeId: string,
  limit = 50,
) {
  const rows = await getScopeMembershipEventModel().findAll({
    where: { dimensionKey, nodeId },
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
    limit: Math.min(200, Math.max(1, limit)),
    raw: true,
  });
  const users = await loadUserSummaries(rows.flatMap((row) => [row.userId, row.actorUserId]));

  return rows.map((row): ScopeMembershipEventRow => {
    const user = users.get(fromDbId(row.userId));
    const actorUserId = fromDbIdOrNull(row.actorUserId);
    const actor = actorUserId !== null ? users.get(actorUserId) : undefined;
    return {
      id: fromDbId(row.id),
      dimensionKey: row.dimensionKey,
      nodeId: row.nodeId,
      userId: fromDbId(row.userId),
      eventType: row.eventType,
      actorUserId,
      createdAt: fromDbDate(row.createdAt)?.toISOString() ?? null,
      displayName: toDisplayName(user?.username ?? '', user?.firstname, user?.lastname),
      actorDisplayName: actor
        ? toDisplayName(actor.username, actor.firstname, actor.lastname)
        : null,
    };
  });
}

export async function userExists(userId: number) {
  return userIdExists(userId);
}
