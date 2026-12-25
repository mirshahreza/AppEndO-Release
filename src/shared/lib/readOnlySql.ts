/**
 * SQL reading shared by every "read-only" gate (SQL Console, `query_readonly`, saved queries): a
 * dialect-aware tokenizer, so strings and comments end exactly where the database ends them.
 */

export type ReadOnlySqlDialect = 'SQL Server' | 'PostgreSQL' | 'MySQL' | 'Oracle';

export const READ_ONLY_SQL_DIALECTS: readonly ReadOnlySqlDialect[] = ['SQL Server', 'PostgreSQL', 'MySQL', 'Oracle'];

export const isReadOnlySqlDialect = (value: string): value is ReadOnlySqlDialect => (
  (READ_ONLY_SQL_DIALECTS as readonly string[]).includes(value)
);

/** SQLite has no separate read-only login, so it is parsed but never offered to `query_readonly`. */
export type SqlTokenDialect = ReadOnlySqlDialect | 'SQLite';

export const isSqlTokenDialect = (value: string): value is SqlTokenDialect => (
  value === 'SQLite' || isReadOnlySqlDialect(value)
);

type TokenKind = 'word' | 'ident' | 'string' | 'number' | 'punct' | 'param';

export type ReadOnlySqlToken = {
  kind: TokenKind;
  /** Upper-case word, unquoted identifier, or the punctuation character. */
  value: string;
  /** Name as written (words keep their case; quoted names without quotes). */
  text: string;
  start: number;
  end: number;
  /** Parenthesis depth the token sits at (an opening paren sits at the outer depth). */
  depth: number;
};

type Fail = { ok: false; reason: string };

const fail = (reason: string): Fail => ({ ok: false, reason });

