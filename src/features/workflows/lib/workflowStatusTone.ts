import { NEUTRAL_BADGE_TONE_CLASS } from '../../../shared/ui/neutralTones';

const IN_PROGRESS = 'border-blue-200 bg-blue-50 text-blue-700';
const ATTENTION = 'border-amber-200 bg-amber-50 text-amber-800';
const SUCCESS = 'border-emerald-200 bg-emerald-50 text-emerald-800';
const FAILURE = 'border-rose-200 bg-rose-50 text-rose-700';

/** One tone per workflow, run, step or check status, so a status looks the same in every list and panel.
 * Anything not listed (not started, cancelled, skipped, unknown) is neutral. */
const STATUS_TONE: Record<string, string> = {
  RUNNING: IN_PROGRESS,
  SUSPENDED: ATTENTION,
  RETRYING: ATTENTION,
  WAITING: ATTENTION,
  WAITING_HUMAN: ATTENTION,
  COMPENSATING: ATTENTION,
  PASSED: SUCCESS,
  SUCCEEDED: SUCCESS,
  COMPENSATED: SUCCESS,
  FAILED: FAILURE,
  REJECTED: FAILURE,
};

export const workflowStatusToneClass = (status: string): string => STATUS_TONE[status] ?? NEUTRAL_BADGE_TONE_CLASS;
