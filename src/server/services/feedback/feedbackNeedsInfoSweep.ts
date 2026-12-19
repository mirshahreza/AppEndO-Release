import { logger } from '../../../core/logging/Logger';
import type { PlatformFeedbackPolicy } from '../../../shared/api/contracts/feedback/types';
import { getPlatformFeedbackConfig } from '../../db/feedbackSettingsStore';
import { feedbackRepository } from '../../domain/feedback/feedbackRepository';
import { recordFeedbackStatusChange } from './feedback.service';
import { notifyFeedbackNeedsInfoTimeout, runFeedbackNotification } from './feedbackNotification.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 60 * 60 * 1000;
const SWEEP_BATCH = 200;

type SweepResult = { reminded: number; closed: number };

/**
 * NEEDS_INFO is the submitter's turn (#438). After `needsInfoReminderDays` without a reply
 * the submitter gets one reminder; after `needsInfoCloseDays` the ticket moves to CLOSED.
 * A reply moves the ticket back to UNDER_REVIEW first, so it is no longer swept.
 */
export async function runFeedbackNeedsInfoSweep(
  policy: Pick<PlatformFeedbackPolicy, 'enabled' | 'needsInfoReminderDays' | 'needsInfoCloseDays'>,
  now: Date = new Date(),
): Promise<SweepResult> {
  const result: SweepResult = { reminded: 0, closed: 0 };
  if (!policy.enabled) return result;
  const { needsInfoReminderDays: reminderDays, needsInfoCloseDays: closeDays } = policy;

  if (closeDays > 0) {
    const expired = await feedbackRepository.findNeedsInfoTickets({
      before: new Date(now.getTime() - closeDays * DAY_MS),
      unremindedOnly: false,
      limit: SWEEP_BATCH,
    });
    for (const ticket of expired) {
      const moved = await feedbackRepository.transitionTicket(ticket.id, 'NEEDS_INFO', {
        status: 'CLOSED',
        needsInfoAt: null,
        needsInfoRemindedAt: null,
        resolvedAt: now,
        resolvedByUserId: null,
      });
      if (!moved) continue;
      result.closed += 1;
      const reason = `Closed automatically: no answer within ${closeDays} days.`;
      await feedbackRepository.createMessage({
        feedbackId: ticket.id,
        kind: 'STAFF',
        body: reason,
        authorUserId: null,
      });
      await feedbackRepository.incrementTicketMessageCount(ticket.id, { lastMessageAt: now });
      await recordFeedbackStatusChange({
        ticketId: ticket.id,
        from: 'NEEDS_INFO',
        to: 'CLOSED',
        actorUserId: null,
        reason,
        trigger: 'needs-info-timeout',
      });
      if (ticket.submitterUserId !== null) {
        const submitterUserId = Number(ticket.submitterUserId);
        runFeedbackNotification(
          () => notifyFeedbackNeedsInfoTimeout({
            ticketId: Number(ticket.id),
            ticketTitle: ticket.title,
            submitterUserId,
            kind: 'closed',
            closeInDays: 0,
          }),
          'notifyFeedbackNeedsInfoTimeout',
        );
      }
    }
  }

  if (reminderDays > 0 && (closeDays === 0 || reminderDays < closeDays)) {
    const due = await feedbackRepository.findNeedsInfoTickets({
      before: new Date(now.getTime() - reminderDays * DAY_MS),
      unremindedOnly: true,
      limit: SWEEP_BATCH,
    });
    for (const ticket of due) {
      await feedbackRepository.updateTicket(ticket.id, { needsInfoRemindedAt: now });
      result.reminded += 1;
      if (ticket.submitterUserId === null) continue;
      const submitterUserId = Number(ticket.submitterUserId);
      runFeedbackNotification(
        () => notifyFeedbackNeedsInfoTimeout({
          ticketId: Number(ticket.id),
          ticketTitle: ticket.title,
          submitterUserId,
          kind: 'reminder',
          closeInDays: closeDays > 0 ? closeDays - reminderDays : 0,
        }),
        'notifyFeedbackNeedsInfoTimeout',
      );
    }
  }

  return result;
}

let sweepTimer: ReturnType<typeof setInterval> | undefined;

/** Hourly, on the worker leader only (started with the cluster background workers). */
export const startFeedbackNeedsInfoSweep = (settingsPath: string): void => {
  if (sweepTimer) return;
  sweepTimer = setInterval(() => {
    void (async () => {
      const { policy } = getPlatformFeedbackConfig(settingsPath);
      const result = await runFeedbackNeedsInfoSweep(policy);
      if (result.reminded > 0 || result.closed > 0) {
        logger.info('FeedbackNeedsInfoSweep', `Reminded ${result.reminded}, closed ${result.closed}.`);
      }
    })().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn('FeedbackNeedsInfoSweep', message);
    });
  }, SWEEP_INTERVAL_MS);
  sweepTimer.unref?.();
};

export const stopFeedbackNeedsInfoSweep = (): void => {
  if (!sweepTimer) return;
  clearInterval(sweepTimer);
  sweepTimer = undefined;
};
