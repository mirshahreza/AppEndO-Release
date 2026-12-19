import { describe, expect, it } from 'vitest';
import { rewriteInListsToOpenJson } from '../mssqlPlanCache';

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
