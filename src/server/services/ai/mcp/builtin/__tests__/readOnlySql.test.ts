import { describe, expect, it } from 'vitest';
import {
  applyRowLimit,
  checkReferencedSchemas,
  parseReadOnlySql,
  type ReadOnlySqlDialect,
} from '../readOnlySql';

const parse = (sql: string, dialect: ReadOnlySqlDialect = 'SQL Server') => {
  const parsed = parseReadOnlySql(sql, dialect);
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed;
};

const limit = (sql: string, dialect: ReadOnlySqlDialect, rows = 501) => {
  const result = applyRowLimit(parse(sql, dialect), dialect, rows);
  if (!result.ok) throw new Error(result.reason);
  return result;
};

const schemas = (sql: string, allowed: string[], dialect: ReadOnlySqlDialect = 'SQL Server', database = 'AppEnd') => (
  checkReferencedSchemas(parse(sql, dialect).tokens, dialect, allowed, database)
);

describe('parseReadOnlySql', () => {
  it('refuses multiple statements, even after a trailing semicolon is allowed', () => {
    expect(parseReadOnlySql('SELECT 1;', 'SQL Server').ok).toBe(true);
    const multi = parseReadOnlySql('SELECT 1; SELECT 2', 'SQL Server');
    expect(multi.ok).toBe(false);
    if (!multi.ok) expect(multi.reason).toMatch(/Multiple SQL statements/);
    expect(parseReadOnlySql('SELECT 1; DROP TABLE users', 'PostgreSQL').ok).toBe(false);
  });

  it('ignores semicolons and keywords inside strings and comments', () => {
    expect(parseReadOnlySql("SELECT 'a; DROP TABLE x' AS s -- ; delete\nFROM dbo.t", 'SQL Server').ok).toBe(true);
    expect(parseReadOnlySql('SELECT [update] FROM dbo.t /* insert */', 'SQL Server').ok).toBe(true);
  });

  it('refuses writes, SELECT INTO, EXEC and other statements', () => {
    expect(parseReadOnlySql('INSERT INTO t VALUES (1)', 'SQL Server').ok).toBe(false);
    expect(parseReadOnlySql('SELECT * INTO copy_t FROM dbo.t', 'SQL Server').ok).toBe(false);
    expect(parseReadOnlySql('WITH x AS (DELETE FROM t RETURNING *) SELECT * FROM x', 'PostgreSQL').ok).toBe(false);
    expect(parseReadOnlySql('EXEC sp_who', 'SQL Server').ok).toBe(false);
    expect(parseReadOnlySql('SELECT * FROM OPENROWSET(BULK \'c:\\x\', SINGLE_CLOB) AS r', 'SQL Server').ok).toBe(false);
    expect(parseReadOnlySql('SELECT 1 FROM t FOR UPDATE', 'MySQL').ok).toBe(false);
  });

  it('allows the REPLACE string function', () => {
    expect(parseReadOnlySql("SELECT REPLACE(name, 'a', 'b') FROM dbo.t", 'SQL Server').ok).toBe(true);
  });
});

describe('applyRowLimit — SQL Server', () => {
  it('adds TOP to a plain SELECT', () => {
    const result = limit('SELECT id, name FROM dbo.users', 'SQL Server');
    expect(result.strategy).toBe('top');
    expect(result.sql).toBe('SELECT TOP (501) id, name FROM dbo.users');
  });

  it('keeps ORDER BY working by adding TOP instead of wrapping', () => {
    const result = limit('SELECT DISTINCT name FROM dbo.users ORDER BY name DESC', 'SQL Server');
    expect(result.sql).toBe('SELECT DISTINCT TOP (501) name FROM dbo.users ORDER BY name DESC');
  });

  it('lowers an existing TOP and never raises it', () => {
    expect(limit('SELECT TOP 10 * FROM dbo.users', 'SQL Server').sql).toBe('SELECT TOP (10) * FROM dbo.users');
    expect(limit('SELECT TOP (5000) * FROM dbo.users', 'SQL Server').sql).toBe('SELECT TOP (501) * FROM dbo.users');
  });

  it('puts TOP on the main SELECT after a WITH list (CTE)', () => {
    const sql = 'WITH recent AS (SELECT TOP 5 id FROM dbo.orders ORDER BY id DESC) SELECT r.id FROM recent r ORDER BY r.id';
    const result = limit(sql, 'SQL Server');
    expect(result.sql).toBe(
      'WITH recent AS (SELECT TOP 5 id FROM dbo.orders ORDER BY id DESC) SELECT TOP (501) r.id FROM recent r ORDER BY r.id',
    );
  });

  it('wraps UNION with ORDER BY in a derived table and adds OFFSET 0 ROWS', () => {
    const result = limit('SELECT id FROM dbo.a UNION ALL SELECT id FROM dbo.b ORDER BY id', 'SQL Server');
    expect(result.strategy).toBe('wrap');
    expect(result.sql).toBe(
      'SELECT TOP (501) * FROM (\nSELECT id FROM dbo.a UNION ALL SELECT id FROM dbo.b ORDER BY id\nOFFSET 0 ROWS\n) AS appendo_limited',
    );
  });

  it('wraps a query that pages with OFFSET … FETCH', () => {
    const result = limit('SELECT id FROM dbo.a ORDER BY id OFFSET 10 ROWS FETCH NEXT 20 ROWS ONLY', 'SQL Server');
    expect(result.sql).toBe(
      'SELECT TOP (501) * FROM (\nSELECT id FROM dbo.a ORDER BY id OFFSET 10 ROWS FETCH NEXT 20 ROWS ONLY\n) AS appendo_limited',
    );
  });

  it('wraps TOP … PERCENT and TOP with a parameter', () => {
    expect(limit('SELECT TOP 10 PERCENT * FROM dbo.a ORDER BY id', 'SQL Server').strategy).toBe('wrap');
    expect(limit('SELECT TOP (?) * FROM dbo.a', 'SQL Server').strategy).toBe('wrap');
  });

  it('drops a trailing semicolon before limiting', () => {
    expect(limit('SELECT id FROM dbo.a;', 'SQL Server').sql).toBe('SELECT TOP (501) id FROM dbo.a');
  });
});

