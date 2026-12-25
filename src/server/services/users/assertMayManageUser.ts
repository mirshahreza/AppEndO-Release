import { isBaseRole } from '../../../shared/api/contracts/roles/roleNames';
import { HttpError } from '../../errors/HttpError';

export type ManageUserActor = { userId: number | null; roles: string[] };
export type ManageUserTarget = { id: number; roles: string[] };

const normalizeRoles = (roles: readonly string[]): string[] => (
  [...new Set(roles.map((role) => String(role).trim().toUpperCase()).filter(Boolean))]
);

/**
 * #327 A3 — one rule for every action on another account (roles, password, lock, delete, login-as).
 *
 * - ADMIN manages everyone.
 * - Nobody else touches an ADMIN or DEVELOPER account, except their own.
 * - Only ADMIN gives ADMIN or DEVELOPER.
 * - An actor who holds neither base role works by delegation: they take no role away and give only
 *   roles they hold themselves, so a delegated function never widens what they can reach.
 */
export function assertMayManageUser(
  actor: ManageUserActor,
  target: ManageUserTarget,
  nextRoles?: string[],
): void {
  const actorRoles = normalizeRoles(actor.roles);
  if (actorRoles.includes('ADMIN')) return;

  const targetRoles = normalizeRoles(target.roles);
  const isSelf = actor.userId !== null && actor.userId === target.id;
  if (!isSelf && targetRoles.some(isBaseRole)) {
    throw new HttpError(403, 'Only an administrator can manage an ADMIN or DEVELOPER account.');
  }

  if (!nextRoles) return;
  const next = normalizeRoles(nextRoles);
  const added = next.filter((role) => !targetRoles.includes(role));
  if (added.some(isBaseRole)) {
    throw new HttpError(403, 'Only an administrator can give the ADMIN or DEVELOPER role.');
  }

  if (actorRoles.includes('DEVELOPER')) return;
  const removed = targetRoles.filter((role) => !next.includes(role));
  if (removed.length > 0 || added.some((role) => !actorRoles.includes(role))) {
    throw new HttpError(403, 'You can only give roles that you hold yourself.');
  }
}
