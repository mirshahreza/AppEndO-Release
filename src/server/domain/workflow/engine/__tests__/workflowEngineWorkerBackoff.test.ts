import { describe, expect, it } from 'vitest';
import { engineTickHasWork, engineWorkerBackoffMs } from '../workflowEngineWorker';
import type { EngineWorkerTickSummary } from '../workflowEngineWorker';

const idleSummary = (): EngineWorkerTickSummary => ({
  nodesClaimed: 0,
  nodeDispatchErrors: 0,
  recovery: { scanned: 0, safeReplayScheduled: 0, unknownFailed: 0, staleReclaimed: 0, skipped: 0 },
  dueTimers: {
    timerWaitsScanned: 0,
    timerWaitsCompleted: 0,
    timerWaitsSkipped: 0,
    eventTimeoutsScanned: 0,
    eventTimeoutsCompleted: 0,
    eventTimeoutsSkipped: 0,
  },
  subflows: { scanned: 0, satisfiedParents: 0, failedParents: 0, skipped: 0 },
  escalations: { workItemsScanned: 0, stepsExecuted: 0, stepsSkipped: 0 },
  eventRecheck: { scanned: 0, correlated: 0, stillUnmatched: 0, skipped: 0 },
  notificationDigests: { usersDue: 0, usersSent: 0, itemsSent: 0, sendErrors: 0 },
});

describe('workflow engine poll backoff', () => {
  it('polls again within a second when the tick did work', () => {
    expect(engineWorkerBackoffMs(5000, true, 4)).toBe(1000);
  });

  it('starts idle polls at 5s and doubles until 60s', () => {
    expect(engineWorkerBackoffMs(5000, false, 1)).toBe(5000);
    expect(engineWorkerBackoffMs(5000, false, 2)).toBe(10000);
    expect(engineWorkerBackoffMs(5000, false, 3)).toBe(20000);
    expect(engineWorkerBackoffMs(5000, false, 4)).toBe(40000);
    expect(engineWorkerBackoffMs(5000, false, 8)).toBe(60000);
  });

  it('treats a claimed node as work and an empty scan as idle', () => {
    expect(engineTickHasWork({ ...idleSummary(), nodesClaimed: 1 })).toBe(true);
    expect(engineTickHasWork(idleSummary())).toBe(false);
  });
});
