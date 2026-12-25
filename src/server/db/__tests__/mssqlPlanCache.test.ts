import { Sequelize } from 'sequelize';
import { TYPES } from 'tedious';
import { describe, expect, it } from 'vitest';
import { installMssqlPlanCacheGuards, rewriteInListsToOpenJson } from '../mssqlPlanCache';

describe('rewriteInListsToOpenJson', () => {
  it('replaces an array IN list with one OPENJSON bind', () => {
    const rewritten = rewriteInListsToOpenJson(
      'SELECT id FROM dbo.vertical_members WHERE id IN (:memberIds)',
      { memberIds: [10, 20, 30] },
    );
    expect(rewritten.sql).toContain('OPENJSON($memberIdsJson)');
    expect(rewritten.sql).not.toContain(':memberIds');
    expect(rewritten.bind.memberIdsJson).toBe('[10,20,30]');
    expect(rewritten.replacements.memberIds).toBeUndefined();
  });

  it('collapses a variable placeholder list into one parameter', () => {
    const rewritten = rewriteInListsToOpenJson(
      'SELECT id FROM dbo.vertical_members WHERE id IN (:id0, :id1, :id2)',
      { id0: 'a', id1: 'bb', id2: 'ccc' },
    );
    expect(rewritten.sql).toContain('NVARCHAR(4000)');
    expect(rewritten.sql).toContain('OPENJSON($id0Json)');
    expect(rewritten.bind.id0Json).toBe('["a","bb","ccc"]');
    expect(rewritten.replacements).toEqual({});
  });

  it('leaves a scalar comparison alone', () => {
    const rewritten = rewriteInListsToOpenJson(
      'SELECT id FROM dbo.vertical_members WHERE code = :code',
      { code: 'abc' },
    );
    expect(rewritten.sql).toContain(':code');
    expect(rewritten.bind).toEqual({});
  });

  it('keeps leftover scalar placeholders after collapsing a multi-bind IN list', () => {
    const rewritten = rewriteInListsToOpenJson(
      `SELECT id FROM dbo.vertical_members
       WHERE membership_status_code IN (:activeStatusCode, :pendingLocalStatusCode)
         AND institute_id = :instituteId`,
      {
        activeStatusCode: 'a',
        pendingLocalStatusCode: 'b',
        instituteId: 42,
      },
    );
    expect(rewritten.sql).toContain('OPENJSON($activeStatusCodeJson)');
    expect(rewritten.replacements.instituteId).toBe(42);
    expect(rewritten.bind.activeStatusCodeJson).toBe('["a","b"]');
  });
});

describe('Sequelize string parameters (#326)', () => {
  type ParamType = { type: { declaration: (parameter: object) => string }; typeOptions: object };
  const sequelize = new Sequelize({ dialect: 'mssql', logging: false });
  installMssqlPlanCacheGuards(sequelize);
  const { Query } = (sequelize as unknown as {
    dialect: { Query: { prototype: { getSQLTypeFromJsType: (value: unknown, types: unknown) => ParamType } } };
  }).dialect;
  const declare = (value: unknown): string => {
    const { type, typeOptions } = Query.prototype.getSQLTypeFromJsType(value, TYPES);
    return type.declaration({ ...typeOptions, value });
  };

  it('declares every short string, and null, with one length', () => {
    expect(['', 'a', 'a longer value', 'x'.repeat(4000), null].map(declare)).toEqual(Array(5).fill('nvarchar(4000)'));
  });

  it('keeps long strings at MAX and leaves the other types alone', () => {
    expect(declare('x'.repeat(4001))).toBe('nvarchar(max)');
    expect(declare(5)).toBe('int');
    expect(declare(true)).toBe('bit');
  });
});
