import { literal, Op, type Sequelize, type WhereOptions } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import type { FilterMatchLogic } from '../../../shared/lib/filterMatchLogic';

/** `base_users` filter: users holding any (`or`) or every (`and`) of the role names. */
export function buildUserRoleNamesFilter(
  roleNames: readonly string[],
  match: FilterMatchLogic,
  sequelize: Sequelize = getControlPlaneSequelize(),
): WhereOptions | null {
  if (roleNames.length === 0) {
    return null;
  }
  const holders = (condition: string) => ({
    id: { [Op.in]: literal(`(SELECT user_id FROM base_user_roles WHERE ${condition})`) },
  });

  switch (match) {
    case 'and':
      return {
        [Op.and]: roleNames.map((roleName) => holders(`role_name = ${sequelize.escape(roleName)}`)),
      };
    case 'or':
    default:
      return holders(`role_name IN (${roleNames.map((roleName) => sequelize.escape(roleName)).join(', ')})`);
  }
}
