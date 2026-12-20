/**
 * #112 Phase 2 — a small, forgiving scanner for view, procedure, function and trigger source text.
 * It does not parse SQL: procedure bodies mix control flow, temp tables and dialect syntax that a
 * full parser rejects. It strips comments and string literals, then reads the table names after
 * FROM / JOIN / INTO / UPDATE / DELETE / MERGE / TRUNCATE, the aliases given to them, and the
 * equality conditions between two qualified columns. Callers keep only names that are real
 * objects of the database.
 */

export type ScannedJoin = {
  leftTable: string;
  leftColumn: string;
  rightTable: string;
  rightColumn: string;
};

export type DefinitionScan = {
  reads: string[];
  writes: string[];
  joins: ScannedJoin[];
};

type Token =
  | { kind: 'word'; value: string; quoted: boolean }
  | { kind: 'symbol'; value: string };

/** Comments become a space and string literals an empty literal, so nothing inside them is read. */
export const stripCommentsAndStrings = (sql: string): string => {
  let out = '';
  let index = 0;
  while (index < sql.length) {
    const char = sql[index];
    const next = sql[index + 1];
    if (char === '-' && next === '-') {
      while (index < sql.length && sql[index] !== '\n') index += 1;
      out += ' ';
      continue;
    }
    if (char === '/' && next === '*') {
      const end = sql.indexOf('*/', index + 2);
      index = end < 0 ? sql.length : end + 2;
      out += ' ';
      continue;
    }
    if (char === '\'') {
      index += 1;
      while (index < sql.length) {
        if (sql[index] === '\'' && sql[index + 1] === '\'') {
          index += 2;
          continue;
        }
        if (sql[index] === '\'') break;
        index += 1;
      }
      index += 1;
      out += "''";
      continue;
    }
    out += char;
    index += 1;
  }
  return out;
};

const QUOTE_PAIRS: Record<string, string> = { '[': ']', '"': '"', '`': '`' };

