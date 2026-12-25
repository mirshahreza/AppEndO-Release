import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  list: vi.fn(async (): Promise<number[]> => []),
  probe: vi.fn(async () => false),
  nextRetry: vi.fn(async (): Promise<Date | null> => null),
  nextWait: vi.fn(async (): Promise<Date | null> => null),
  dispatch: vi.fn(async (_input: { nodeInstanceId: number }) => ({ status: 'DISPATCHED' })),
  timers: vi.fn(async () => ({ timerWaitsCompleted: 0, eventTimeoutsCompleted: 0 })),
}));
vi.mock('../../workflowNodeInstanceRepository', () => ({
  listClaimableNodeInstanceIds: m.list,
  hasClaimableNodeInstance: m.probe,
  findNextRetryAt: m.nextRetry,
}));
vi.mock('../../workflowWaitRepository', () => ({ findNextWaitDueAt: m.nextWait }));
vi.mock('../dispatchService', () => ({ dispatchNode: m.dispatch }));
vi.mock('../recoveryService', () => ({ scanAndRecoverExpiredLeases: async () => ({ safeReplayScheduled: 0, staleReclaimed: 0 }) }));
vi.mock('../dueTimerScannerService', () => ({ scanAndCompleteDueTimers: m.timers }));
vi.mock('../subflowContinuationService', () => ({ scanAndApplySubflowResults: async () => ({ satisfiedParents: 0, failedParents: 0 }) }));
vi.mock('../workItemEscalationService', () => ({ scanAndRunDueEscalations: async () => ({ stepsExecuted: 0 }) }));
vi.mock('../eventCorrelationService', () => ({ scanAndRecheckUnmatchedEvents: async () => ({ correlated: 0 }) }));
vi.mock('../../../../services/notifications/notificationDigestScanner', () => ({
  scanAndSendDueNotificationDigests: async () => ({ usersSent: 0, itemsSent: 0 }),
}));

import { signalEngineWork } from '../engineWakeSignal';
import { runOneEngineWorkerTick, startWorkflowEngineWorker, stopWorkflowEngineWorker } from '../workflowEngineWorker';

const ticks = () => m.timers.mock.calls.length;

describe('workflow engine worker wake (#326)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // no jitter
    for (const mock of Object.values(m)) mock.mockClear();
    m.list.mockImplementation(async () => []);
    m.probe.mockImplementation(async () => false);
    m.nextRetry.mockImplementation(async () => null);
    m.nextWait.mockImplementation(async () => null);
    m.dispatch.mockImplementation(async () => ({ status: 'DISPATCHED' }));
    m.timers.mockImplementation(async () => ({ timerWaitsCompleted: 0, eventTimeoutsCompleted: 0 }));
  });

  afterEach(() => {
    stopWorkflowEngineWorker();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Idle long enough for the 60 s backoff. */
  const reachDeepIdle = async () => {
    startWorkflowEngineWorker();
    await vi.advanceTimersByTimeAsync(80_000);
  };

  it('runs at once when signalled during a long idle sleep', async () => {
    await reachDeepIdle();
    const before = ticks();
    signalEngineWork();
    await vi.advanceTimersByTimeAsync(1);
    expect(ticks()).toBe(before + 1);
  });

  it('keeps a signal that arrives while a tick runs, and never runs two chains', async () => {
    let release = () => {};
    m.timers.mockImplementationOnce(() => new Promise((resolve) => {
      release = () => resolve({ timerWaitsCompleted: 0, eventTimeoutsCompleted: 0 });
    }));
    startWorkflowEngineWorker();
    await vi.advanceTimersByTimeAsync(0);
    expect(ticks()).toBe(1);
    signalEngineWork();
    signalEngineWork();
    await vi.advanceTimersByTimeAsync(1000);
    expect(ticks()).toBe(1);
    release();
    await vi.advanceTimersByTimeAsync(1);
    expect(ticks()).toBe(2);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('signals after the commit only', async () => {
    await reachDeepIdle();
    const before = ticks();
    const hooks: Array<() => void> = [];
    signalEngineWork({ afterCommit: (fn: () => void) => { hooks.push(fn); } } as never);
    await vi.advanceTimersByTimeAsync(10);
    expect(ticks()).toBe(before);
    hooks.forEach((fn) => fn());
    await vi.advanceTimersByTimeAsync(1);
    expect(ticks()).toBe(before + 1);
  });

  it('finds work another process made READY within one probe step', async () => {
    await reachDeepIdle();
    const before = ticks();
    m.probe.mockImplementation(async () => true);
    await vi.advanceTimersByTimeAsync(5_001);
    expect(ticks()).toBeGreaterThan(before);
  });

  it('sleeps no longer than the next due time', async () => {
    startWorkflowEngineWorker();
    m.nextWait.mockImplementation(async () => new Date(Date.now() + 1_200));
    await vi.advanceTimersByTimeAsync(0);
    expect(ticks()).toBe(1);
    await vi.advanceTimersByTimeAsync(1_201);
    expect(ticks()).toBe(2);
  });

  it('dispatches a chain of steps in one tick', async () => {
    let step = 0;
    m.list.mockImplementation(async () => (step < 5 ? [step + 1] : []));
    m.dispatch.mockImplementation(async () => { step += 1; return { status: 'DISPATCHED' }; });
    expect((await runOneEngineWorkerTick()).nodesClaimed).toBe(5);
  });

  it('bounds an endless chain and tries a failing node once per tick', async () => {
    let id = 0;
    m.list.mockImplementation(async () => [id += 1]);
    expect((await runOneEngineWorkerTick()).nodesClaimed).toBe(10);

    m.dispatch.mockClear();
    m.list.mockImplementation(async () => [7]);
    m.dispatch.mockImplementation(async () => { throw new Error('broken node'); });
    expect((await runOneEngineWorkerTick()).nodeDispatchErrors).toBe(1);
    expect(m.dispatch).toHaveBeenCalledTimes(1);
  });

  it('stays stopped when stopped during a probe', async () => {
    let answer: (found: boolean) => void = () => {};
    await reachDeepIdle();
    m.probe.mockImplementation(() => new Promise<boolean>((resolve) => { answer = resolve; }));
    await vi.advanceTimersByTimeAsync(5_001);
    const before = ticks();
    stopWorkflowEngineWorker();
    answer(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ticks()).toBe(before);
    expect(vi.getTimerCount()).toBe(0);
  });
});
