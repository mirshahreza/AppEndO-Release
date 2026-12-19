import { Op, Sequelize } from 'sequelize';
import { describe, expect, it } from 'vitest';
import { buildUserRoleNamesFilter } from '../userRoleListFilter';

const sequelize = new Sequelize({ dialect: 'mssql' });
const subquery = (where: unknown) => ((where as { id: Record<symbol, { val: string }> }).id[Op.in]).val;

describe('buildUserRoleNamesFilter', () => {
  it('returns null for empty role names', () => {
    expect(buildUserRoleNamesFilter([], 'or', sequelize)).toBeNull();
  });

  it('builds OR filter with role name list', () => {
    const where = buildUserRoleNamesFilter(['ADMIN', 'DEVELOPER'], 'or', sequelize);
    expect(subquery(where)).toBe(
      "(SELECT user_id FROM base_user_roles WHERE role_name IN (N'ADMIN', N'DEVELOPER'))",
    );
  });

  it('builds AND filter requiring every selected role', () => {
    const where = buildUserRoleNamesFilter(['ADMIN', "O'NEIL"], 'and', sequelize) as Record<symbol, unknown[]>;
    expect(where[Op.and]!.map(subquery)).toEqual([
      "(SELECT user_id FROM base_user_roles WHERE role_name = N'ADMIN')",
      "(SELECT user_id FROM base_user_roles WHERE role_name = N'O''NEIL')",
    ]);
  });
});
