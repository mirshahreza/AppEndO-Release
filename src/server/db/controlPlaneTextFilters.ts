import { Op, type Sequelize, type WhereOperators } from 'sequelize';
import { getControlPlaneSequelize } from './controlPlaneSequelize';

const escapeLikeNeedle = (needle: string, dialect: string): string => {
  if (dialect === 'mssql') {
    return needle.replace(/[[%_]/g, (char) => `[${char}]`);
  }
  if (dialect === 'postgres' || dialect === 'mysql') {
    return needle.replace(/[\\%_]/g, (char) => `\\${char}`);
  }
  return needle;
};

/**
 * Case-insensitive "contains" filter for a control-plane text column.
 * SQL Server, MySQL and SQLite compare case-insensitively under their default collations;
 * PostgreSQL needs ILIKE.
 */
export const containsInsensitive = (
  needle: string,
  sequelize: Sequelize = getControlPlaneSequelize(),
): WhereOperators => {
  const dialect = sequelize.getDialect();
  const pattern = `%${escapeLikeNeedle(needle.trim().toLowerCase(), dialect)}%`;
  return dialect === 'postgres' ? { [Op.iLike]: pattern } : { [Op.like]: pattern };
};

/** Same match as `containsInsensitive`, as a SQL fragment with a `:name` replacement for raw subqueries. */
export const containsInsensitiveSql = (
  quotedColumn: string,
  replacementName: string,
  sequelize: Sequelize = getControlPlaneSequelize(),
): { sql: string; pattern: (needle: string) => string } => {
  const dialect = sequelize.getDialect();
  const operator = dialect === 'postgres' ? 'ILIKE' : 'LIKE';
  return {
    sql: `${quotedColumn} ${operator} :${replacementName}`,
    pattern: (needle: string) => `%${escapeLikeNeedle(needle.trim().toLowerCase(), dialect)}%`,
  };
};

/** LIKE `prefix%` with the prefix's wildcards escaped (a `startsWith` match). */
export const startsWithLiteral = (
  prefix: string,
  sequelize: Sequelize = getControlPlaneSequelize(),
): WhereOperators => ({ [Op.like]: `${escapeLikeNeedle(prefix, sequelize.getDialect())}%` });

/** LIKE `%needle%` with the needle's wildcards escaped, case as the collation decides (a `contains` match). */
export const containsLiteral = (
  needle: string,
  sequelize: Sequelize = getControlPlaneSequelize(),
): WhereOperators => ({ [Op.like]: `%${escapeLikeNeedle(needle, sequelize.getDialect())}%` });

/** Same match as `containsInsensitive`, as an inline SQL condition (value escaped) for literal subqueries. */
export const containsInsensitiveSqlCondition = (
  column: string,
  needle: string,
  sequelize: Sequelize = getControlPlaneSequelize(),
): string => {
  const dialect = sequelize.getDialect();
  const pattern = `%${escapeLikeNeedle(needle.trim().toLowerCase(), dialect)}%`;
  return `${column} ${dialect === 'postgres' ? 'ILIKE' : 'LIKE'} ${sequelize.escape(pattern)}`;
};
