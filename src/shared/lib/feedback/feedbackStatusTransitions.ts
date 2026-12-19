import {
  FEEDBACK_CLOSED_STATUSES,
  FEEDBACK_REASON_REQUIRED_STATUSES,
  FEEDBACK_STATUSES,
} from '../../api/contracts/feedback/constants';
import type { FeedbackCapabilities, FeedbackStatus } from '../../api/contracts/feedback/types';

/**
 * Who may make a manual status change (#438). The server enforces it; the UI uses it to
 * show only the buttons that will work.
 *
 * - `triage`  — inbox roles: start review, ask the submitter (NEEDS_INFO), reopen.
 * - `decide`  — execution-review roles: approve, reject, mark duplicate, defer.
 * - `deliver` — delivery roles: announce SHIPPED.
 * - `accept`  — the submitter, or delivery-accept roles: ACCEPTED or REWORK after SHIPPED.
 *
 * Automatic moves are not in this table: a staff reply or claim moves NEW to UNDER_REVIEW,
 * a submitter reply moves NEEDS_INFO back to UNDER_REVIEW, and the NEEDS_INFO sweep closes
 * a ticket whose submitter never answered (CLOSED).
 */
export type FeedbackTransitionActor = 'triage' | 'decide' | 'deliver' | 'accept';

type TransitionRule = {
  from: readonly FeedbackStatus[];
  to: FeedbackStatus;
  actor: FeedbackTransitionActor;
};

const OPEN_FOR_DECISION: readonly FeedbackStatus[] = ['NEW', 'UNDER_REVIEW', 'NEEDS_INFO', 'DEFERRED'];

const TRANSITION_RULES: readonly TransitionRule[] = [
  { from: ['NEW', 'NEEDS_INFO', 'DEFERRED', 'REJECTED', 'CLOSED'], to: 'UNDER_REVIEW', actor: 'triage' },
  { from: ['NEW', 'UNDER_REVIEW'], to: 'NEEDS_INFO', actor: 'triage' },
  { from: OPEN_FOR_DECISION, to: 'APPROVED', actor: 'decide' },
  { from: [...OPEN_FOR_DECISION, 'APPROVED'], to: 'REJECTED', actor: 'decide' },
  { from: OPEN_FOR_DECISION, to: 'DUPLICATE', actor: 'decide' },
  { from: ['NEW', 'UNDER_REVIEW', 'NEEDS_INFO', 'APPROVED'], to: 'DEFERRED', actor: 'decide' },
  { from: ['APPROVED', 'REWORK'], to: 'SHIPPED', actor: 'deliver' },
  { from: ['SHIPPED'], to: 'ACCEPTED', actor: 'accept' },
  { from: ['SHIPPED'], to: 'REWORK', actor: 'accept' },
];

export const isFeedbackStatus = (value: unknown): value is FeedbackStatus => (
  typeof value === 'string' && (FEEDBACK_STATUSES as readonly string[]).includes(value)
);

export const isFeedbackClosedStatus = (status: string): boolean => (
  (FEEDBACK_CLOSED_STATUSES as readonly string[]).includes(status)
);

export const feedbackStatusNeedsReason = (status: FeedbackStatus): boolean => (
  (FEEDBACK_REASON_REQUIRED_STATUSES as readonly string[]).includes(status)
);

/** The actor a manual move needs, or null when the move is not allowed at all. */
export const feedbackTransitionActor = (
  from: FeedbackStatus,
  to: FeedbackStatus,
): FeedbackTransitionActor | null => (
  TRANSITION_RULES.find((rule) => rule.to === to && rule.from.includes(from))?.actor ?? null
);

export type FeedbackTransitionViewer = {
  capabilities: Pick<
    FeedbackCapabilities,
    'canTriage' | 'canApproveExecution' | 'canManageDelivery' | 'canAcceptDelivery'
  >;
  isSubmitter: boolean;
};

export const viewerActsAs = (
  actor: FeedbackTransitionActor,
  viewer: FeedbackTransitionViewer,
): boolean => {
  switch (actor) {
    case 'triage':
      return viewer.capabilities.canTriage;
    case 'decide':
      return viewer.capabilities.canApproveExecution;
    case 'deliver':
      return viewer.capabilities.canManageDelivery;
    case 'accept':
      return viewer.isSubmitter || viewer.capabilities.canAcceptDelivery;
    default:
      return false;
  }
};

export const canMoveFeedbackStatus = (
  from: FeedbackStatus,
  to: FeedbackStatus,
  viewer: FeedbackTransitionViewer,
): boolean => {
  const actor = feedbackTransitionActor(from, to);
  return actor !== null && viewerActsAs(actor, viewer);
};

/** Statuses this viewer can move the ticket to, in lifecycle order. */
export const allowedFeedbackStatusTargets = (
  from: FeedbackStatus,
  viewer: FeedbackTransitionViewer,
): FeedbackStatus[] => (
  FEEDBACK_STATUSES.filter((to) => canMoveFeedbackStatus(from, to, viewer))
);
