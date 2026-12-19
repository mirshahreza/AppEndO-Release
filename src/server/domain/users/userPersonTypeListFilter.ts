import { literal, Op, type Sequelize, type WhereOptions } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';

/** `base_users` filter: users whose profile has this person type code. */
export function buildUserPersonTypeCodeFilter(
  personTypeCode: string,
  sequelize: Sequelize = getControlPlaneSequelize(),
): WhereOptions | null {
  const code = personTypeCode.trim();
  if (!code) {
    return null;
  }
  return {
    id: {
      [Op.in]: literal(
        `(SELECT user_id FROM base_user_profiles WHERE person_type_code = ${sequelize.escape(code)})`,
      ),
    },
  };
}
