import { Op, Sequelize } from 'sequelize';
import { describe, expect, it } from 'vitest';
import { buildUserPersonTypeCodeFilter } from '../userPersonTypeListFilter';

const sequelize = new Sequelize({ dialect: 'mssql' });

describe('buildUserPersonTypeCodeFilter', () => {
  it('returns null for empty code', () => {
    expect(buildUserPersonTypeCodeFilter('', sequelize)).toBeNull();
    expect(buildUserPersonTypeCodeFilter('   ', sequelize)).toBeNull();
  });

  it('builds single person type filter', () => {
    const where = buildUserPersonTypeCodeFilter('100.2.1', sequelize) as { id: Record<symbol, { val: string }> };
    expect(where.id[Op.in]!.val).toBe(
      "(SELECT user_id FROM base_user_profiles WHERE person_type_code = N'100.2.1')",
    );
  });
});
