import { afterEach, describe, expect, it } from 'vitest';
import {
  resetDbPoolOverridesForTests,
  resolveControlPlaneMssqlTimeouts,
  resolveControlPlanePoolLimits,
  resolveEdgePoolLimits,
  setDbPoolOverrides,
} from '../dbPoolConfig';

const ENV_KEYS = [
  'APPENDO_EDGE_POOL_MIN',
  'APPENDO_EDGE_POOL_IDLE_MS',
  'APPENDO_EDGE_POOL_ACQUIRE_MS',
  'APPENDO_MSSQL_POOL_MIN',
  'APPENDO_MSSQL_POOL_IDLE_MS',
  'APPENDO_MSSQL_POOL_ACQUIRE_MS',
  'APPENDO_MSSQL_REQUEST_TIMEOUT_MS',
  'APPENDO_POOL_EVICT_MS',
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

  it('drops idle sockets instead of pinning them, and still honors settings or env', () => {
    for (const key of ENV_KEYS) {
      previous.set(key, process.env[key]);
      delete process.env[key];
    }

    expect(resolveEdgePoolLimits()).toMatchObject({ min: 0, idle: 30_000, acquire: 20_000, evict: 5_000 });
    expect(resolveControlPlanePoolLimits()).toMatchObject({ min: 0, idle: 30_000, acquire: 20_000, evict: 5_000 });
    expect(resolveControlPlaneMssqlTimeouts()).toEqual({ connectTimeout: 60_000, requestTimeout: 20_000 });

    process.env.APPENDO_MSSQL_POOL_MIN = '0';
    process.env.APPENDO_MSSQL_POOL_IDLE_MS = '600000';
    process.env.APPENDO_MSSQL_REQUEST_TIMEOUT_MS = '45000';
    expect(resolveControlPlanePoolLimits().min).toBe(0);
    expect(resolveControlPlanePoolLimits().idle).toBe(600_000);
    expect(resolveControlPlaneMssqlTimeouts().requestTimeout).toBe(45_000);

    process.env.APPENDO_MSSQL_POOL_MIN = '5';
    expect(resolveControlPlanePoolLimits().min).toBe(5);

    setDbPoolOverrides({ mssqlPoolMin: 8, mssqlPoolIdleMs: 120_000 });
    expect(resolveControlPlanePoolLimits().min).toBe(8);
    expect(resolveControlPlanePoolLimits().idle).toBe(120_000);
  });
});
