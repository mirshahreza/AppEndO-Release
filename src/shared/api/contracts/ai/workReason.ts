import { DELEGATED_GRANT_REFUSALS } from './delegatedGrant';

/** #203 — a background run ended with an answer, but its operations say the work is not done. */
export const WORK_NOT_DONE_REASONS = ['nothing_ran', 'change_failed', 'step_limit', 'budget_spent'] as const;
export type WorkNotDoneReason = typeof WORK_NOT_DONE_REASONS[number];

/** #203 — it is done, and the user hears this with it: nothing was changed, or one of the changes did not go through. */
export const WORK_DONE_NOTES = ['no_change', 'some_failed'] as const;
export type WorkDoneNote = typeof WORK_DONE_NOTES[number];
export const isWorkDoneNote = (value: unknown): value is WorkDoneNote => (WORK_DONE_NOTES as readonly unknown[]).includes(value);

/** Why the platform paused or stopped work, or a run did not happen or go well: each has a text for the user. */
export const WORK_REASONS = [
  ...DELEGATED_GRANT_REFUSALS, 'package_missing', 'failures', 'still_running', 'partly_done', 'interrupted', 'timeout', 'admin_stopped', 'paused', 'stopped',
  ...WORK_NOT_DONE_REASONS, ...WORK_DONE_NOTES,
] as const;

/** Translation key of a `statusReason` or a run's `reason`; null when it has no text. */
export const workReasonTextKey = (code: string | null | undefined): string | null => {
  const reason = code?.replace(/^grant_/, '');
  return (WORK_REASONS as readonly string[]).includes(reason ?? '') ? `endo.work.reason.${reason}` : null;
};