describe('applyRowLimit — PostgreSQL, MySQL, Oracle', () => {
  it('appends LIMIT after ORDER BY and CTEs', () => {
    expect(limit('SELECT id FROM public.a ORDER BY id', 'PostgreSQL').sql).toBe('SELECT id FROM public.a ORDER BY id\nLIMIT 501');
    expect(limit('WITH x AS (SELECT 1 AS n) SELECT n FROM x', 'MySQL').sql).toBe('WITH x AS (SELECT 1 AS n) SELECT n FROM x\nLIMIT 501');
  });

  it('wraps a query with its own LIMIT', () => {
    expect(limit('SELECT id FROM public.a LIMIT 10000', 'PostgreSQL').sql)
      .toBe('SELECT * FROM (\nSELECT id FROM public.a LIMIT 10000\n) AS appendo_limited LIMIT 501');
  });

  it('keeps a LIMIT inside a subquery out of the decision', () => {
    expect(limit('SELECT * FROM (SELECT id FROM public.a LIMIT 3) s', 'PostgreSQL').strategy).toBe('limit');
  });

  it('wraps Oracle queries with ROWNUM, keeping ORDER BY inside', () => {
    expect(limit('SELECT id FROM hr.emp ORDER BY id', 'Oracle').sql)
      .toBe('SELECT * FROM (\nSELECT id FROM hr.emp ORDER BY id\n) WHERE ROWNUM <= 501');
  });
});

describe('checkReferencedSchemas', () => {
  it('allows names in the allowed schemas and unqualified names', () => {
    const result = schemas('SELECT u.id, o.total FROM dbo.users u JOIN [dbo].[orders] AS o ON o.user_id = u.id, items', ['DBO']);
    expect(result).toEqual({ ok: true, schemas: ['dbo'] });
  });

  it('refuses a schema outside the list, in FROM, JOIN, comma lists and subqueries', () => {
    expect(schemas('SELECT * FROM sys.objects', ['dbo']).ok).toBe(false);
    expect(schemas('SELECT * FROM dbo.a JOIN hr.salaries s ON s.id = a.id', ['dbo']).ok).toBe(false);
    expect(schemas('SELECT * FROM dbo.a, hr.salaries', ['dbo']).ok).toBe(false);
    const nested = schemas('SELECT * FROM dbo.a WHERE id IN (SELECT id FROM hr.salaries)', ['dbo']);
    expect(nested.ok).toBe(false);
    if (!nested.ok) {
      expect(nested.error).toBe('schema_not_allowed');
      expect(nested.reason).toContain('hr');
    }
  });

  it('does not read column references or EXTRACT(… FROM …) as schemas', () => {
    expect(schemas('SELECT EXTRACT(YEAR FROM o.created_at) FROM public.orders o', ['public'], 'PostgreSQL').ok).toBe(true);
    expect(schemas('SELECT a.x FROM public.a WHERE a.x IS DISTINCT FROM a.y', ['public'], 'PostgreSQL').ok).toBe(true);
  });

  it('refuses another database and linked servers', () => {
    const other = schemas('SELECT * FROM OtherDb.dbo.users', ['dbo']);
    expect(other.ok).toBe(false);
    if (!other.ok) expect(other.error).toBe('cross_database_not_allowed');
    expect(schemas('SELECT * FROM AppEnd.dbo.users', ['dbo']).ok).toBe(true);
    expect(schemas('SELECT * FROM srv.AppEnd.dbo.users', ['dbo']).ok).toBe(false);
  });

  it('treats the database as the schema on MySQL', () => {
    expect(schemas('SELECT * FROM reporting.sales', ['reporting'], 'MySQL').ok).toBe(true);
    expect(schemas('SELECT * FROM mysql.user', ['reporting'], 'MySQL').ok).toBe(false);
  });
});