const tokenize = (sql: string): Token[] => {
  const tokens: Token[] = [];
  let index = 0;
  while (index < sql.length) {
    const char = sql[index];
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    const close = QUOTE_PAIRS[char];
    if (close) {
      const end = sql.indexOf(close, index + 1);
      if (end < 0) break;
      tokens.push({ kind: 'word', value: sql.slice(index + 1, end), quoted: true });
      index = end + 1;
      continue;
    }
    const word = /^[A-Za-z_@#][A-Za-z0-9_$#@]*/.exec(sql.slice(index, index + 256));
    if (word) {
      tokens.push({ kind: 'word', value: word[0], quoted: false });
      index += word[0].length;
      continue;
    }
    tokens.push({ kind: 'symbol', value: char });
    index += 1;
  }
  return tokens;
};

const KEYWORDS = new Set([
  'select', 'from', 'where', 'join', 'inner', 'left', 'right', 'full', 'outer', 'cross', 'apply', 'on', 'and', 'or',
  'not', 'as', 'group', 'order', 'by', 'having', 'union', 'all', 'insert', 'into', 'update', 'delete', 'merge',
  'using', 'when', 'matched', 'then', 'set', 'values', 'output', 'with', 'nolock', 'begin', 'end', 'if', 'else',
  'return', 'returns', 'declare', 'exec', 'execute', 'truncate', 'table', 'limit', 'top', 'offset', 'fetch',
  'case', 'is', 'null', 'in', 'exists', 'between', 'like', 'distinct', 'pivot', 'unpivot', 'for', 'option',
  'go', 'create', 'alter', 'procedure', 'proc', 'function', 'view', 'trigger', 'after', 'instead', 'of', 'before',
  'each', 'row', 'while', 'lateral', 'natural', 'straight_join', 'window', 'over', 'partition', 'except',
  'intersect', 'returning', 'do', 'nothing', 'conflict', 'ignore', 'replace', 'tablesample',
]);

const isKeyword = (token: Token | undefined): boolean => (
  token?.kind === 'word' && !token.quoted && KEYWORDS.has(token.value.toLowerCase())
);

const isWord = (token: Token | undefined): token is Extract<Token, { kind: 'word' }> => token?.kind === 'word';

const isSymbol = (token: Token | undefined, value: string): boolean => token?.kind === 'symbol' && token.value === value;

/** Temp tables, table variables and parameters are not database objects. */
const isLocalName = (name: string): boolean => name.startsWith('#') || name.startsWith('@');

/** Reads `a.b.c` from `start`; returns the last part (the object name) and where the name ends. */
const readQualifiedName = (tokens: Token[], start: number): { name: string; end: number } | null => {
  let index = start;
  let last: string | null = null;
  for (;;) {
    const token = tokens[index];
    if (!isWord(token) || (!token.quoted && isKeyword(token))) break;
    last = token.value;
    if (isSymbol(tokens[index + 1], '.') && isWord(tokens[index + 2])) {
      index += 2;
      continue;
    }
    index += 1;
    break;
  }
  return last ? { name: last, end: index } : null;
};

/** An alias right after a table name: `orders o`, `orders AS o`, `[orders] [o]`. */
const readAlias = (tokens: Token[], start: number): { alias: string; end: number } | null => {
  let index = start;
  const first = tokens[index];
  if (isWord(first) && !first.quoted && first.value.toLowerCase() === 'as') index += 1;
  const token = tokens[index];
  if (isWord(token) && (token.quoted || !isKeyword(token)) && !isLocalName(token.value)) {
    return { alias: token.value, end: index + 1 };
  }
  return null;
};

const lower = (value: string): string => value.toLowerCase();

export const scanDefinition = (definition: string): DefinitionScan => {
  const tokens = tokenize(stripCommentsAndStrings(definition));
  const reads = new Map<string, string>();
  const writes = new Map<string, string>();
  const aliases = new Map<string, Set<string>>();
  const pendingWriteAliases: string[] = [];

  const bindAlias = (alias: string, table: string) => {
    const key = lower(alias);
    const set = aliases.get(key) ?? new Set<string>();
    set.add(table);
    aliases.set(key, set);
  };

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!isWord(token) || token.quoted) continue;
    const word = lower(token.value);
    let target: 'read' | 'write' | null = null;
    let nameStart = index + 1;
    if (word === 'from' || word === 'join') {
      target = 'read';
      // DELETE FROM x writes x.
      const before = tokens[index - 1];
      if (word === 'from' && isWord(before) && !before.quoted && lower(before.value) === 'delete') target = 'write';
    } else if (word === 'into') {
      target = 'write';
    } else if (word === 'update') {
      target = 'write';
    } else if (word === 'delete' && !(isWord(tokens[index + 1]) && lower(tokens[index + 1].value) === 'from')) {
      target = 'write';
    } else if (word === 'merge') {
      target = 'write';
      if (isWord(tokens[index + 1]) && lower(tokens[index + 1].value) === 'into') nameStart += 1;
    } else if (word === 'truncate' && isWord(tokens[index + 1]) && lower(tokens[index + 1].value) === 'table') {
      target = 'write';
      nameStart += 1;
    } else if (word === 'using') {
      target = 'read';
    }
    if (!target) continue;
    if (isSymbol(tokens[nameStart], '(')) continue;
    const name = readQualifiedName(tokens, nameStart);
    if (!name || isLocalName(name.name)) continue;
    // `UPDATE o SET … FROM orders o`: the update names an alias, resolved once aliases are known.
    if (target === 'write' && word === 'update') pendingWriteAliases.push(name.name);
    (target === 'read' ? reads : writes).set(lower(name.name), name.name);
    const alias = readAlias(tokens, name.end);
    if (alias) bindAlias(alias.alias, name.name);
    // An UPDATE target may itself be an alias: it does not name a table until resolved below.
    if (word !== 'update') bindAlias(name.name, name.name);
  }

  for (const alias of pendingWriteAliases) {
    const tables = aliases.get(lower(alias));
    if (tables && tables.size === 1) {
      const [table] = [...tables];
      if (lower(table) !== lower(alias)) {
        writes.delete(lower(alias));
        writes.set(lower(table), table);
      }
    }
  }

  const resolve = (qualifier: string): string | null => {
    const tables = aliases.get(lower(qualifier));
    return tables && tables.size === 1 ? [...tables][0] : null;
  };

  // `x.a = y.b` anywhere (ON, WHERE): both sides qualified, each qualifier one known table.
  const joins = new Map<string, ScannedJoin>();
  for (let index = 0; index + 6 < tokens.length; index += 1) {
    const [q1, dot1, c1, eq, q2, dot2, c2] = tokens.slice(index, index + 7);
    if (!isWord(q1) || !isSymbol(dot1, '.') || !isWord(c1) || !isSymbol(eq, '=')) continue;
    if (!isWord(q2) || !isSymbol(dot2, '.') || !isWord(c2)) continue;
    // `a.b.c = …` (a three-part name) is skipped: the qualifier would be the schema.
    if (isSymbol(tokens[index + 7], '.') || isSymbol(tokens[index - 1], '.')) continue;
    const leftTable = resolve(q1.value);
    const rightTable = resolve(q2.value);
    if (!leftTable || !rightTable || lower(leftTable) === lower(rightTable)) continue;
    const join = { leftTable, leftColumn: c1.value, rightTable, rightColumn: c2.value };
    const key = [lower(leftTable), lower(c1.value), lower(rightTable), lower(c2.value)].join('|');
    const mirror = [lower(rightTable), lower(c2.value), lower(leftTable), lower(c1.value)].join('|');
    if (!joins.has(key) && !joins.has(mirror)) joins.set(key, join);
  }

  return { reads: [...reads.values()], writes: [...writes.values()], joins: [...joins.values()] };
};

const WRITE_OR_EXECUTE = /\b(insert|update|delete|merge|exec|execute|drop|alter|create|truncate|grant|revoke|deny|into|call|do|set|declare|backup|restore|dbcc|kill|shutdown|reconfigure|use|openrowset|opendatasource|openquery|xp_\w+|sp_\w+)\b/i;

/**
 * Guard for probe queries. They are generated here from quoted identifiers, and are checked again
 * before they run: one statement, starting with SELECT, with no word that writes, executes or
 * changes settings outside the quoted identifiers.
 */
export const assertReadOnlyProbeSql = (sql: string): void => {
  const unquoted = sql.replace(/\[[^\]]*\]|"[^"]*"|`[^`]*`/g, 'x');
  if (!/^\s*select\b/i.test(unquoted)) throw new Error('A probe query must be a single SELECT.');
  if (unquoted.includes(';') || unquoted.includes('--') || unquoted.includes('/*') || unquoted.includes('\'')) {
    throw new Error('A probe query must be a single statement without comments or literals.');
  }
  if (WRITE_OR_EXECUTE.test(unquoted)) throw new Error('A probe query may only read.');
};
