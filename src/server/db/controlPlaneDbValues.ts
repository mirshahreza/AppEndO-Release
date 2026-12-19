/**
 * Value conversion at the Sequelize boundary for control-plane tables.
 *
 * BIGINT columns: the SQL Server and PostgreSQL drivers return strings and reject native `bigint`
 * parameters, so ids go in as strings and come back through these helpers.
 */

type DbBigintInput = bigint | number | string;

export const toDbBigint = (value: DbBigintInput): string => String(value);

export const toDbBigintOrNull = (value: DbBigintInput | null | undefined): string | null =>
  value === null || value === undefined ? null : String(value);

export const fromDbBigint = (value: unknown): bigint => BigInt(value as DbBigintInput);

export const fromDbBigintOrNull = (value: unknown): bigint | null =>
  value === null || value === undefined ? null : BigInt(value as DbBigintInput);

/** BIGINT id read as a JS number (ids stay well below 2^53). */
export const fromDbId = (value: unknown): number => Number(value);

export const fromDbIdOrNull = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value);

/** Dates come back as `Date` on SQL Server, PostgreSQL and MySQL, and as text on SQLite. */
export const fromDbDate = (value: unknown): Date | null => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};