const WORD_START = /[\p{L}_@#]/u;
const WORD_PART = /[\p{L}\p{N}_@#$]/u;

const readQuoted = (sql: string, index: number, close: string): number => {
  let cursor = index + 1;
  while (cursor < sql.length) {
    if (sql[cursor] === close) {
      if (sql[cursor + 1] === close) {
        cursor += 2;
        continue;
      }
      return cursor + 1;
    }
    cursor += 1;
  }
  return -1;
};

/** A string with backslash escapes: MySQL strings and PostgreSQL E'…'. */
const readBackslashString = (sql: string, index: number, close: string): number => {
  let cursor = index + 1;
  while (cursor < sql.length) {
    const char = sql[cursor];
    if (char === '\\') {
      cursor += 2;
      continue;
    }
    if (char === close) {
      if (sql[cursor + 1] === close) {
        cursor += 2;
        continue;
      }
      return cursor + 1;
    }
    cursor += 1;
  }
  return -1;
};

/** Index after a block comment, -1 when it is not closed. SQL Server and PostgreSQL nest comments. */
const readBlockComment = (sql: string, index: number, dialect: SqlTokenDialect): number | 'executable' => {
  if (dialect === 'MySQL' && /^\/\*M?!/.test(sql.slice(index, index + 4))) return 'executable';
  if (dialect !== 'SQL Server' && dialect !== 'PostgreSQL') {
    const close = sql.indexOf('*/', index + 2);
    return close < 0 ? -1 : close + 2;
  }
  let level = 1;
  let cursor = index + 2;
  while (cursor < sql.length) {
    const pair = sql.slice(cursor, cursor + 2);
    if (pair === '/*') {
      level += 1;
      cursor += 2;
    } else if (pair === '*/') {
      level -= 1;
      cursor += 2;
      if (level === 0) return cursor;
    } else {
      cursor += 1;
    }
  }
  return -1;
};

const tokenize = (sql: string, dialect: SqlTokenDialect): { ok: true; tokens: ReadOnlySqlToken[] } | Fail => {
  const tokens: ReadOnlySqlToken[] = [];
  let depth = 0;
  let index = 0;

  const push = (kind: TokenKind, value: string, start: number, end: number, tokenDepth = depth) => {
    const text = kind === 'word' ? sql.slice(start, end) : value;
    tokens.push({ kind, value, text, start, end, depth: tokenDepth });
  };

  while (index < sql.length) {
    const char = sql[index];
    const next = sql[index + 1];

    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    // MySQL reads `--1` as "minus minus one": only `--` before a space starts a comment there.
    const startsDashComment = char === '-' && next === '-'
      && (dialect !== 'MySQL' || index + 2 >= sql.length || /\s/.test(sql[index + 2]));
    if (startsDashComment || (dialect === 'MySQL' && char === '#')) {
      const lineEnd = sql.indexOf('\n', index);
      const end = lineEnd < 0 ? sql.length : lineEnd;
      // Databases disagree on whether these characters end a line comment.
      if (/\r(?!$)|[\u0085\u2028\u2029]/.test(sql.slice(index, end))) {
        return fail('The SQL has a line comment with an unusual line break.');
      }
      index = end;
      continue;
    }
    if (char === '/' && next === '*') {
      const end = readBlockComment(sql, index, dialect);
      if (end === 'executable') return fail('Executable comments (/*! … */) are not allowed.');
      if (end < 0) return fail('The SQL has a comment that is not closed.');
      index = end;
      continue;
    }
    if (char === '\'') {
      const end = dialect === 'MySQL' ? readBackslashString(sql, index, '\'') : readQuoted(sql, index, '\'');
      if (end < 0) return fail('The SQL has a string that is not closed.');
      push('string', sql.slice(index + 1, end - 1), index, end);
      index = end;
      continue;
    }
    if (char === '"') {
      if (dialect === 'MySQL') {
        const end = readBackslashString(sql, index, '"');
        if (end < 0) return fail('The SQL has a string that is not closed.');
        push('string', sql.slice(index + 1, end - 1), index, end);
        index = end;
        continue;
      }
      const end = readQuoted(sql, index, '"');
      if (end < 0) return fail('The SQL has a quoted name that is not closed.');
      push('ident', sql.slice(index + 1, end - 1).replace(/""/g, '"'), index, end);
      index = end;
      continue;
    }
    if (char === '`' && (dialect === 'MySQL' || dialect === 'SQLite')) {
      const end = readQuoted(sql, index, '`');
      if (end < 0) return fail('The SQL has a quoted name that is not closed.');
      push('ident', sql.slice(index + 1, end - 1).replace(/``/g, '`'), index, end);
      index = end;
      continue;
    }
    if (char === '[' && (dialect === 'SQL Server' || dialect === 'SQLite')) {
      // SQLite has no `]]` escape: the first bracket closes the name.
      const end = dialect === 'SQLite' ? (sql.indexOf(']', index) + 1 || -1) : readQuoted(sql, index, ']');
      if (end < 0) return fail('The SQL has a bracketed name that is not closed.');
      push('ident', sql.slice(index + 1, end - 1).replace(/]]/g, ']'), index, end);
      index = end;
      continue;
    }
    if (char === '$' && dialect === 'PostgreSQL') {
      const tag = /^\$(?:[\p{L}_][\p{L}\p{N}_]*)?\$/u.exec(sql.slice(index));
      if (tag) {
        const close = sql.indexOf(tag[0], index + tag[0].length);
        if (close < 0) return fail('The SQL has a dollar-quoted string that is not closed.');
        const end = close + tag[0].length;
        push('string', sql.slice(index + tag[0].length, close), index, end);
        index = end;
        continue;
      }
    }
    if (/[0-9]/.test(char) || (char === '.' && next !== undefined && /[0-9]/.test(next))) {
      // SQL Server accepts `1e` and `0x` alone, so `1eDELETE` is a number and then DELETE.
      const pattern = dialect === 'SQL Server'
        ? /^0[xX][0-9a-fA-F]*|^(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]*)?/
        : /^[0-9]*\.?[0-9]+(?:[eE][+-]?[0-9]+)?|^[0-9]+\.?/;
      const match = pattern.exec(sql.slice(index));
      const length = match ? match[0].length : 1;
      push('number', sql.slice(index, index + length), index, index + length);
      index += length;
      continue;
    }
    if (WORD_START.test(char)) {
      let end = index + 1;
      while (end < sql.length && WORD_PART.test(sql[end])) end += 1;
      if (dialect === 'PostgreSQL' && sql[end] === '\'' && /^e$/i.test(sql.slice(index, end))) {
        const close = readBackslashString(sql, end, '\'');
        if (close < 0) return fail('The SQL has a string that is not closed.');
        push('string', sql.slice(end + 1, close - 1), index, close);
        index = close;
        continue;
      }
      push('word', sql.slice(index, end).toUpperCase(), index, end);
      index = end;
      continue;
    }
    if (char === '?') {
      push('param', '?', index, index + 1);
      index += 1;
      continue;
    }
    if (char === '(') {
      push('punct', '(', index, index + 1);
      depth += 1;
      index += 1;
      continue;
    }
    if (char === ')') {
      depth -= 1;
      if (depth < 0) return fail('The SQL has a closing parenthesis without an opening one.');
      push('punct', ')', index, index + 1);
      index += 1;
      continue;
    }
    push('punct', char, index, index + 1);
    index += 1;
  }

  if (depth !== 0) return fail('The SQL has an opening parenthesis that is not closed.');
  return { ok: true, tokens };
};

