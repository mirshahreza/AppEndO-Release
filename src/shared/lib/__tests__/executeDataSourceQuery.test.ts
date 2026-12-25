import { describe, expect, it } from 'vitest';
import { sqlServerRowsLookLikeShowPlan, unwrapLeadingExplainSql, validateExecuteDataSourceSql } from '../executeDataSourceQuery';

const mode = (sql: string, type = 'SQL Server', allowWrite = false): string => {
  const result = validateExecuteDataSourceSql(sql, type, { allowWrite });
  return result.ok ? result.mode : 'refused';
};

describe('validateExecuteDataSourceSql', () => {
  it('allows one SELECT or CTE on every SQL dialect', () => {
    for (const type of ['SQL Server', 'PostgreSQL', 'MySQL', 'SQLite', 'Oracle']) {
      expect(mode('SELECT id, name FROM demo ORDER BY id;', type)).toBe('read');
      expect(mode('WITH x AS (SELECT 1 AS a) SELECT a FROM x', type)).toBe('read');
      expect(mode("SELECT 'drop; -- create' AS label, REPLACE(name, 'a', 'b') FROM demo -- update\n", type)).toBe('read');
    }
    expect(mode('SELECT TOP 5 [update] FROM dbo.t OPTION (USE HINT (\'FORCE_LEGACY_CARDINALITY_ESTIMATION\'))')).toBe('read');
    expect(mode('SELECT 1', 'MongoDB')).toBe('refused');
  });

  it('refuses a second statement hidden from a regex (Q6)', () => {
    expect(mode("SELECT '--' AS a; DELETE FROM demo")).toBe('refused');
    expect(mode("SELECT '--' AS a DELETE FROM demo")).toBe('refused');
    expect(mode("SELECT '/*' AS a; DELETE FROM demo; SELECT '*/'", 'PostgreSQL')).toBe('refused');
    expect(mode('SELECT * INTO copy_of_users FROM base_users')).toBe('refused');
    expect(mode("SELECT * FROM t INTO OUTFILE '/tmp/x'", 'MySQL')).toBe('refused');
  });

  it('cuts strings, comments and numbers where the database cuts them', () => {
    // PostgreSQL E'…' uses backslash escapes, so this string ends before the semicolon.
    expect(mode("SELECT E'\\'' ; DELETE FROM demo --'", 'PostgreSQL')).toBe('refused');
    expect(mode("SELECT $a1$ ' $a1$ ; DELETE FROM demo --'", 'PostgreSQL')).toBe('refused');
    // SQL Server and PostgreSQL nest block comments.
    expect(mode("SELECT 1 /* /* */ ' */ DELETE FROM demo --'")).toBe('refused');
    // MySQL runs /*! … */ and needs a space after --.
    expect(mode("SELECT 1 /*!50000 INTO OUTFILE '/tmp/x' */", 'MySQL')).toBe('refused');
    expect(mode("SELECT 5 --1 INTO OUTFILE '/tmp/x'", 'MySQL')).toBe('refused');
    // SQL Server reads 1e and 0x as whole numbers.
    expect(mode('SELECT 1eDELETE FROM demo')).toBe('refused');
    expect(mode('SELECT 0xTRUNCATE TABLE demo')).toBe('refused');
    expect(mode('SELECT 1 USE master')).toBe('refused');
  });

  it('runs a procedure only in write mode', () => {
    for (const sql of ['EXEC sync_rows', 'EXECUTE sync_rows', 'CALL sync_rows()']) {
      expect(mode(sql)).toBe('refused');
      expect(mode(sql, 'SQL Server', true)).toBe('write');
    }
  });

  it('allows EXPLAIN of a read (PDK-6), and tells a plan from a run', () => {
    expect(mode('EXPLAIN SELECT 1')).toBe('plan');
    expect(mode('EXPLAIN QUERY PLAN SELECT 1', 'SQLite')).toBe('plan');
    expect(mode('EXPLAIN (FORMAT JSON) SELECT 1', 'PostgreSQL')).toBe('plan');
    expect(mode('explain analyze select * from demo', 'PostgreSQL')).toBe('read');
    expect(mode('EXPLAIN (ANALYZE, BUFFERS) SELECT 1', 'PostgreSQL')).toBe('read');
    expect(mode('EXPLAIN ANALYZE DELETE FROM demo', 'PostgreSQL')).toBe('refused');
  });

  it('allows only reporting PRAGMAs, and only on SQLite', () => {
    expect(mode("PRAGMA table_info('demo')", 'SQLite')).toBe('plan');
    expect(mode('PRAGMA main.index_list(demo)', 'SQLite')).toBe('plan');
    expect(mode('PRAGMA user_version', 'SQLite')).toBe('plan');
    expect(mode('PRAGMA user_version = 5', 'SQLite')).toBe('refused');
    expect(mode('PRAGMA journal_mode(DELETE)', 'SQLite')).toBe('refused');
    expect(mode('PRAGMA writable_schema = ON', 'SQLite', true)).toBe('refused');
    expect(mode('PRAGMA table_info(demo)')).toBe('refused');
  });

  it('rejects DDL and write statements', () => {
    expect(mode('DROP TABLE demo')).toBe('refused');
    expect(mode('INSERT INTO demo VALUES (1)')).toBe('refused');
  });

  it('with allowWrite: true, allows DML but still rejects DDL', () => {
    expect(mode('INSERT INTO demo VALUES (1)', 'SQL Server', true)).toBe('write');
    expect(mode('UPDATE demo SET x = 1 WHERE id = 1', 'SQL Server', true)).toBe('write');
    expect(mode('DELETE FROM demo WHERE id = 1', 'SQL Server', true)).toBe('write');
    expect(mode('SELECT 1', 'SQL Server', true)).toBe('read');
    expect(mode('DROP TABLE demo', 'SQL Server', true)).toBe('refused');
    expect(mode('ALTER TABLE demo ADD COLUMN x int', 'SQL Server', true)).toBe('refused');
    expect(mode('TRUNCATE TABLE demo', 'SQL Server', true)).toBe('refused');
  });

  it('with allowWrite: true, still blocks a DDL statement smuggled via CTE and multi-statement input', () => {
    expect(mode('WITH x AS (DROP TABLE demo) SELECT 1', 'SQL Server', true)).toBe('refused');
    expect(mode('DELETE FROM demo WHERE id = 1; DELETE FROM demo2', 'SQL Server', true)).toBe('refused');
  });
});

