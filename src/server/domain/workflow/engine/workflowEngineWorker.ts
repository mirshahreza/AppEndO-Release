import { randomUUID } from 'node:crypto';
import { logger } from '../../../../core/logging/Logger';
import { findNextRetryAt, hasClaimableNodeInstance, listClaimableNodeInstanceIds } from '../workflowNodeInstanceRepository';
import { findNextWaitDueAt } from '../workflowWaitRepository';
import { setEngineWakeListener } from './engineWakeSignal';
import { dispatchNode } from './dispatchService';
import { scanAndRecoverExpiredLeases } from './recoveryService';
import { scanAndCompleteDueTimers } from './dueTimerScannerService';
import { scanAndApplySubflowResults } from './subflowContinuationService';
import { scanAndRunDueEscalations } from './workItemEscalationService';
import { scanAndRecheckUnmatchedEvents } from './eventCorrelationService';
import { scanAndSendDueNotificationDigests } from '../../../services/notifications/notificationDigestScanner';

/**
 * Background Engine Worker (Slice 12) — the one piece the Engine Independence Gate (doc 11 section
 * 2, "recovery/operations... MUST work") needs that no prior slice built: something that actually
 * *calls* the dispatch/recovery/scanner functions on a recurring basis in the running server.
 * Slices 5-10 built and fully tested every one of those functions against real Postgres, but every
 * test drives them directly with an already-known id — nothing in `bootstrapFullRuntime.ts` ever
 * invoked them before this file existed, so a Workflow instance started through the live server
 * would durably sit `READY` forever with no error and no evidence of why.
 *
 * Repository Reality Audit: the canonical AppEndO background-worker primitive is
 * `services/jobs/jobWorker.service.ts`'s `setInterval` + re-entrancy-guard pattern (already wired
 * into `bootstrapFullRuntime.ts` as `startJobWorker`) — this reuses that exact shape rather than
 * inventing a second one.
 *
 * Horizontal scaling posture (re-audited p-60, benchmark-report follow-up): each process runs its
 * own in-memory poller, but `claimReadyOrRetryingNode`'s CAS (id + stateVersion + status +
 * lease-window, all in one `WHERE`) is exactly what makes running this poller in MORE THAN ONE
 * process at once safe — only one racing claim can ever win, the loser gets a clean
 * `WF_EXEC_STALE_STATE_VERSION` instead of double-dispatching (this is not theoretical: the
 * 2026-07-17 20-scenario challenge's F-1 finding was reproduced BY two independent dev-server
 * processes polling the same DB, and F-1's 2026-07-18 fix specifically hardens the one step that
 * CAS alone didn't already cover — wait/work-item/subflow *creation*, not the claim itself). So a
 * dedicated pool of worker-only instances is already possible today, no new flag needed: set
 * `bootstrapFullRuntime.ts`'s `runtime.capabilities` to exclude `'worker'` on request-serving
 * instances and include it only on however many dedicated instances the deployment wants — every
 * one of them polling the same DB concurrently is safe by construction. `startWorkflowEngineWorker`
 * jitters its own tick interval (see below) specifically so that N such instances don't all wake up
 * in lockstep and contend for the same claim query at the exact same moment.
 */

let workerTimer: ReturnType<typeof setTimeout> | null = null;
let tickRunning = false;
/** Work was signalled while a tick ran: that tick may have looked too early, so another follows at once. */
let wakePending = false;
/** Changes with every schedule and stop, so a probe that was under way does not act on an old plan. */
let scheduleToken = 0;
let basePollMs = 5000;
const leaseOwnerId = `workflow-engine-worker:${randomUUID()}`;

/** Jitter fraction applied to each scheduled tick — see the module doc's horizontal-scaling note: this alone is what keeps N worker-enabled instances from all polling in lockstep. */
const TICK_JITTER_FRACTION = 0.2;
const jitteredDelay = (pollIntervalMs: number): number => {
  const jitter = pollIntervalMs * TICK_JITTER_FRACTION;
  return Math.round(pollIntervalMs - jitter + Math.random() * jitter * 2);
};

