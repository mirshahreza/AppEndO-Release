/**
 * The admin a CLI script acts as: the builtin `admin` user, else the first user holding the ADMIN role.
 */
import { findAuthUserById, findAuthUserByUsername } from '../../src/server/domain/users/userRepository';
import { loadUserIdsWithRole } from '../../src/server/domain/users/userQueryHelpers';

export type ScriptAdmin = { id: number; email: string; username: string; roles: string[] };

export async function findScriptAdmin(): Promise<ScriptAdmin | undefined> {
  const byName = await findAuthUserByUsername('admin');
  if (byName) return byName;
  const [adminId] = await loadUserIdsWithRole('ADMIN');
  return adminId === undefined ? undefined : findAuthUserById(adminId);
}
