import { describe, expect, it, vi } from 'vitest';
import type { ControlPlaneDatabaseSettings } from '../../../db/controlPlaneDatabase';
import {
  interpretMysqlGetLock,
  interpretPgTryAdvisoryLock,
  interpretSqlServerAppLockResult,
  tryAcquireWorkerLeaderLock,
  WORKER_LEADER_LOCK_RESOURCE,
  WORKER_LEADER_PG_LOCK_KEYS,
} from '../workerLeaderLock';

describe('workerLeaderLock result interpretation', () => {
  it('accepts SQL Server success codes 0 and 1 and rejects timeouts and failures', () => {
    expect(interpretSqlServerAppLockResult(0)).toBe(true);
    expect(interpretSqlServerAppLockResult(1)).toBe(true);
    expect(interpretSqlServerAppLockResult('0')).toBe(true);
    expect(interpretSqlServerAppLockResult(-1)).toBe(false);
    expect(interpretSqlServerAppLockResult(-2)).toBe(false);
    expect(interpretSqlServerAppLockResult(-3)).toBe(false);
  });

  it('accepts Postgres boolean and driver-coerced truthy values', () => {
    expect(interpretPgTryAdvisoryLock(true)).toBe(true);
    expect(interpretPgTryAdvisoryLock('t')).toBe(true);
    expect(interpretPgTryAdvisoryLock(false)).toBe(false);
    expect(interpretPgTryAdvisoryLock(0)).toBe(false);
  });

  it('accepts MySQL GET_LOCK 1 only', () => {
    expect(interpretMysqlGetLock(1)).toBe(true);
    expect(interpretMysqlGetLock(0)).toBe(false);
    expect(interpretMysqlGetLock(null)).toBe(false);
  });

  it('uses a stable lock resource and advisory key pair', () => {
    expect(WORKER_LEADER_LOCK_RESOURCE).toBe('appendo-background-workers');
    expect(WORKER_LEADER_PG_LOCK_KEYS.classId).toBe(0x4150_454e);
    expect(WORKER_LEADER_PG_LOCK_KEYS.objectId).toBe(0x574b_5253);
  });
});

describe('tryAcquireWorkerLeaderLock', () => {
  const settings = (provider: ControlPlaneDatabaseSettings['provider']): ControlPlaneDatabaseSettings => ({
    provider,
    url: 'sqlserver://example/db',
  });

  it('uses the SQL Server connector and returns null when the lock is busy', async () => {
    const acquireSqlServer = vi.fn(async () => null);
    const held = await tryAcquireWorkerLeaderLock(settings('sqlserver'), { acquireSqlServer });
    expect(held).toBeNull();
    expect(acquireSqlServer).toHaveBeenCalledTimes(1);
  });

  it('returns the held SQL Server lock when the connector acquires it', async () => {
    const release = vi.fn(async () => undefined);
    const held = await tryAcquireWorkerLeaderLock(settings('sqlserver'), {
      acquireSqlServer: async () => ({
        provider: 'sqlserver',
        release,
        onLost: () => undefined,
      }),
    });
    expect(held?.provider).toBe('sqlserver');
    await held?.release();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('uses the Postgres connector', async () => {
    const acquirePostgres = vi.fn(async () => null);
    await tryAcquireWorkerLeaderLock({ ...settings('postgresql'), url: 'postgresql://localhost/db' }, {
      acquirePostgres,
    });
    expect(acquirePostgres).toHaveBeenCalledTimes(1);
  });

  it('returns a no-op held lock for sqlite so single-process local dev still runs workers', async () => {
    const held = await tryAcquireWorkerLeaderLock({
      provider: 'sqlite',
      url: 'file:./dev.db',
    });
    expect(held?.provider).toBe('sqlite');
    await held?.release();
  });
});
