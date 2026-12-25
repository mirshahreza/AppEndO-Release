/**
 * #31 decision 15 — SQL checks for `query_readonly`: one read-only statement, the schemas it
 * names (best effort; the read-only database login is the real boundary), and the row limit
 * written into the SQL itself so the database never returns more than the limit.
 */

import {
  isReadOnlySqlDialect,
  parseReadOnlySql,
  type ParsedReadOnlySql,
  type ReadOnlySqlDialect,
  type ReadOnlySqlToken,
} from '../../../../../shared/lib/readOnlySql';

export { isReadOnlySqlDialect, parseReadOnlySql };
export type { ParsedReadOnlySql, ReadOnlySqlDialect, ReadOnlySqlToken };

type Fail = { ok: false; reason: string };

const fail = (reason: string): Fail => ({ ok: false, reason });

/** Kept for callers that only need a yes/no answer. */
export const validateReadOnlySql = (
  sql: string,
  dialect: ReadOnlySqlDialect = 'SQL Server',
): { ok: true } | { ok: false; reason: string } => {
  const parsed = parseReadOnlySql(sql, dialect);
  return parsed.ok ? { ok: true } : parsed;
};

const isWord = (token: ReadOnlySqlToken | undefined, ...values: string[]): boolean => (
  Boolean(token && token.kind === 'word' && values.includes(token.value))
);

const isPunct = (token: ReadOnlySqlToken | undefined, value: string): boolean => (
  Boolean(token && token.kind === 'punct' && token.value === value)
);

/** Index just past the parenthesis group opened at `openIndex`. */
const skipGroup = (tokens: ReadOnlySqlToken[], openIndex: number): number => {
  const depth = tokens[openIndex].depth;
  for (let index = openIndex + 1; index < tokens.length; index += 1) {
    if (isPunct(tokens[index], ')') && tokens[index].depth === depth) return index + 1;
  }
  return tokens.length;
};

const ALIAS_STOP_WORDS = new Set([
  'WHERE', 'JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'CROSS', 'OUTER', 'ON', 'GROUP', 'ORDER', 'HAVING',
  'UNION', 'EXCEPT', 'INTERSECT', 'MINUS', 'LIMIT', 'OFFSET', 'FETCH', 'WINDOW', 'FOR', 'OPTION', 'WITH',
  'APPLY', 'NATURAL', 'USING', 'PIVOT', 'UNPIVOT', 'TABLESAMPLE', 'LATERAL', 'STRAIGHT_JOIN', 'CONNECT',
  'START', 'QUALIFY', 'RETURNING', 'SELECT', 'FROM',
]);

const isNamePart = (token: ReadOnlySqlToken | undefined): boolean => (
  Boolean(token && (token.kind === 'ident' || token.kind === 'word'))
);

export type ReferencedObject = {
  /** Name parts as written, outermost first (server, database, schema, object). */
  parts: string[];
};

/** True when this FROM starts a FROM clause (not `EXTRACT(YEAR FROM x)` or `IS DISTINCT FROM`). */
const isClauseFrom = (tokens: ReadOnlySqlToken[], fromIndex: number): boolean => {
  const depth = tokens[fromIndex].depth;
  if (isWord(tokens[fromIndex - 1], 'DISTINCT')) return false;
  for (let index = fromIndex - 1; index >= 0; index -= 1) {
    const token = tokens[index];
    if (token.depth < depth) return false;
    if (token.depth === depth && isWord(token, 'SELECT')) return true;
  }
  return false;
};

/** Reads one object reference at `index`; returns its parts and the index after it. */
const readObjectName = (tokens: ReadOnlySqlToken[], index: number): { parts: string[]; next: number } | null => {
  if (!isNamePart(tokens[index])) return null;
  const parts: string[] = [tokens[index].text];
  let cursor = index + 1;
  while (isPunct(tokens[cursor], '.')) {
    if (isPunct(tokens[cursor + 1], '.')) {
      // SQL Server `db..object`: the default schema.
      parts.push('');
      cursor += 1;
      continue;
    }
    if (!isNamePart(tokens[cursor + 1])) break;
    parts.push(tokens[cursor + 1].text);
    cursor += 2;
  }
  return { parts, next: cursor };
};

/** Skips a table function's arguments, an alias and table hints after an object reference. */
const skipAfterObject = (tokens: ReadOnlySqlToken[], index: number): number => {
  let cursor = index;
  if (isPunct(tokens[cursor], '(')) cursor = skipGroup(tokens, cursor);
  if (isWord(tokens[cursor], 'AS')) cursor += 1;
  const aliasToken = tokens[cursor];
  if (aliasToken && (aliasToken.kind === 'ident' || (aliasToken.kind === 'word' && !ALIAS_STOP_WORDS.has(aliasToken.value)))) {
    cursor += 1;
    if (isPunct(tokens[cursor], '(')) cursor = skipGroup(tokens, cursor);
  }
  if (isWord(tokens[cursor], 'WITH') && isPunct(tokens[cursor + 1], '(')) cursor = skipGroup(tokens, cursor + 1);
  return cursor;
};

