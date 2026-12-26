import { logger } from '../../../core/logging/Logger';
import { readControlPlaneDatabaseSettings } from '../../db/controlPlaneDatabase';
import { startOpsDashboardCountRefresh, stopOpsDashboardCountRefresh } from '../../domain/platform-ops-dashboards/opsDashboardCountStore';
import { startVerticalGeoAncestorChecksumRefresh, stopVerticalGeoAncestorChecksumRefresh } from '../../verticals/serverVerticalImportBridge';
import {
  startWorkflowEngineWorker,
  stopWorkflowEngineWorker,
} from '../../domain/workflow/engine/workflowEngineWorker';
import { startBackgroundAgentSweep, stopBackgroundAgentSweep } from '../ai/backgroundAgentSweep';
import { startAgentWatch, stopAgentWatch } from '../ai/agentWatch';
import { startScheduledActionRunner, stopScheduledActionRunner } from '../ai/scheduledActionRunner';
import { startFeedbackNeedsInfoSweep, stopFeedbackNeedsInfoSweep } from '../feedback/feedbackNeedsInfoSweep';
import { startJobWorker, stopJobWorker } from '../jobs/jobWorker.service';
import { startChatRetentionSweep, stopChatRetentionSweep } from '../ai/chatRetentionSweep';
import { startLogRetentionSweep, stopLogRetentionSweep } from '../logRetentionSweep';
import { startPackageUpdateSweep, stopPackageUpdateSweep } from '../package-updates/packageUpdateSweep';
import { startAiUsageRetentionSweep, stopAiUsageRetentionSweep } from '../ai/aiUsageRetentionSweep';
import { SchedulerService, startSchedulerTicker, stopSchedulerTicker } from '../scheduler/scheduler.service';
import { DataSourcesService } from '../data-sources.service';
import type { EdgeDbQueryFn } from '../server-function.service';
import { isBackgroundWorkersStartEnabled } from './workerStartGate';
import {
  tryAcquireWorkerLeaderLock,
  type HeldWorkerLeaderLock,
  type WorkerLeaderLockConnectors,
} from './workerLeaderLock';

/** Fields the coordinator needs from the full server runtime. Kept local to avoid a bootstrap import cycle. */
export type ClusterWorkerRuntime = {
  settingsPath: string;
  edgeDbQuery: EdgeDbQueryFn;
  schedulerSettings: { tickIntervalSec: number };
};

export const WORKER_LEADER_RETRY_MS = 5_000;
export const WORKER_GATE_POLL_MS = 1_000;

export type ClusterWorkerHooks = {
  startWorkers: (runtime: ClusterWorkerRuntime) => void;
  stopWorkers: () => void;
  tryAcquireLock: (runtime: ClusterWorkerRuntime) => Promise<HeldWorkerLeaderLock | null>;
  isStartEnabled?: () => boolean;
  retryMs?: number;
  pollMs?: number;
};

type ClusterWorkersState = {
  runtime: ClusterWorkerRuntime | null;
  hooks: ClusterWorkerHooks;
  running: boolean;
  leader: boolean;
  desiredEnabled: boolean;
  lock: HeldWorkerLeaderLock | null;
  retryTimer: ReturnType<typeof setTimeout> | null;
  pollTimer: ReturnType<typeof setInterval> | null;
  starting: boolean;
};

const defaultStartWorkers = (runtime: ClusterWorkerRuntime): void => {
  startJobWorker({
    edgeDbQuery: runtime.edgeDbQuery,
    dataSourcesService: new DataSourcesService({
      settingsPath: runtime.settingsPath,
      edgeDbQuery: runtime.edgeDbQuery,
    }),
  });
  const schedulerService = new SchedulerService({ settingsPath: runtime.settingsPath });
  startSchedulerTicker(schedulerService, runtime.schedulerSettings.tickIntervalSec);
  startOpsDashboardCountRefresh();
  startVerticalGeoAncestorChecksumRefresh();
  startWorkflowEngineWorker();
  startFeedbackNeedsInfoSweep(runtime.settingsPath);
  startChatRetentionSweep();
  startAiUsageRetentionSweep();
  startLogRetentionSweep();
  startPackageUpdateSweep();
  startBackgroundAgentSweep();
  startScheduledActionRunner();
  startAgentWatch();
};

const defaultStopWorkers = (): void => {
  stopJobWorker();
  stopSchedulerTicker();
  stopOpsDashboardCountRefresh();
  stopVerticalGeoAncestorChecksumRefresh();
  stopWorkflowEngineWorker();
  stopFeedbackNeedsInfoSweep();
  stopChatRetentionSweep();
  stopAiUsageRetentionSweep();
  stopLogRetentionSweep();
  stopPackageUpdateSweep();
  stopBackgroundAgentSweep();
  stopScheduledActionRunner();
  stopAgentWatch();
};

const defaultTryAcquireLock = async (
  runtime: ClusterWorkerRuntime,
  connectors?: WorkerLeaderLockConnectors,
): Promise<HeldWorkerLeaderLock | null> => {
  const settings = readControlPlaneDatabaseSettings(runtime.settingsPath);
  return tryAcquireWorkerLeaderLock(settings, connectors);
};

const state: ClusterWorkersState = {
  runtime: null,
  hooks: {
    startWorkers: defaultStartWorkers,
    stopWorkers: defaultStopWorkers,
    tryAcquireLock: defaultTryAcquireLock,
  },
  running: false,
  leader: false,
  desiredEnabled: false,
  lock: null,
  retryTimer: null,
  pollTimer: null,
  starting: false,
};

