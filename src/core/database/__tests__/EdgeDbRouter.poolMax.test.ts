import { describe, expect, it } from 'vitest';
import { resolveSqlServerRouterPoolMax, type StoredDataSource } from '../EdgeDbRouter';

const baseSource = (): StoredDataSource => ({
  id: 'ds1',
  name: 'default',
  type: 'SQL Server',
  host: 'localhost',
  port: 1433,
  status: 'connected',
  isDefault: true,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

describe('resolveSqlServerRouterPoolMax', () => {
  it('uses at least four connections when pooling is disabled', () => {
    expect(resolveSqlServerRouterPoolMax({ ...baseSource(), pooling: false })).toBe(4);
  });

  it('uses configured edge pool max when pooling is enabled', () => {
    const prev = process.env.APPENDO_EDGE_POOL_MAX;
    process.env.APPENDO_EDGE_POOL_MAX = '16';
    try {
      expect(resolveSqlServerRouterPoolMax({ ...baseSource(), pooling: true })).toBe(16);
    } finally {
      if (prev === undefined) {
        delete process.env.APPENDO_EDGE_POOL_MAX;
      } else {
        process.env.APPENDO_EDGE_POOL_MAX = prev;
      }
    }
  });
});