/** The tables, views and functions named after FROM, JOIN and APPLY (best effort). */
export const findReferencedObjects = (tokens: ReadOnlySqlToken[]): ReferencedObject[] => {
  const found: ReferencedObject[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const isFrom = isWord(token, 'FROM') && isClauseFrom(tokens, index);
    const isJoin = isWord(token, 'JOIN', 'APPLY');
    if (!isFrom && !isJoin) continue;

    let cursor = index + 1;
    while (cursor < tokens.length) {
      if (isWord(tokens[cursor], 'LATERAL', 'ONLY')) cursor += 1;
      if (isPunct(tokens[cursor], '(')) {
        cursor = skipAfterObject(tokens, skipGroup(tokens, cursor));
      } else {
        const name = readObjectName(tokens, cursor);
        if (!name) break;
        found.push({ parts: name.parts });
        cursor = skipAfterObject(tokens, name.next);
      }
      if (isFrom && isPunct(tokens[cursor], ',') && tokens[cursor].depth === token.depth) {
        cursor += 1;
        continue;
      }
      break;
    }
  }
  return found;
};

export type SchemaCheckResult =
  | { ok: true; schemas: string[] }
  | { ok: false; reason: string; error: 'schema_not_allowed' | 'cross_database_not_allowed' };

/**
 * Refuses a query that names a schema outside `allowedSchemas`, another database or another
 * server. Unqualified names are left to the read-only login, which is the real boundary.
 * MySQL calls a database a schema: `db.table` checks `db`.
 */
export const checkReferencedSchemas = (
  tokens: ReadOnlySqlToken[],
  dialect: ReadOnlySqlDialect,
  allowedSchemas: readonly string[],
  database: string,
): SchemaCheckResult => {
  const allowed = new Set(allowedSchemas.map((schema) => schema.trim().toLowerCase()).filter(Boolean));
  const named = new Set<string>();
  const outside = new Set<string>();
  const currentDatabase = database.trim().toLowerCase();

  for (const reference of findReferencedObjects(tokens)) {
    const { parts } = reference;
    if (parts.length >= 4) {
      return { ok: false, reason: 'Names on another server are not allowed.', error: 'cross_database_not_allowed' };
    }
    if (parts.length === 1) continue;
    if (parts.length === 3 && dialect !== 'MySQL') {
      const databasePart = parts[0].trim().toLowerCase();
      if (databasePart && currentDatabase && databasePart !== currentDatabase) {
        return {
          ok: false,
          reason: `Only this data source's database may be read (the query names "${parts[0]}").`,
          error: 'cross_database_not_allowed',
        };
      }
    }
    const schema = parts.length === 3 && dialect !== 'MySQL' ? parts[1] : parts[0];
    if (!schema.trim()) continue;
    named.add(schema);
    if (!allowed.has(schema.trim().toLowerCase())) outside.add(schema);
  }

  if (outside.size > 0) {
    const list = [...outside].sort().join(', ');
    return {
      ok: false,
      reason: `The query reads schema(s) outside the allowed list: ${list}. Allowed: ${[...allowedSchemas].join(', ') || 'none'}.`,
      error: 'schema_not_allowed',
    };
  }
  return { ok: true, schemas: [...named].sort() };
};

/** Index of the first token of the main statement after a leading `WITH name AS (…), …` list. */
const findMainStatementStart = (tokens: ReadOnlySqlToken[]): number | null => {
  if (!isWord(tokens[0], 'WITH')) return 0;
  let cursor = 1;
  if (isWord(tokens[cursor], 'RECURSIVE')) cursor += 1;
  while (cursor < tokens.length) {
    if (!isNamePart(tokens[cursor])) return null;
    cursor += 1;
    if (isPunct(tokens[cursor], '(')) cursor = skipGroup(tokens, cursor);
    if (!isWord(tokens[cursor], 'AS')) return null;
    cursor += 1;
    if (isWord(tokens[cursor], 'NOT')) cursor += 1;
    if (isWord(tokens[cursor], 'MATERIALIZED')) cursor += 1;
    if (!isPunct(tokens[cursor], '(')) return null;
    cursor = skipGroup(tokens, cursor);
    if (isPunct(tokens[cursor], ',')) {
      cursor += 1;
      continue;
    }
    return cursor < tokens.length ? cursor : null;
  }
  return null;
};

