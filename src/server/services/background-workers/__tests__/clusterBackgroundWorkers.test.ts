import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EdgeDbQueryFn } from '../../server-function.service';
import {
  configureClusterBackgroundWorkers,
  getClusterBackgroundWorkersStatus,
  reconcileClusterBackgroundWorkers,
  resetClusterBackgroundWorkersForTests,
  type ClusterWorkerRuntime,
} from '../clusterBackgroundWorkers';
import type { HeldWorkerLeaderLock } from '../workerLeaderLock';

const runtime: ClusterWorkerRuntime = {
  settingsPath: '/tmp/settings.json',
  edgeDbQuery: vi.fn() as unknown as EdgeDbQueryFn,
  schedulerSettings: { tickIntervalSec: 30 },
};

const heldLock = (): HeldWorkerLeaderLock => ({
  provider: 'sqlserver',
  release: vi.fn(async () => undefined),
  onLost: vi.fn(),
});

afterEach(async () => {
  await resetClusterBackgroundWorkersForTests();
});

describe('clusterBackgroundWorkers', () => {
  it('does not start workers while the start gate is off', async () => {
    const startWorkers = vi.fn();
    const stopWorkers = vi.fn();
    const tryAcquireLock = vi.fn(async () => heldLock());

    configureClusterBackgroundWorkers(runtime, {
      startWorkers,
      stopWorkers,
      tryAcquireLock,
      isStartEnabled: () => false,
      pollMs: 60_000,
      retryMs: 60_000,
    });
    await reconcileClusterBackgroundWorkers();

    expect(startWorkers).not.toHaveBeenCalled();
    expect(tryAcquireLock).not.toHaveBeenCalled();
    expect(getClusterBackgroundWorkersStatus()).toMatchObject({
      running: false,
      leader: false,
      desiredEnabled: false,
    });
  });

  it('starts workers once the gate is on and the leader lock is acquired', async () => {
    const startWorkers = vi.fn();
    const stopWorkers = vi.fn();
    let enabled = false;
    const lock = heldLock();

    configureClusterBackgroundWorkers(runtime, {
      startWorkers,
      stopWorkers,
      tryAcquireLock: async () => lock,
      isStartEnabled: () => enabled,
      pollMs: 60_000,
      retryMs: 60_000,
    });
    await reconcileClusterBackgroundWorkers();
    expect(startWorkers).not.toHaveBeenCalled();

    enabled = true;
    await reconcileClusterBackgroundWorkers();

    expect(startWorkers).toHaveBeenCalledTimes(1);
    expect(getClusterBackgroundWorkersStatus()).toMatchObject({
      running: true,
      leader: true,
      desiredEnabled: true,
    });
  });

  it('does not start workers when the leader lock is held by another process, then starts after a retry succeeds', async () => {
    const startWorkers = vi.fn();
    const stopWorkers = vi.fn();
    const tryAcquireLock = vi.fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(heldLock());

    configureClusterBackgroundWorkers(runtime, {
      startWorkers,
      stopWorkers,
      tryAcquireLock,
      isStartEnabled: () => true,
      pollMs: 60_000,
      retryMs: 60_000,
    });
    await reconcileClusterBackgroundWorkers();
    expect(startWorkers).not.toHaveBeenCalled();
    expect(getClusterBackgroundWorkersStatus().running).toBe(false);

    await reconcileClusterBackgroundWorkers();
    expect(startWorkers).toHaveBeenCalledTimes(1);
    expect(tryAcquireLock).toHaveBeenCalledTimes(2);
  });

  it('stops running workers and releases the lock when the gate turns off', async () => {
    const startWorkers = vi.fn();
    const stopWorkers = vi.fn();
    const lock = heldLock();
    let enabled = true;

    configureClusterBackgroundWorkers(runtime, {
      startWorkers,
      stopWorkers,
      tryAcquireLock: async () => lock,
      isStartEnabled: () => enabled,
      pollMs: 60_000,
      retryMs: 60_000,
    });
    await reconcileClusterBackgroundWorkers();
    expect(startWorkers).toHaveBeenCalledTimes(1);

    enabled = false;
    await reconcileClusterBackgroundWorkers();

    expect(stopWorkers).toHaveBeenCalledTimes(1);
    expect(lock.release).toHaveBeenCalledTimes(1);
    expect(getClusterBackgroundWorkersStatus()).toMatchObject({
      running: false,
      leader: false,
      desiredEnabled: false,
    });
  });
});
