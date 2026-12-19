/**
 * One-parameter ID lists for SQL Server.
 * `IN (@P1..@Pn)` compiles a new plan for every list length and bloats the cache.
 */

type SqlIdListBinding = {
  /** SQL boolean expression. `columnSql` is a raw column or expression. */
  predicateSql: string;
  replacements: Record<string, string>;
};

const jsonParam = (paramName: string): string => paramName.replace(/[^\w]/g, '') || 'idsJson';

export const sqlIdListJson = (ids: readonly (string | number)[]): string => (
  JSON.stringify([...new Set(ids.map((id) => String(id).trim()).filter(Boolean))])
);

/**
 * `column IN (SELECT … FROM OPENJSON(@json))` on SQL Server.
 * Other dialects keep a single JSON parameter via `json_each` / `json_array_elements_text`.
 */
export const sqlIdInList = (
  dialect: string,
  columnSql: string,
  ids: readonly (string | number)[],
  options?: { paramName?: string; numeric?: boolean },
): SqlIdListBinding => {
  const paramName = jsonParam(options?.paramName ?? 'idsJson');
  const numeric = options?.numeric === true;
  const normalized = dialect.trim().toLowerCase();
  let predicateSql: string;
  if (normalized === 'mssql') {
    const projected = numeric
      ? 'TRY_CAST(j.[value] AS BIGINT)'
      : 'CONVERT(NVARCHAR(128), j.[value])';
    predicateSql = `${columnSql} IN (SELECT ${projected} FROM OPENJSON(:${paramName}) j)`;
  } else if (normalized === 'postgres') {
    const projected = numeric ? 'CAST(j.value AS BIGINT)' : 'j.value';
    predicateSql = `${columnSql} IN (SELECT ${projected} FROM json_array_elements_text(CAST(:${paramName} AS json)) j)`;
  } else {
    const projected = numeric ? 'CAST(j.value AS INTEGER)' : 'j.value';
    predicateSql = `${columnSql} IN (SELECT ${projected} FROM json_each(:${paramName}) j)`;
  }
  return {
    predicateSql,
    replacements: { [paramName]: sqlIdListJson(ids) },
  };
};
