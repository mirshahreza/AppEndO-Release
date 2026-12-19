import { describe, expect, it } from 'vitest';
import { sqlIdInList, sqlIdListJson } from '../sqlIdList';

describe('sqlIdInList', () => {
  it('uses one OPENJSON parameter on SQL Server', () => {
    const bound = sqlIdInList('mssql', 'mi.member_id', [3, 3, 9], { paramName: 'memberIdsJson', numeric: true });
    expect(bound.predicateSql).toContain('OPENJSON(:memberIdsJson)');
    expect(bound.predicateSql).not.toContain('@P1');
    expect(bound.replacements.memberIdsJson).toBe(sqlIdListJson([3, 9]));
  });
});
