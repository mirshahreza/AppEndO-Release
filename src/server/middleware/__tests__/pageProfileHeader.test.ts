import { describe, expect, it } from 'vitest';
import { buildPerfHeaderValue } from '../pageProfile.middleware';
import type { RequestPerfStore } from '../../domain/perf/requestPerfAls';

const store = (queries: RequestPerfStore['queries']): RequestPerfStore => ({
  dbMs: 12,
  queryCount: queries.length,
  queries,
});

describe('buildPerfHeaderValue', () => {
  it('omits SQL text so the header stays under 1 KB', () => {
    const queries = Array.from({ length: 40 }, (_, index) => ({
      ms: index,
      sql: `SELECT * FROM dbo.vertical_members WHERE id = ${index} AND note = '${'x'.repeat(200)}'`,
      source: 'edge',
      rowCount: 1,
    }));
    const header = buildPerfHeaderValue(store(queries), 80);
    expect(header.length).toBeLessThan(1000);
    expect(decodeURIComponent(header)).not.toContain('SELECT * FROM');
    expect(decodeURIComponent(header)).toContain('"dbQueries":40');
  });
});