export type RowLimitResult = { ok: true; sql: string; strategy: 'top' | 'limit' | 'wrap' } | Fail;

const topLevelWords = (tokens: ReadOnlySqlToken[], from: number): Set<string> => {
  const words = new Set<string>();
  for (let index = from; index < tokens.length; index += 1) {
    if (tokens[index].depth === 0 && tokens[index].kind === 'word') words.add(tokens[index].value);
  }
  return words;
};

const limitSqlServer = (parsed: ParsedReadOnlySql, limit: number): RowLimitResult => {
  const { sql, tokens } = parsed;
  const mainStart = findMainStatementStart(tokens);
  if (mainStart === null) return fail('Could not find the main SELECT after the WITH list.');
  const prefix = sql.slice(0, tokens[mainStart].start);
  const main = sql.slice(tokens[mainStart].start);
  const wrap = (orderByNeedsOffset: boolean): RowLimitResult => ({
    ok: true,
    strategy: 'wrap',
    sql: `${prefix}SELECT TOP (${limit}) * FROM (\n${main}${orderByNeedsOffset ? '\nOFFSET 0 ROWS' : ''}\n) AS appendo_limited`,
  });

  const words = topLevelWords(tokens, mainStart);
  const hasSetOperator = words.has('UNION') || words.has('EXCEPT') || words.has('INTERSECT');
  const hasOffset = words.has('OFFSET');
  const hasOrderBy = words.has('ORDER');
  if (!isWord(tokens[mainStart], 'SELECT') || hasSetOperator || hasOffset) {
    return wrap(hasOrderBy && !hasOffset);
  }

  let cursor = mainStart + 1;
  if (isWord(tokens[cursor], 'ALL', 'DISTINCT')) cursor += 1;
  const topToken = tokens[cursor];
  if (isWord(topToken, 'TOP')) {
    const valueIndex = isPunct(tokens[cursor + 1], '(') ? cursor + 2 : cursor + 1;
    const valueToken = tokens[valueIndex];
    const afterValue = isPunct(tokens[cursor + 1], '(') ? valueIndex + 2 : valueIndex + 1;
    const literal = valueToken?.kind === 'number' && /^[0-9]+$/.test(valueToken.value)
      && (!isPunct(tokens[cursor + 1], '(') || isPunct(tokens[valueIndex + 1], ')'));
    if (!literal || isWord(tokens[afterValue], 'PERCENT', 'WITH')) {
      return wrap(false);
    }
    const bounded = Math.min(Number(valueToken.value), limit);
    const end = isPunct(tokens[cursor + 1], '(') ? tokens[valueIndex + 1].end : valueToken.end;
    return {
      ok: true,
      strategy: 'top',
      sql: `${sql.slice(0, topToken.start)}TOP (${bounded})${sql.slice(end)}`,
    };
  }

  const insertAt = tokens[cursor - 1].end;
  return {
    ok: true,
    strategy: 'top',
    sql: `${sql.slice(0, insertAt)} TOP (${limit})${sql.slice(insertAt)}`,
  };
};

const limitLimitDialect = (parsed: ParsedReadOnlySql, limit: number): RowLimitResult => {
  const { sql, tokens } = parsed;
  const words = topLevelWords(tokens, 0);
  if (words.has('FOR') || words.has('LOCK')) {
    return fail('Locking clauses (FOR UPDATE, FOR SHARE, LOCK IN SHARE MODE) are not allowed.');
  }
  if (words.has('LIMIT') || words.has('OFFSET') || words.has('FETCH')) {
    return { ok: true, strategy: 'wrap', sql: `SELECT * FROM (\n${sql}\n) AS appendo_limited LIMIT ${limit}` };
  }
  return { ok: true, strategy: 'limit', sql: `${sql}\nLIMIT ${limit}` };
};

/**
 * Writes the row limit into the SQL, so the database itself returns at most `limit` rows:
 * SQL Server adds or lowers `TOP` on the main SELECT (wrapping set operations and OFFSET in a
 * derived table), PostgreSQL and MySQL append `LIMIT` (or wrap when the query has its own),
 * Oracle wraps with `ROWNUM`.
 */
export const applyRowLimit = (
  parsed: ParsedReadOnlySql,
  dialect: ReadOnlySqlDialect,
  limit: number,
): RowLimitResult => {
  const bounded = Math.max(1, Math.floor(limit));
  if (dialect === 'SQL Server') return limitSqlServer(parsed, bounded);
  if (dialect === 'Oracle') {
    return { ok: true, strategy: 'wrap', sql: `SELECT * FROM (\n${parsed.sql}\n) WHERE ROWNUM <= ${bounded}` };
  }
  return limitLimitDialect(parsed, bounded);
};
