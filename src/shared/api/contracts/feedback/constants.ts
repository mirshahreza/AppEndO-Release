import type { PlatformFeedbackPolicy } from './types';

/** Base Info root under `100 Base` for feedback Subject LOV. */
export const BASE_INFO_ROOT_FEEDBACK_SUBJECT = '100.3';

/** Seeded Feedback Subject codes (children of 100.3). */
export const FEEDBACK_SUBJECT_BUG = '100.3.1';
export const FEEDBACK_SUBJECT_SUGGESTION = '100.3.2';
export const FEEDBACK_SUBJECT_QUESTION = '100.3.3';
export const FEEDBACK_SUBJECT_PRAISE = '100.3.4';

/** Default subject codes used when Base Info is unavailable (tests / offline fallback). */
const FEEDBACK_SUBJECT_CODES = [
  FEEDBACK_SUBJECT_BUG,
  FEEDBACK_SUBJECT_SUGGESTION,
  FEEDBACK_SUBJECT_QUESTION,
  FEEDBACK_SUBJECT_PRAISE,
] as const;

/**
 * One lifecycle (#438):
 * NEW → UNDER_REVIEW ⇄ NEEDS_INFO → APPROVED → SHIPPED → ACCEPTED | REWORK,
 * plus REJECTED, DUPLICATE and DEFERRED, and CLOSED when NEEDS_INFO gets no reply.
 */
export const FEEDBACK_STATUSES = [
  'NEW',
  'UNDER_REVIEW',
  'NEEDS_INFO',
  'APPROVED',
  'SHIPPED',
  'ACCEPTED',
  'REWORK',
  'REJECTED',
  'DUPLICATE',
  'DEFERRED',
  'CLOSED',
] as const;

/** No further submitter replies; the ticket is finished. */
export const FEEDBACK_CLOSED_STATUSES = ['ACCEPTED', 'REJECTED', 'DUPLICATE', 'CLOSED'] as const;

/** Moving to these needs a reason, posted as a STAFF message everyone can read. */
export const FEEDBACK_REASON_REQUIRED_STATUSES = ['NEEDS_INFO', 'REJECTED', 'DUPLICATE', 'DEFERRED', 'REWORK'] as const;

export const FEEDBACK_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'CRITICAL'] as const;

export const FEEDBACK_SURFACE_KINDS = ['route', 'modal', 'panel'] as const;

/** Default role names for backlog / delivery (overridable in Settings → Feedback). */
const FEEDBACK_DEFAULT_ROLE_PRODUCT_BACKLOG = 'PRODUCT_BACKLOG';
const FEEDBACK_DEFAULT_ROLE_DEVELOPER = 'DEVELOPER';

const DEFAULT_FEEDBACK_ROLE_ACCESS = {
  submitRoleNames: [] as string[],
  inboxRoleNames: ['ADMIN', FEEDBACK_DEFAULT_ROLE_PRODUCT_BACKLOG],
  executionReviewRoleNames: ['ADMIN', FEEDBACK_DEFAULT_ROLE_PRODUCT_BACKLOG],
  deliveryRoleNames: ['ADMIN', FEEDBACK_DEFAULT_ROLE_DEVELOPER],
  deliveryAcceptRoleNames: ['ADMIN', FEEDBACK_DEFAULT_ROLE_PRODUCT_BACKLOG],
} as const;

/**
 * SUBMITTER: the ticket's author. STAFF: an Inbox reply every page viewer can read.
 * INTERNAL: Inbox roles only. COMMENT: a reply from another viewer of the page (#439).
 */
export const FEEDBACK_MESSAGE_KINDS = ['SUBMITTER', 'STAFF', 'INTERNAL', 'COMMENT'] as const;

/** Languages of the Inbox translate tool (#440). */
export const FEEDBACK_TEXT_TOOL_LANGUAGES = ['fa', 'ar', 'en'] as const;

export const FEEDBACK_INBOX_BUCKETS = [
  'ASSIGNED_TO_ME',
  'MY_ROLE_QUEUE',
  'UNASSIGNED',
  'ALL',
] as const;

export const DEFAULT_ALLOWED_ATTACHMENT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
] as const;

export const DEFAULT_PLATFORM_FEEDBACK_POLICY: PlatformFeedbackPolicy = {
  enabled: true,
  roleAccess: {
    submitRoleNames: [...DEFAULT_FEEDBACK_ROLE_ACCESS.submitRoleNames],
    inboxRoleNames: [...DEFAULT_FEEDBACK_ROLE_ACCESS.inboxRoleNames],
    executionReviewRoleNames: [...DEFAULT_FEEDBACK_ROLE_ACCESS.executionReviewRoleNames],
    deliveryRoleNames: [...DEFAULT_FEEDBACK_ROLE_ACCESS.deliveryRoleNames],
    deliveryAcceptRoleNames: [...DEFAULT_FEEDBACK_ROLE_ACCESS.deliveryAcceptRoleNames],
  },
  allowAuthenticated: true,
  allowAnonymous: false,
  showContactFieldsForAnonymous: true,
  requireContactForAnonymous: false,
  requireSubject: true,
  requireTitle: true,
  allowAttachments: true,
  maxAttachmentsPerMessage: 3,
  maxAttachmentSizeBytes: 5 * 1024 * 1024,
  allowedAttachmentMimeTypes: [...DEFAULT_ALLOWED_ATTACHMENT_MIME_TYPES],
  captureContext: true,
  portalAllowlist: null,
  // Keep Settings out of the denylist so operators can verify the header entry
  // while configuring Feedback (auth/install remain blocked).
  pageKeyDenylist: ['auth', 'install'],
  rateLimitPerIpPerHour: 20,
  rateLimitPerUserPerHour: 10,
  retentionDays: 365,
  notifyAdminOnNew: false,
  showOnDashboard: true,
  showCommentAdd: true,
  showCommentList: true,
  dashboardPreviewLimit: 5,
  allowSubmitterReplies: true,
  maxMessagesPerTicket: 50,
  widgetPlacement: 'page-toolbar',
  defaultRoutingTarget: { kind: 'UNASSIGNED' },
  allowRoleClaim: true,
  notifyRoleOnRoute: true,
  needsInfoReminderDays: 7,
  needsInfoCloseDays: 14,
};
