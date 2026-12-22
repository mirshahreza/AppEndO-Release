import { describe, expect, it } from 'vitest';
import { appendoSequelizeProfilerOptions } from '../sequelizeQueryLogger';
import { createRequestPerfStore, requestPerfAls } from '../requestPerfAls';

describe('sequelize query profiler', () => {
  it('skips recording when no request profile is active', () => {
    const { logging, benchmark } = appendoSequelizeProfilerOptions('control-plane');
    expect(benchmark).toBe(true);
    expect(typeof logging).toBe('function');
    if (typeof logging === 'function') logging('select 1', 12);
  });

  it('records timing only inside an active request profile', () => {
    const { logging } = appendoSequelizeProfilerOptions('edge:ds');
    const store = createRequestPerfStore();
    if (typeof logging !== 'function') throw new Error('profiler logging missing');
    requestPerfAls.run(store, () => {
      logging('select 1', 12);
    });
    expect(store.queryCount).toBe(1);
    expect(store.dbMs).toBe(12);
    expect(store.queries[0]?.source).toBe('edge:ds');
  });
});