/** Words that write, run code, reach another server or wait; never allowed in a read-only statement. */
const FORBIDDEN_WORDS = new Set([
  'INSERT', 'UPDATE', 'DELETE', 'MERGE', 'DROP', 'ALTER', 'TRUNCATE', 'CREATE', 'GRANT', 'REVOKE',
  'EXECUTE', 'EXEC', 'CALL', 'INTO', 'WAITFOR', 'OPENROWSET', 'OPENDATASOURCE', 'OPENQUERY', 'DBCC',
  'SHUTDOWN', 'REPLACE',
]);

/**
 * SQL Server needs no semicolon between statements. These are reserved there, so an unquoted one is
 * always the start of another statement, never a column name.
 */
const SQL_SERVER_STATEMENT_WORDS = new Set([
  'BACKUP', 'RESTORE', 'KILL', 'DENY', 'RECONFIGURE', 'WRITETEXT', 'UPDATETEXT', 'BULK', 'USE', 'SET',
  'DECLARE', 'REVERT', 'IF', 'WHILE', 'GOTO', 'PRINT', 'RAISERROR',
]);

const isPunctToken = (token: ReadOnlySqlToken | undefined, value: string): boolean => (
  token?.kind === 'punct' && token.value === value
);

/** The tokens of one statement without its trailing semicolons, or why it is not one statement. */
export const singleSqlStatement = (
  sql: string,
  dialect: SqlTokenDialect,
): { ok: true; tokens: ReadOnlySqlToken[] } | Fail => {
  const lexed = tokenize(sql, dialect);
  if (!lexed.ok) return lexed;
  const tokens = [...lexed.tokens];
  while (isPunctToken(tokens[tokens.length - 1], ';')) tokens.pop();
  if (tokens.length === 0) return fail('SQL is empty.');
  if (tokens.some((token) => isPunctToken(token, ';'))) return fail('Multiple SQL statements are not allowed.');
  return { ok: true, tokens };
};

/** True for an unquoted word of the set. REPLACE counts only as a statement, not as REPLACE(…). */
export const hasSqlWord = (tokens: readonly ReadOnlySqlToken[], words: ReadonlySet<string>): boolean => (
  tokens.some((token, index) => {
    if (token.kind !== 'word' || !words.has(token.value)) return false;
    const next = tokens[index + 1];
    if (token.value === 'REPLACE') return !isPunctToken(next, '(');
    // OPTION (USE HINT (…)) is a query hint.
    if (token.value === 'USE') return !(next?.kind === 'word' && next.value === 'HINT');
    return true;
  })
);

/** Null when the tokens are one SELECT (or WITH … SELECT) that only reads, else the reason. */
export const readOnlyTokensProblem = (
  tokens: readonly ReadOnlySqlToken[],
  dialect: SqlTokenDialect,
): string | null => {
  const first = tokens[0];
  if (first?.kind !== 'word' || (first.value !== 'SELECT' && first.value !== 'WITH')) {
    return 'Query must start with SELECT or WITH.';
  }
  const writes = hasSqlWord(tokens, FORBIDDEN_WORDS)
    || (dialect === 'SQL Server' && hasSqlWord(tokens, SQL_SERVER_STATEMENT_WORDS));
  return writes ? 'Only read-only SELECT queries are allowed.' : null;
};

export type ParsedReadOnlySql = {
  /** The statement without trailing semicolons. */
  sql: string;
  tokens: ReadOnlySqlToken[];
};

/** One read-only SELECT (or WITH … SELECT) statement; anything else is refused with a reason. */
export const parseReadOnlySql = (
  rawSql: string,
  dialect: SqlTokenDialect,
): ({ ok: true } & ParsedReadOnlySql) | Fail => {
  const statement = singleSqlStatement(rawSql, dialect);
  if (!statement.ok) return statement;
  const { tokens } = statement;
  const problem = readOnlyTokensProblem(tokens, dialect);
  if (problem) return fail(problem);
  return { ok: true, sql: rawSql.slice(0, tokens[tokens.length - 1].end), tokens };
};