export type EngineWorkerTickSummary = {
  nodesClaimed: number;
  nodeDispatchErrors: number;
  recovery: Awaited<ReturnType<typeof scanAndRecoverExpiredLeases>>;
  dueTimers: Awaited<ReturnType<typeof scanAndCompleteDueTimers>>;
  subflows: Awaited<ReturnType<typeof scanAndApplySubflowResults>>;
  escalations: Awaited<ReturnType<typeof scanAndRunDueEscalations>>;
  eventRecheck: Awaited<ReturnType<typeof scanAndRecheckUnmatchedEvents>>;
  notificationDigests: Awaited<ReturnType<typeof scanAndSendDueNotificationDigests>>;
};

/**
 * How often one tick looks again for nodes its own dispatches made READY. Bounded, so a definition
 * that loops without a wait still yields to the scanners and to the busy delay.
 */
const MAX_DISPATCH_ROUNDS = 10;

const dispatchClaimableNodes = async (nodeBatchSize: number): Promise<{ nodesClaimed: number; nodeDispatchErrors: number }> => {
  let nodesClaimed = 0;
  let nodeDispatchErrors = 0;
  const tried = new Set<number>();
  for (let round = 0; round < MAX_DISPATCH_ROUNDS; round += 1) {
    wakePending = false;
    // A node is tried once per tick: one that could not be claimed waits for the next tick.
    const claimableIds = (await listClaimableNodeInstanceIds(nodeBatchSize)).filter((id) => !tried.has(id));
    if (claimableIds.length === 0) return { nodesClaimed, nodeDispatchErrors };
    for (const nodeInstanceId of claimableIds) {
      tried.add(nodeInstanceId);
      try {
        const outcome = await dispatchNode({ nodeInstanceId, leaseOwnerId });
        if (outcome.status === 'DISPATCHED') nodesClaimed += 1;
      } catch (error) {
        nodeDispatchErrors += 1;
        logger.error('WorkflowEngineWorker', `dispatchNode failed for node #${nodeInstanceId}: ${error instanceof Error ? error.message : String(error)}`, { nodeInstanceId });
      }
    }
  }
  // Out of rounds: the busy delay applies, also to what the last round made READY.
  wakePending = false;
  return { nodesClaimed, nodeDispatchErrors };
};

/**
 * One full pass: dispatch every currently-claimable node and the nodes that makes READY, then run every doc06 section 10 scanner.
 * Exported (not just the interval starter) so tests and transport/ops tooling can drive an exact,
 * awaitable tick instead of racing a timer — the interval loop below just calls this repeatedly.
 */
export async function runOneEngineWorkerTick(nodeBatchSize = 25): Promise<EngineWorkerTickSummary> {
  const { nodesClaimed, nodeDispatchErrors } = await dispatchClaimableNodes(nodeBatchSize);

  const recovery = await scanAndRecoverExpiredLeases(leaseOwnerId);
  const dueTimers = await scanAndCompleteDueTimers();
  const subflows = await scanAndApplySubflowResults();
  const escalations = await scanAndRunDueEscalations();
  const eventRecheck = await scanAndRecheckUnmatchedEvents(leaseOwnerId);
  const notificationDigests = await scanAndSendDueNotificationDigests();

  return { nodesClaimed, nodeDispatchErrors, recovery, dueTimers, subflows, escalations, eventRecheck, notificationDigests };
}

/** Idle sleep, cut short when a timer, event timeout or retry falls due earlier. */
const idleDelayMs = async (): Promise<number> => {
  const backoff = jitteredDelay(engineWorkerBackoffMs(basePollMs, false, idleStreak));
  try {
    const now = new Date();
    const due = (await Promise.all([findNextWaitDueAt(now), findNextRetryAt(now)]))
      .filter((value): value is Date => value !== null)
      .map((value) => value.getTime() - now.getTime());
    return Math.max(0, Math.min(backoff, ...due));
  } catch {
    return backoff;
  }
};

/**
 * Plans the next tick; there is only ever one plan. A long sleep is cut into probe steps: a node made
 * READY by another process (a service node, or one that is not the worker leader) sends no signal here.
 */
const scheduleTick = (delayMs: number): void => {
  if (workerTimer !== null) clearTimeout(workerTimer);
  scheduleToken += 1;
  const token = scheduleToken;
  if (delayMs <= WORKFLOW_ENGINE_PROBE_MS) {
    workerTimer = setTimeout(() => { void tick(); }, delayMs);
    return;
  }
  workerTimer = setTimeout(() => {
    void hasClaimableNodeInstance().catch(() => false).then((found) => {
      if (token !== scheduleToken) return;
      scheduleTick(found ? 0 : delayMs - WORKFLOW_ENGINE_PROBE_MS);
    });
  }, WORKFLOW_ENGINE_PROBE_MS);
};

