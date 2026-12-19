import { QueryTypes } from 'sequelize';
import { getControlPlaneSequelize } from './controlPlaneSequelize';

/**
 * Raw SQL on the control-plane connection, for DDL patches and boot markers. Only for SQL this
 * repository writes: never build it from request input. Pass values as `replacements`.
 */
export const executeControlPlaneSql = async (sql: string, replacements?: unknown[]): Promise<void> => {
  const sequelize = getControlPlaneSequelize();
  if (sequelize.getDialect() === 'mysql' && /;\s*\S/.test(sql.trim().replace(/;\s*$/, ''))) {
    // MySQL runs one statement per call; session variables (SET @x, PREPARE) need one connection.
    const statements = sql.split(/;\s*\n/).map((statement) => statement.trim()).filter(Boolean);
    await sequelize.transaction(async (transaction) => {
      for (const statement of statements) {
        await sequelize.query(statement, { raw: true, transaction });
      }
    });
    return;
  }
  await sequelize.query(sql, { raw: true, replacements });
};

export const queryControlPlaneSql = async <T extends object>(sql: string, replacements?: unknown[]): Promise<T[]> =>
  getControlPlaneSequelize().query<T>(sql, { type: QueryTypes.SELECT, replacements });