const clearRetryTimer = (): void => {
  if (state.retryTimer) {
    clearTimeout(state.retryTimer);
    state.retryTimer = null;
  }
};

const stopPolling = (): void => {
  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }
};

const isStartEnabled = (): boolean => (
  (state.hooks.isStartEnabled ?? isBackgroundWorkersStartEnabled)()
);

const releaseLock = async (): Promise<void> => {
  const held = state.lock;
  state.lock = null;
  state.leader = false;
  if (held) {
    await held.release().catch(() => undefined);
  }
};

const stopRunningWorkers = async (reason: string): Promise<void> => {
  clearRetryTimer();
  if (state.running) {
    state.hooks.stopWorkers();
    state.running = false;
    logger.info('BackgroundWorkers', `Cluster background workers stopped (${reason}).`);
  }
  await releaseLock();
};

const scheduleRetry = (): void => {
  clearRetryTimer();
  if (!state.desiredEnabled || state.running || state.starting) {
    return;
  }
  const retryMs = state.hooks.retryMs ?? WORKER_LEADER_RETRY_MS;
  state.retryTimer = setTimeout(() => {
    state.retryTimer = null;
    void reconcileClusterBackgroundWorkers();
  }, retryMs);
  state.retryTimer.unref?.();
};

const becomeLeaderAndStart = async (): Promise<void> => {
  if (!state.runtime || state.running || state.starting) {
    return;
  }
  state.starting = true;
  try {
    const lock = await state.hooks.tryAcquireLock(state.runtime);
    if (!lock) {
      logger.info('BackgroundWorkers', 'Waiting to become the background-worker leader — another process holds the lock.');
      scheduleRetry();
      return;
    }
    if (!state.desiredEnabled) {
      await lock.release().catch(() => undefined);
      return;
    }
    state.lock = lock;
    state.leader = true;
    lock.onLost(() => {
      logger.warn('BackgroundWorkers', 'Background-worker leader lock was lost; stopping workers and retrying.');
      void (async () => {
        state.lock = null;
        state.leader = false;
        await stopRunningWorkers('leader lock lost');
        scheduleRetry();
      })();
    });
    state.hooks.startWorkers(state.runtime);
    state.running = true;
    logger.info('BackgroundWorkers', `Cluster background workers started (leader lock: ${lock.provider}).`);
  } finally {
    state.starting = false;
  }
};

export const reconcileClusterBackgroundWorkers = async (): Promise<void> => {
  if (!state.runtime) {
    return;
  }

  const enabled = isStartEnabled();
  state.desiredEnabled = enabled;

  if (!enabled) {
    await stopRunningWorkers('disabled by flag or env');
    return;
  }

  if (state.running) {
    return;
  }

  await becomeLeaderAndStart();
};

const ensurePoller = (): void => {
  if (state.pollTimer) {
    return;
  }
  const pollMs = state.hooks.pollMs ?? WORKER_GATE_POLL_MS;
  state.pollTimer = setInterval(() => {
    const enabled = isStartEnabled();
    if (enabled === state.desiredEnabled && (enabled === state.running || (!enabled && !state.running))) {
      if (enabled && !state.running && !state.starting && !state.retryTimer) {
        void reconcileClusterBackgroundWorkers();
      }
      return;
    }
    void reconcileClusterBackgroundWorkers();
  }, pollMs);
  state.pollTimer.unref?.();
};

export type ClusterBackgroundWorkersStatus = {
  configured: boolean;
  desiredEnabled: boolean;
  leader: boolean;
  running: boolean;
};

export const getClusterBackgroundWorkersStatus = (): ClusterBackgroundWorkersStatus => ({
  configured: state.runtime !== null,
  desiredEnabled: state.desiredEnabled,
  leader: state.leader,
  running: state.running,
});

/**
 * Remember how to start this process's cluster-wide workers and begin watching
 * the disable flag. Workers start only when the flag/env allows it and this
 * process holds the database leader lock.
 */
export const configureClusterBackgroundWorkers = (
  runtime: ClusterWorkerRuntime,
  hooks?: Partial<ClusterWorkerHooks>,
): void => {
  state.runtime = runtime;
  state.hooks = {
    startWorkers: hooks?.startWorkers ?? defaultStartWorkers,
    stopWorkers: hooks?.stopWorkers ?? defaultStopWorkers,
    tryAcquireLock: hooks?.tryAcquireLock ?? defaultTryAcquireLock,
    isStartEnabled: hooks?.isStartEnabled,
    retryMs: hooks?.retryMs,
    pollMs: hooks?.pollMs,
  };
  state.desiredEnabled = isStartEnabled();
  ensurePoller();
};

export const startClusterBackgroundWorkersIfAllowed = (): void => {
  void reconcileClusterBackgroundWorkers();
};

/** Stop workers, drop the leader lock, and cancel timers. Used on process shutdown and in tests. */
export const stopClusterBackgroundWorkers = async (): Promise<void> => {
  stopPolling();
  clearRetryTimer();
  await stopRunningWorkers('shutdown');
};

/** Test helper: clear module state after stopClusterBackgroundWorkers. */
export const resetClusterBackgroundWorkersForTests = async (): Promise<void> => {
  await stopClusterBackgroundWorkers();
  state.runtime = null;
  state.hooks = {
    startWorkers: defaultStartWorkers,
    stopWorkers: defaultStopWorkers,
    tryAcquireLock: defaultTryAcquireLock,
  };
  state.desiredEnabled = false;
  state.starting = false;
};
