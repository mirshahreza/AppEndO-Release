/**
 * EndO proposal outcome telemetry (#331 P1/P4): every accept, rollback, zone revert and
 * pre-apply dismiss is stored in `base_endo_proposal_outcomes`, optionally with the
 * reason the user picked, so admins can see why proposals are turned down.
 */

export const PROPOSAL_OUTCOME_KINDS = [
  'accepted',
  'rejected_full',
  'rejected_zone',
  'dismissed_pre_apply',
] as const;

export type ProposalOutcomeKind = (typeof PROPOSAL_OUTCOME_KINDS)[number];

/** Fixed reason tags a user can attach when rejecting or rolling back a proposal. */
export const PROPOSAL_REJECT_REASON_TAGS = [
  'wrong_approach',
  'incorrect_result',
  'out_of_scope',
  'incomplete',
  'breaks_something',
  'other',
] as const;

export type ProposalRejectReasonTag = (typeof PROPOSAL_REJECT_REASON_TAGS)[number];

export const isProposalRejectReasonTag = (value: unknown): value is ProposalRejectReasonTag => (
  typeof value === 'string' && (PROPOSAL_REJECT_REASON_TAGS as readonly string[]).includes(value)
);

/** Optional free-text note stored with a reason; longer notes are cut to this length. */
export const PROPOSAL_REJECT_NOTE_MAX_CHARS = 500;

export const PROPOSAL_OUTCOME_SUMMARY_DAY_OPTIONS = [7, 30, 90] as const;
export const PROPOSAL_OUTCOME_SUMMARY_DEFAULT_DAYS = 30;

/** `?days=` of the summary endpoint: one of the fixed windows, else the default. */
export const parseProposalOutcomeSummaryDays = (value: unknown): number => {
  const parsed = Number(Array.isArray(value) ? value[0] : value);
  return (PROPOSAL_OUTCOME_SUMMARY_DAY_OPTIONS as readonly number[]).includes(parsed)
    ? parsed
    : PROPOSAL_OUTCOME_SUMMARY_DEFAULT_DAYS;
};

export type ProposalOutcomeDailyCount = {
  /** UTC day, `YYYY-MM-DD`. */
  day: string;
  accepted: number;
  rejected: number;
  dismissedPreApply: number;
};

export type ProposalOutcomeReasonCount = {
  /** `null` = rejected without picking a reason. */
  reasonTag: ProposalRejectReasonTag | null;
  count: number;
};

export type ProposalOutcomeRecentRejection = {
  id: number;
  outcome: Exclude<ProposalOutcomeKind, 'accepted'>;
  reasonTag: ProposalRejectReasonTag | null;
  note: string | null;
  proposalId: string | null;
  applyId: number | null;
  sessionId: number | null;
  changeSetCount: number;
  createdAt: string;
  createdBy: number | null;
};

export type ProposalOutcomeSummary = {
  days: number;
  since: string;
  total: number;
  accepted: number;
  /** Full rollbacks plus diff-zone reverts. */
  rejected: number;
  dismissedPreApply: number;
  /** accepted / (accepted + rejected); `null` when nothing was decided. */
  acceptanceRate: number | null;
  daily: ProposalOutcomeDailyCount[];
  reasons: ProposalOutcomeReasonCount[];
  recentRejections: ProposalOutcomeRecentRejection[];
};

export type ProposalOutcomeSummaryResponse = { success: true } & ProposalOutcomeSummary;
