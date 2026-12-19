import { describe, expect, it } from 'vitest';
import {
  escapeSqlStringLiteral,
  rewriteUnquotedBooleanKeywords,
  splitSqlGoBatches,
  splitSqlStatementsRespectingQuotes,
  sqlBooleanLiteral,
  stripAccidentalIdentityInsertArtifacts,
  wrapSqlServerIdentityInserts,
  wrapSqlServerInsertIfNotExists,
} from '../packageDbScriptSql';

describe('packageDbScriptSql', () => {
  it('splits SQL Server GO batches and keeps a single batch when GO is absent', () => {
    const sql = [
      'IF OBJECT_ID(N\'dbo.shop_contents\', N\'U\') IS NULL CREATE TABLE dbo.shop_contents (id INT);',
      'GO',
      'CREATE INDEX ix_shop ON dbo.shop_contents (id);',
      'GO',
    ].join('\n');
    expect(splitSqlGoBatches(sql)).toEqual([
      'IF OBJECT_ID(N\'dbo.shop_contents\', N\'U\') IS NULL CREATE TABLE dbo.shop_contents (id INT);',
      'CREATE INDEX ix_shop ON dbo.shop_contents (id);',
    ]);
    expect(splitSqlGoBatches('INSERT INTO t VALUES (1);')).toEqual(['INSERT INTO t VALUES (1);']);
  });

  it('emits 1/0 for SQL Server booleans and TRUE/FALSE for Postgres', () => {
    expect(sqlBooleanLiteral(false, 'sqlserver')).toBe('0');
    expect(sqlBooleanLiteral(true, 'postgres')).toBe('TRUE');
  });

  it('rewrites unquoted TRUE/FALSE for SQL Server without touching quoted text', () => {
    const sql = "INSERT INTO shop_contents (title, comments_enabled) VALUES ('FALSE alarm', FALSE);";
    expect(rewriteUnquotedBooleanKeywords(sql, 'sqlserver')).toBe(
      "INSERT INTO shop_contents (title, comments_enabled) VALUES ('FALSE alarm', 0);",
    );
    expect(rewriteUnquotedBooleanKeywords(sql, 'postgres')).toBe(sql);
  });

  it('wraps consecutive identity INSERTs for SQL Server', () => {
    const sql = [
      'INSERT INTO [shop_contents] ([id], [title]) VALUES (1, \'a\');',
      'INSERT INTO [shop_contents] ([id], [title]) VALUES (2, \'b\');',
      'INSERT INTO [shop_content_tags] ([content_id], [tag_code]) VALUES (1, \'x\');',
    ].join('\n');
    const wrapped = wrapSqlServerIdentityInserts(sql, new Set(['shop_contents']));
    expect(wrapped).toContain('SET IDENTITY_INSERT [shop_contents] ON;');
    expect(wrapped).toContain('SET IDENTITY_INSERT [shop_contents] OFF;');
    expect(wrapped).not.toContain('SET IDENTITY_INSERT [shop_content_tags]');
  });

  it('does not inject IDENTITY_INSERT into a multiline markdown body', () => {
    const sql = [
      "INSERT INTO [shop_contents] ([id], [body]) VALUES ('11', 'line one",
      '## heading',
      "line two');",
      "INSERT INTO [shop_content_tags] ([content_id], [tag_code]) VALUES ('11', 'x');",
    ].join('\n');
    const wrapped = wrapSqlServerIdentityInserts(sql, new Set(['shop_contents']));
    expect(wrapped).toMatch(/SET IDENTITY_INSERT \[shop_contents\] ON;\s*INSERT INTO \[shop_contents\]/s);
    expect(wrapped).toContain("## heading");
    const offIndex = wrapped.indexOf('SET IDENTITY_INSERT [shop_contents] OFF;');
    const insertIndex = wrapped.indexOf("INSERT INTO [shop_contents]");
    const tagIndex = wrapped.indexOf('INSERT INTO [shop_content_tags]');
    expect(offIndex).toBeGreaterThan(insertIndex);
    expect(offIndex).toBeLessThan(tagIndex);
    expect(wrapped.slice(insertIndex, offIndex)).not.toContain('SET IDENTITY_INSERT [shop_contents] OFF;');
  });

  it('still wraps when IDENTITY_INSERT text appears inside a string literal', () => {
    const sql = "INSERT INTO [shop_contents] ([id], [body]) VALUES ('11', 'see SET IDENTITY_INSERT [shop_contents] OFF; in docs');";
    const wrapped = wrapSqlServerIdentityInserts(sql, new Set(['shop_contents']));
    expect(wrapped).toContain('SET IDENTITY_INSERT [shop_contents] ON;');
    expect(wrapped.startsWith('SET IDENTITY_INSERT [shop_contents] ON;')).toBe(true);
  });

  it('does not split on semicolons inside line or block comments', () => {
    const sql = [
      '-- keep; this semicolon',
      "INSERT INTO [shop_contents] ([id], [title]) VALUES (1, 'a');",
      '/* also; here */',
      'SELECT 1;',
    ].join('\n');
    expect(splitSqlStatementsRespectingQuotes(sql)).toEqual([
      "-- keep; this semicolon\nINSERT INTO [shop_contents] ([id], [title]) VALUES (1, 'a');",
      '\n/* also; here */\nSELECT 1;',
    ]);
  });

  it('returns the original SQL when no identity insert needs wrapping', () => {
    const sql = "-- comment;\nSELECT 1;\n/* semi; colon */\nSELECT 2;\n";
    expect(wrapSqlServerIdentityInserts(sql, new Set(['shop_contents']))).toBe(sql);
    expect(wrapSqlServerIdentityInserts(sql, new Set())).toBe(sql);
  });

  it('wraps identity inserts when comments contain semicolons', () => {
    const sql = [
      '-- batch; note',
      "INSERT INTO [shop_contents] ([id], [title]) VALUES (1, 'a');",
      '/* next; row */',
      "INSERT INTO [shop_contents] ([id], [title]) VALUES (2, 'b');",
    ].join('\n');
    const wrapped = wrapSqlServerIdentityInserts(sql, new Set(['shop_contents']));
    expect(wrapped).toContain('SET IDENTITY_INSERT [shop_contents] ON;');
    expect(wrapped).toContain('SET IDENTITY_INSERT [shop_contents] OFF;');
    expect(wrapped.match(/SET IDENTITY_INSERT \[shop_contents\] ON;/g)).toHaveLength(1);
    expect(wrapped).toContain('-- batch; note');
    expect(wrapped).toContain('/* next; row */');
  });

  it('wraps SQL Server base_info INSERTs with IF NOT EXISTS on id', () => {
    const sql = "INSERT INTO [base_info] ([id], [title]) VALUES (N'102.001', N'Poll statuses');";
    const wrapped = wrapSqlServerInsertIfNotExists(sql);
    expect(wrapped).toContain('IF NOT EXISTS (SELECT 1 FROM [base_info] WHERE [id] = N\'102.001\')');
    expect(wrapped).toContain(sql.trim());
  });

  it('wraps INSERTs that are preceded by capture comments', () => {
    const sql = [
      '-- Captured 22 row(s) from base_info',
      "INSERT INTO [base_info] ([id], [title]) VALUES (N'102', N'Poll');",
    ].join('\n');
    const wrapped = wrapSqlServerInsertIfNotExists(sql);
    expect(wrapped).toContain('IF NOT EXISTS (SELECT 1 FROM [base_info] WHERE [id] = N\'102\')');
  });

  it('escapes SQL Server newlines and strips leaked wrap artifacts', () => {
    const raw = 'Hello\nSET IDENTITY_INSERT [shop_contents] OFF;\nWorld';
    expect(stripAccidentalIdentityInsertArtifacts(raw)).toBe('Hello\nWorld');
    expect(escapeSqlStringLiteral('Hello\nWorld', 'SQL Server')).toBe("N'Hello' + CHAR(10) + N'World'");
    expect(escapeSqlStringLiteral("O'Hara", 'PostgreSQL')).toBe("'O''Hara'");
  });
});
