import { describe, expect, it } from 'vitest';
import {
  allowedFeedbackStatusTargets,
  canMoveFeedbackStatus,
  feedbackStatusNeedsReason,
  feedbackTransitionActor,
  isFeedbackClosedStatus,
  type FeedbackTransitionViewer,
} from '../feedbackStatusTransitions';

const caps = (overrides: Partial<FeedbackTransitionViewer['capabilities']> = {}) => ({
  canTriage: false,
  canApproveExecution: false,
  canManageDelivery: false,
  canAcceptDelivery: false,
  ...overrides,
});

const admin: FeedbackTransitionViewer = {
  capabilities: caps({ canTriage: true, canApproveExecution: true, canManageDelivery: true, canAcceptDelivery: true }),
  isSubmitter: false,
};
const submitter: FeedbackTransitionViewer = { capabilities: caps(), isSubmitter: true };

describe('feedbackStatusTransitions', () => {
  it('follows NEW → UNDER_REVIEW ⇄ NEEDS_INFO → APPROVED → SHIPPED → ACCEPTED | REWORK', () => {
    expect(feedbackTransitionActor('NEW', 'UNDER_REVIEW')).toBe('triage');
    expect(feedbackTransitionActor('UNDER_REVIEW', 'NEEDS_INFO')).toBe('triage');
    expect(feedbackTransitionActor('NEEDS_INFO', 'UNDER_REVIEW')).toBe('triage');
    expect(feedbackTransitionActor('UNDER_REVIEW', 'APPROVED')).toBe('decide');
    expect(feedbackTransitionActor('APPROVED', 'SHIPPED')).toBe('deliver');
    expect(feedbackTransitionActor('SHIPPED', 'ACCEPTED')).toBe('accept');
    expect(feedbackTransitionActor('SHIPPED', 'REWORK')).toBe('accept');
    expect(feedbackTransitionActor('REWORK', 'SHIPPED')).toBe('deliver');
  });

  it('refuses moves outside the lifecycle', () => {
    expect(feedbackTransitionActor('NEW', 'SHIPPED')).toBeNull();
    expect(feedbackTransitionActor('ACCEPTED', 'UNDER_REVIEW')).toBeNull();
    expect(feedbackTransitionActor('DUPLICATE', 'APPROVED')).toBeNull();
    expect(feedbackTransitionActor('UNDER_REVIEW', 'CLOSED')).toBeNull();
  });

  it('lets only the submitter or accept roles accept or ask for rework', () => {
    expect(canMoveFeedbackStatus('SHIPPED', 'ACCEPTED', submitter)).toBe(true);
    expect(canMoveFeedbackStatus('SHIPPED', 'REWORK', submitter)).toBe(true);
    expect(canMoveFeedbackStatus('SHIPPED', 'ACCEPTED', { capabilities: caps({ canTriage: true }), isSubmitter: false }))
      .toBe(false);
    expect(allowedFeedbackStatusTargets('UNDER_REVIEW', submitter)).toEqual([]);
    expect(allowedFeedbackStatusTargets('SHIPPED', submitter)).toEqual(['ACCEPTED', 'REWORK']);
  });

  it('lists the buttons an admin gets, in lifecycle order', () => {
    expect(allowedFeedbackStatusTargets('UNDER_REVIEW', admin)).toEqual([
      'NEEDS_INFO', 'APPROVED', 'REJECTED', 'DUPLICATE', 'DEFERRED',
    ]);
    expect(allowedFeedbackStatusTargets('APPROVED', admin)).toEqual(['SHIPPED', 'REJECTED', 'DEFERRED']);
  });

  it('asks for a reason where the lifecycle needs one, and knows the closed statuses', () => {
    for (const status of ['NEEDS_INFO', 'REJECTED', 'DUPLICATE', 'DEFERRED', 'REWORK'] as const) {
      expect(feedbackStatusNeedsReason(status)).toBe(true);
    }
    expect(feedbackStatusNeedsReason('APPROVED')).toBe(false);
    expect(feedbackStatusNeedsReason('SHIPPED')).toBe(false);
    expect(isFeedbackClosedStatus('CLOSED')).toBe(true);
    expect(isFeedbackClosedStatus('DEFERRED')).toBe(false);
  });
});
