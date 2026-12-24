import { closeEndoApprovalRecord } from '../../../core/ai/tools/native/endoApprovalBroker';
import { logger } from '../../../core/logging/Logger';
import { BACKGROUND_APPROVAL_DEADLINE_HOURS } from '../../../shared/api/contracts/ai/delegatedGrant';
import { dispatchNotification } from '../notifications/notificationDispatch';
import { agentNotice } from './agentNotices';
import { onEndoApprovalSettled } from './agentRunApprovals';
import { parseSavedAgentRunState } from './agentRunDriver';
import { listOverdueBackgroundRuns } from './agentRuns';
import { takeGrantsToRemind } from './delegatedGrants.service';

/**
 * #243 — what waits on the user while they are away. An approval of a background run that nobody
 * answered in time is a no: the run goes on without that step. A grant about to end is announced
 * once, so its user can renew it. Runs hourly, on the worker leader only.
 */

const SWEEP_INTERVAL_MS = 3_600_000;

const notify = async (input: Parameters<typeof dispatchNotification>[0]): Promise<void> => {
  await dispatchNotification(input).catch((error: unknown) => {
    logger.warn('BackgroundAgentSweep', 'A notification was not sent', { eventType: input.eventType, error });
  });
};

/** Denies the open approvals of background runs past the deadline; returns how many runs. */
export const denyOverdueApprovals = async (now: Date = new Date()): Promise<number> => {
  const overdue = await listOverdueBackgroundRuns(new Date(now.getTime() - BACKGROUND_APPROVAL_DEADLINE_HOURS * 3_600_000));
  let denied = 0;
  for (const run of overdue) {
    const saved = parseSavedAgentRunState(run.resumeState);
    const open = saved.pause.approvals.filter((approval) => !saved.decisions[approval.approvalId]);
    for (const approval of open) {
      // eslint-disable-next-line no-await-in-loop
      if (approval.recordId) await closeEndoApprovalRecord(approval.recordId).catch(() => undefined);
      // eslint-disable-next-line no-await-in-loop
      await onEndoApprovalSettled({ approvalId: approval.approvalId, userId: run.userId, decision: 'denied' });
    }
    if (open.length === 0) continue;
    denied += 1;
    // eslint-disable-next-line no-await-in-loop
    await notify({
      userId: run.userId,
      // eslint-disable-next-line no-await-in-loop
      title: await agentNotice(run.userId, 'noAnswer', { hours: BACKGROUND_APPROVAL_DEADLINE_HOURS, title: saved.agentTask?.title ?? saved.agentTask?.taskId ?? run.runId }),
      // eslint-disable-next-line no-await-in-loop
      body: await agentNotice(run.userId, 'noAnswer.body'),
      severity: 'warning',
      eventType: 'agent_task',
      metadata: { runId: run.runId },
    });
  }
  return denied;
};

export const remindEndingGrants = async (now: Date = new Date()): Promise<number> => {
  const grants = await takeGrantsToRemind(now);
  for (const grant of grants) {
    // eslint-disable-next-line no-await-in-loop
    await notify({
      userId: grant.ownerUserId,
      // eslint-disable-next-line no-await-in-loop
      title: await agentNotice(grant.ownerUserId, 'grantEnds', { title: grant.title }),
      // eslint-disable-next-line no-await-in-loop
      body: await agentNotice(grant.ownerUserId, 'grantEnds.body', { date: grant.expiresAt.slice(0, 10) }),
      severity: 'warning',
      eventType: 'agent_grant',
      metadata: { grantId: grant.id },
    });
  }
  return grants.length;
};

let sweepTimer: ReturnType<typeof setInterval> | undefined;

export const startBackgroundAgentSweep = (): void => {
  if (sweepTimer) return;
  sweepTimer = setInterval(() => {
    void Promise.all([denyOverdueApprovals(), remindEndingGrants()]).catch((error: unknown) => {
      logger.warn('BackgroundAgentSweep', error instanceof Error ? error.message : String(error));
    });
  }, SWEEP_INTERVAL_MS);
  sweepTimer.unref?.();
};

export const stopBackgroundAgentSweep = (): void => {
  if (!sweepTimer) return;
  clearInterval(sweepTimer);
  sweepTimer = undefined;
};
