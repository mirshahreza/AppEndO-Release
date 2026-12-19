import { describe, expect, it } from 'vitest';
import {
  listDataSourceObjectSummaries,
  resetDataSourceSchemaLookupCacheForTests,
} from '../dataSourceSchemaIntrospection';
import type { EdgeDbQueryFn } from '../../services/server-function.service';

describe('listDataSourceObjectSummaries', () => {
  it('limits concurrent field lookups and coalesces duplicate in-flight requests', async () => {
    resetDataSourceSchemaLookupCacheForTests();

    let inFlight = 0;
    let maxInFlight = 0;
    let tableListCalls = 0;

    const dbQuery = (async (sql: string) => {
      if (/FROM INFORMATION_SCHEMA\.TABLES/i.test(sql)) {
        tableListCalls += 1;
        return {
          data: [{ name: 't1' }, { name: 't2' }, { name: 't3' }, { name: 't4' }, { name: 't5' }],
          count: 5,
          source: { id: 'ds', name: 'n', type: 'SQL Server' },
        };
      }

      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => {
        setTimeout(resolve, 25);
      });
      inFlight -= 1;

      return {
        data: [{ name: 'id', data_type: 'int', is_nullable: 'NO', is_primary_key: 1 }],
        count: 1,
        source: { id: 'ds', name: 'n', type: 'SQL Server' },
      };
    }) as EdgeDbQueryFn;

    const context = { dataSourceId: 'ds' };
    const first = listDataSourceObjectSummaries(dbQuery, 'SQL Server', 'TABLE', context);
    const second = listDataSourceObjectSummaries(dbQuery, 'SQL Server', 'TABLE', context);

    const [summariesA, summariesB] = await Promise.all([first, second]);
    expect(summariesA).toEqual(summariesB);
    expect(summariesA).toHaveLength(5);
    expect(tableListCalls).toBe(1);
    expect(maxInFlight).toBeLessThanOrEqual(4);
  });
});