import { describe, expect, it } from 'vitest';
import { dedupeProfileApiCalls } from '../dedupeProfileApiCalls';
import type { PageLoadProfileApiCall } from '../types';

const call = (patch: Partial<PageLoadProfileApiCall>): PageLoadProfileApiCall => ({
  path: '/api/vertical-product/member-directory',
  durationMs: 40,
  requestId: null,
  server: null,
  startedAtMs: 1000,
  finishedAtMs: 1040,
  ...patch,
});

describe('dedupeProfileApiCalls', () => {
  it('collapses a resource-timing copy within 50 ms and keeps the server payload', () => {
    const server = {
      totalMs: 40,
      dbMs: 20,
      dbQueries: 1,
      queries: [],
      applicationMs: 20,
      sections: {
        database: { totalMs: 20, queryCount: 1, queries: [] },
        application: { totalMs: 20 },
      },
    };
    const merged = dedupeProfileApiCalls([
      call({ startedAtMs: 1000, finishedAtMs: 1040 }),
      call({ startedAtMs: 1012, finishedAtMs: 1055, server }),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.server).toBe(server);
  });

  it('keeps calls that start more than 50 ms apart', () => {
    const merged = dedupeProfileApiCalls([
      call({ startedAtMs: 1000, finishedAtMs: 1100 }),
      call({ startedAtMs: 1200, finishedAtMs: 1300 }),
    ]);
    expect(merged).toHaveLength(2);
  });
});
