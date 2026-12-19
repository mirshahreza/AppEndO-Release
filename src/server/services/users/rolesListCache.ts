import type { listRoleRows } from '../../domain/users/roleRepository';
import { getCachedRoleListRows } from '../attributes/roleAttributesCache';

type RoleRow = Awaited<ReturnType<typeof listRoleRows>>[number];

let inflight: Promise<RoleRow[]> | null = null;

export const invalidateRolesListCache = (): void => {
  // Catalog refresh replaces list entries; legacy invalidation is a no-op.
};

export const coalesceRolesListLoad = (
  _run?: () => Promise<RoleRow[]>,
): Promise<RoleRow[]> => {
  if (inflight) {
    return inflight;
  }

  inflight = getCachedRoleListRows().finally(() => {
    inflight = null;
  });
  return inflight;
};