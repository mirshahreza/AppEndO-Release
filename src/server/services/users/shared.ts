import { getUserRolesForRequest } from '../../domain/users/userRoleRepository';
import type { ActorContext } from '../../types/requestContext';
import { assertMayManageUser } from './assertMayManageUser';

export const actorId = (actor: ActorContext) => Number(actor.userId || 0) || null;

/** Loads the roles both accounts hold now (not those in the actor's token) and applies the rule. */
export const assertActorMayManage = async (
  actor: ActorContext,
  targetUserId: number,
  nextRoles?: string[],
): Promise<void> => {
  const id = actorId(actor);
  const [actorRoles, targetRoles] = await Promise.all([
    id === null ? [] : getUserRolesForRequest(id),
    getUserRolesForRequest(targetUserId),
  ]);
  assertMayManageUser({ userId: id, roles: actorRoles }, { id: targetUserId, roles: targetRoles }, nextRoles);
};

/** The same rule for an account that does not exist yet. */
export const assertActorMayGiveRoles = async (actor: ActorContext, roles: string[]): Promise<void> => {
  const id = actorId(actor);
  const actorRoles = id === null ? [] : await getUserRolesForRequest(id);
  assertMayManageUser({ userId: id, roles: actorRoles }, { id: 0, roles: [] }, roles);
};