describe('unwrapLeadingExplainSql', () => {
  it('returns the inner statement for EXPLAIN and EXPLAIN ANALYZE', () => {
    expect(unwrapLeadingExplainSql('EXPLAIN SELECT 1')).toBe('SELECT 1');
    expect(unwrapLeadingExplainSql('explain analyze select * from demo;')).toBe('select * from demo');
    expect(unwrapLeadingExplainSql('-- why\n/* x */ EXPLAIN SELECT 1')).toBe('SELECT 1');
  });

  it('keeps the inner statement as written, also when a string looks like a comment', () => {
    expect(unwrapLeadingExplainSql("EXPLAIN SELECT '--' AS a, 2 AS b")).toBe("SELECT '--' AS a, 2 AS b");
  });

  it('returns null when the statement is not EXPLAIN', () => {
    expect(unwrapLeadingExplainSql('SELECT 1')).toBeNull();
  });
});

describe('sqlServerRowsLookLikeShowPlan', () => {
  it('accepts SHOWPLAN_ALL column names', () => {
    expect(sqlServerRowsLookLikeShowPlan([{ StmtText: 'SELECT 1', PhysicalOp: 'Compute Scalar' }])).toBe(true);
  });

  it('rejects ordinary query result rows', () => {
    expect(sqlServerRowsLookLikeShowPlan([{ email: 'a@b.test', id: 1 }])).toBe(false);
  });
});