const tick = async (): Promise<void> => {
  if (tickRunning) return;
  tickRunning = true;
  let busy = false;
  try {
    const summary = await runOneEngineWorkerTick();
    busy = engineTickHasWork(summary);
    if (summary.nodesClaimed > 0 || summary.nodeDispatchErrors > 0) {
      logger.info('WorkflowEngineWorker', 'Engine tick dispatched work.', { nodesClaimed: summary.nodesClaimed, nodeDispatchErrors: summary.nodeDispatchErrors });
    }
  } catch (error) {
    logger.error('WorkflowEngineWorker', `Engine tick failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  idleStreak = busy ? 0 : idleStreak + 1;
  const delayMs = busy
    ? jitteredDelay(engineWorkerBackoffMs(basePollMs, true, 0))
    : await idleDelayMs();
  tickRunning = false;
  if (workerTimer === null) return;
  if (wakePending) idleStreak = 0;
  scheduleTick(wakePending ? 0 : delayMs);
};

/** Base idle interval. Busy ticks stay on a short delay so queued nodes are not held for the idle gap. */
const WORKFLOW_ENGINE_IDLE_POLL_MS = 5000;
const WORKFLOW_ENGINE_BUSY_POLL_MS = 1000;
const WORKFLOW_ENGINE_IDLE_POLL_MAX_MS = 60_000;
/** One indexed read per step of an idle sleep, against the eight or more of a full tick. */
const WORKFLOW_ENGINE_PROBE_MS = 5000;

let idleStreak = 0;

export function engineTickHasWork(summary: EngineWorkerTickSummary): boolean {
  return summary.nodesClaimed > 0
    || summary.nodeDispatchErrors > 0
    || summary.recovery.safeReplayScheduled > 0
    || summary.recovery.staleReclaimed > 0
    || summary.dueTimers.timerWaitsCompleted > 0
    || summary.dueTimers.eventTimeoutsCompleted > 0
    || summary.subflows.satisfiedParents > 0
    || summary.subflows.failedParents > 0
    || summary.escalations.stepsExecuted > 0
    || summary.eventRecheck.correlated > 0
    || summary.notificationDigests.usersSent > 0
    || summary.notificationDigests.itemsSent > 0;
}

/** Idle polls start at 5s and double until 60s. A tick that did work polls again within 1s. */
export function engineWorkerBackoffMs(
  pollIntervalMs: number,
  busy: boolean,
  streak: number,
): number {
  if (busy) {
    return Math.min(WORKFLOW_ENGINE_BUSY_POLL_MS, Math.max(1, pollIntervalMs));
  }
  const step = Math.max(1, streak);
  const base = Math.max(WORKFLOW_ENGINE_IDLE_POLL_MS, pollIntervalMs);
  return Math.min(WORKFLOW_ENGINE_IDLE_POLL_MAX_MS, base * (2 ** (step - 1)));
}

export const startWorkflowEngineWorker = (pollIntervalMs = WORKFLOW_ENGINE_IDLE_POLL_MS): void => {
  if (workerTimer) return;
  idleStreak = 0;
  wakePending = false;
  basePollMs = pollIntervalMs;
  setEngineWakeListener(wakeWorkflowEngineWorker);
  scheduleTick(0);
  logger.info('WorkflowEngineWorker', 'Background Workflow engine worker started.', { pollIntervalMs, jitterFraction: TICK_JITTER_FRACTION, leaseOwnerId });
};

/** Pull the next tick forward when a node became READY. During a tick: another one follows it. */
export const wakeWorkflowEngineWorker = (): void => {
  if (!workerTimer) return;
  if (tickRunning) {
    wakePending = true;
    return;
  }
  idleStreak = 0;
  scheduleTick(0);
};

export const stopWorkflowEngineWorker = (): void => {
  setEngineWakeListener(null);
  if (!workerTimer) return;
  clearTimeout(workerTimer);
  workerTimer = null;
  scheduleToken += 1;
};
