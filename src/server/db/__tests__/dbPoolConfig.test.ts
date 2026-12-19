import { afterEach, describe, expect, it } from 'vitest';
import {
  resetDbPoolOverridesForTests,
  resolveControlPlanePoolLimits,
  resolveEdgePoolLimits,
  setDbPoolOverrides,
} from '../dbPoolConfig';

const ENV_KEYS = [
  'APPENDO_EDGE_POOL_MIN',
  'APPENDO_EDGE_POOL_IDLE_MS',
  'APPENDO_MSSQL_POOL_MIN',
  'APPENDO_MSSQL_POOL_IDLE_MS',
] as const;

describe('db pool limits', () => {
  const previous = new Map<string, string | undefined>();

  afterEach(() => {
    resetDbPoolOverridesForTests();
    for (const key of ENV_KEYS) {
      const value = previous.get(key);
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    previous.clear();
  });

  it('keeps at least 4 connections warm for 5 minutes unless settings or env override', () => {
    for (const key of ENV_KEYS) {
      previous.set(key, process.env[key]);
      delete process.env[key];
    }

    expect(resolveEdgePoolLimits().min).toBe(4);
    expect(resolveEdgePoolLimits().idle).toBe(5 * 60 * 1000);
    expect(resolveControlPlanePoolLimits().min).toBe(4);
    expect(resolveControlPlanePoolLimits().idle).toBe(5 * 60 * 1000);

    process.env.APPENDO_MSSQL_POOL_MIN = '5';
    process.env.APPENDO_MSSQL_POOL_IDLE_MS = '600000';
    expect(resolveControlPlanePoolLimits().min).toBe(5);
    expect(resolveControlPlanePoolLimits().idle).toBe(600_000);

    setDbPoolOverrides({ mssqlPoolMin: 8, mssqlPoolIdleMs: 120_000 });
    expect(resolveControlPlanePoolLimits().min).toBe(8);
    expect(resolveControlPlanePoolLimits().idle).toBe(120_000);
  });
});
