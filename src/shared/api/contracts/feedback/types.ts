import type {
  DEFAULT_ALLOWED_ATTACHMENT_MIME_TYPES,
  FEEDBACK_INBOX_BUCKETS,
  FEEDBACK_MESSAGE_KINDS,
  FEEDBACK_PRIORITIES,
  FEEDBACK_STATUSES,
  FEEDBACK_SURFACE_KINDS,
  FEEDBACK_TEXT_TOOL_LANGUAGES,
} from './constants';

/** Base Info code under Feedback Subject root (`100.3.*`). */
export type FeedbackSubject = string;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
export type FeedbackPriority = (typeof FEEDBACK_PRIORITIES)[number];
export type FeedbackSurfaceKind = (typeof FEEDBACK_SURFACE_KINDS)[number];
export type FeedbackMessageKind = (typeof FEEDBACK_MESSAGE_KINDS)[number];
export type FeedbackInboxBucket = (typeof FEEDBACK_INBOX_BUCKETS)[number];
export type FeedbackTextToolLanguage = (typeof FEEDBACK_TEXT_TOOL_LANGUAGES)[number];
export type FeedbackWidgetPlacement = 'fab' | 'header-menu' | 'footer-link' | 'page-toolbar';

export type FeedbackRoleAccessPolicy = {
  /** Empty = any authenticated user when `allowAuthenticated`. */
  submitRoleNames: string[];
  inboxRoleNames: string[];
  executionReviewRoleNames: string[];
  deliveryRoleNames: string[];
  deliveryAcceptRoleNames: string[];
};

export type FeedbackCapabilities = {
  canSubmit: boolean;
  canViewInbox: boolean;
  canTriage: boolean;
  canApproveExecution: boolean;
  canManageDelivery: boolean;
  canAcceptDelivery: boolean;
  showPageToolbar: boolean;
  /** Settings → Feedback: the add-comment and comment-list buttons of pages and windows. */
  showCommentAdd: boolean;
  showCommentList: boolean;
  showShellHeader: boolean;
  showShellFab: boolean;
};

export type FeedbackRoutingTarget =
  | { kind: 'USER'; userId: number }
  | { kind: 'ROLE'; roleName: string }
  | { kind: 'UNASSIGNED' };

export type PlatformFeedbackPolicy = {
  enabled: boolean;
  roleAccess: FeedbackRoleAccessPolicy;
  allowAuthenticated: boolean;
  allowAnonymous: boolean;
  showContactFieldsForAnonymous: boolean;
  requireContactForAnonymous: boolean;
  requireSubject: boolean;
  requireTitle: boolean;
  allowAttachments: boolean;
  maxAttachmentsPerMessage: number;
  maxAttachmentSizeBytes: number;
  allowedAttachmentMimeTypes: string[];
  captureContext: boolean;
  portalAllowlist: string[] | null;
  pageKeyDenylist: string[];
  rateLimitPerIpPerHour: number;
  rateLimitPerUserPerHour: number;
  retentionDays: number | null;
  notifyAdminOnNew: boolean;
  showOnDashboard: boolean;
  /** Show the add-comment button. Hides the button only; who may send feedback is set elsewhere. */
  showCommentAdd: boolean;
  /** Show the comment-list button. The Page comments page stays. */
  showCommentList: boolean;
  dashboardPreviewLimit: number;
  allowSubmitterReplies: boolean;
  maxMessagesPerTicket: number;
  widgetPlacement: FeedbackWidgetPlacement;
  defaultRoutingTarget: FeedbackRoutingTarget;
  allowRoleClaim: boolean;
  notifyRoleOnRoute: boolean;
  /** Days in NEEDS_INFO without a submitter reply before a reminder; 0 = no reminder. */
  needsInfoReminderDays: number;
  /** Days in NEEDS_INFO without a submitter reply before the ticket closes; 0 = never. */
  needsInfoCloseDays: number;
};

/** Option row for Subject (sourced from Base Info at runtime). */
export type FeedbackSubjectOption = {
  id: string;
  label: string;
};

export type FeedbackRoutingRule = {
  id: string;
  priority: number;
  subjectId: string | null;
  portalSlug: string | null;
  target: FeedbackRoutingTarget;
  notifyTarget: boolean;
};

export type PlatformFeedbackConfig = {
  policy: PlatformFeedbackPolicy;
  routingRules: FeedbackRoutingRule[];
};

export type FeedbackAnonymousContact = {
  name?: string;
  email?: string;
  phone?: string;
};

export type FeedbackMetadata = {
  userAgent?: string;
  appVersion?: string;
  locale?: string;
  viewportTier?: string;
  clientIpHash?: string;
  surfaceKind?: FeedbackSurfaceKind;
  surfaceKey?: string;
  surfaceLabel?: string;
  /** Operator-facing location line (pageKey, overlay, route). */
  sourcePath?: string;
  /** Workspace overlay token from `?overlay=` when present. */
  overlay?: string;
  pathname?: string;
  search?: string;
  hash?: string;
};

export type FeedbackAttachmentDto = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
};

export type FeedbackMessageDto = {
  id: string;
  kind: FeedbackMessageKind;
  body: string;
  authorUserId: number | null;
  authorDisplayName: string | null;
  attachments: FeedbackAttachmentDto[];
  createdAt: string;
};

export type FeedbackTicketDto = {
  id: string;
  subjectId: FeedbackSubject;
  subjectLabel: string | null;
  status: FeedbackStatus;
  priority: FeedbackPriority;
  /** Original ticket when `status` is DUPLICATE. */
  duplicateOfId: string | null;
  /** Review date when `status` is DEFERRED. */
  deferredUntil: string | null;
  /** When the ticket last entered NEEDS_INFO (the submitter's turn). */
  needsInfoSince: string | null;
  /** +1 votes; on merge the duplicate's votes and submitter move to the original. */
  voteCount: number;
  /** Whether the viewer has given this ticket a +1. */
  viewerHasVoted: boolean;
  surfaceKind: FeedbackSurfaceKind | null;
  surfaceKey: string | null;
  title: string;
  submittedAt: string;
  submitterUserId: number | null;
  submitterDisplayName: string | null;
  anonymousContact: FeedbackAnonymousContact | null;
  assigneeUserId: number | null;
  assigneeDisplayName: string | null;
  assigneeRoleName: string | null;
  routingRuleId: string | null;
  routedAt: string | null;
  portalSlug: string | null;
  pageKey: string | null;
  route: string | null;
  metadata: FeedbackMetadata | null;
  messageCount: number;
  lastMessageAt: string | null;
  /** Latest non-internal message body for compact list / dashboard previews. */
  lastMessagePreview: string | null;
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
};

export type FeedbackTicketDetailDto = FeedbackTicketDto & {
  messages: FeedbackMessageDto[];
};

export type SubmitFeedbackRequest = {
  subjectId: FeedbackSubject;
  title: string;
  body: string;
  attachmentIds?: string[];
  anonymousContact?: FeedbackAnonymousContact;
  portalSlug?: string | null;
  pageKey?: string | null;
  route?: string | null;
  metadata?: FeedbackMetadata;
  priority?: FeedbackPriority;
  surfaceKind?: FeedbackSurfaceKind | null;
  surfaceKey?: string | null;
  honeypot?: string;
};

export type PostFeedbackMessageRequest = {
  body: string;
  kind?: 'STAFF' | 'INTERNAL' | 'SUBMITTER';
  attachmentIds?: string[];
};

/** A reply under a page comment (#439): the submitter's own reply, or a COMMENT from another viewer. */
export type PostFeedbackPageReplyRequest = {
  body: string;
};

/**
 * Page comments (#439): every ticket of one page, its modals and panels included.
 * `surfaceKey` narrows the list to one modal or panel.
 */
export type FeedbackPageCommentsQuery = {
  /** Omit to list page comments across every page the viewer may see (hub). */
  pageKey?: string;
  surfaceKey?: string;
  limit?: number;
  offset?: number;
};

/**
 * Inbox text tools (#440). Inbox roles only; the results live in the admin's UI and are
 * never stored. `available` is false when no chat-capable AI model is configured.
 */
export type FeedbackTextToolsStatus = {
  available: boolean;
};

export type TranslateFeedbackRequest = {
  language: FeedbackTextToolLanguage;
};

/** The ticket title and each message body, translated; `id` matches `FeedbackMessageDto.id`. */
export type FeedbackTranslationDto = {
  language: FeedbackTextToolLanguage;
  title: string;
  messages: Array<{ id: string; body: string }>;
};

/**
 * Work text prepared from a ticket and its conversation, in Persian. NEEDS_INFO when the
 * comment is too ambiguous to state the work: the questions to ask the submitter instead.
 */
export type FeedbackWorkTextDto =
  | {
    outcome: 'READY';
    title: string;
    description: string;
    acceptanceCriteria: string[];
  }
  | {
    outcome: 'NEEDS_INFO';
    questions: string[];
  };

/**
 * AI triage suggestions for one ticket (#443). Inbox roles only, on the configured chat model.
 * Every field is a suggestion for the admin: nothing here is stored, and the admin applies a
 * suggestion through the normal status change (`updateStatus`) or not at all.
 */
export type FeedbackTriageDto = {
  /** A better-fitting Subject (the ticket's label), or null when the current one fits. */
  subject: { subjectId: FeedbackSubject; label: string; reason: string } | null;
  /** A suggested priority, or null when the model has no opinion. */
  priority: { priority: FeedbackPriority; reason: string } | null;
  /** Existing tickets this one probably duplicates: mark it DUPLICATE of one to merge. */
  duplicates: Array<{ ticketId: string; title: string; status: FeedbackStatus; reason: string }>;
  /** Questions to ask the submitter in NEEDS_INFO; empty when the ticket is clear. */
  questions: string[];
};

export type AssignFeedbackRequest = {
  assigneeUserId?: number | null;
  assigneeRoleName?: string | null;
};

/** One status change; see `feedbackStatusTransitions` for who may move where. */
export type UpdateFeedbackStatusRequest = {
  status: FeedbackStatus;
  priority?: FeedbackPriority;
  /**
   * Required for NEEDS_INFO (the question), REJECTED, DUPLICATE, DEFERRED and REWORK.
   * Posted as a STAFF message (SUBMITTER when the submitter asks for rework).
   */
  note?: string;
  /** Required for DUPLICATE: the original ticket id. */
  duplicateOfId?: string;
  /** Optional for DEFERRED: review date (ISO). */
  deferredUntil?: string | null;
};

export type FeedbackInboxListQuery = {
  bucket: FeedbackInboxBucket;
  pageKey?: string;
  status?: FeedbackStatus;
  priority?: FeedbackPriority;
  surfaceKind?: FeedbackSurfaceKind;
  search?: string;
  limit?: number;
};

export type FeedbackListResponse = {
  success: true;
  items: FeedbackTicketDto[];
  total: number;
  page?: number;
  pageSize?: number;
};

export type FeedbackMineListQuery = {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: FeedbackStatus;
  subjectId?: string;
};

type FeedbackDetailResponse = {
  success: true;
  ticket: FeedbackTicketDetailDto;
};

type FeedbackSubjectsResponse = {
  success: true;
  subjects: FeedbackSubjectOption[];
};

type FeedbackPolicyResponse = {
  success: true;
  config: PlatformFeedbackConfig;
};

type FeedbackAttachmentUploadResponse = {
  success: true;
  attachments: FeedbackAttachmentDto[];
};

export type FeedbackBootPolicy = Pick<
  PlatformFeedbackPolicy,
  | 'enabled'
  | 'allowAuthenticated'
  | 'allowAnonymous'
  | 'showContactFieldsForAnonymous'
  | 'requireSubject'
  | 'allowAttachments'
  | 'widgetPlacement'
  | 'showOnDashboard'
  | 'showCommentAdd'
  | 'showCommentList'
  | 'pageKeyDenylist'
  | 'roleAccess'
> & {
  /** Active Feedback Subject options from Base Info (`100.3`). */
  subjects: FeedbackSubjectOption[];
};

type FeedbackAccessResponse = {
  success: true;
  capabilities: FeedbackCapabilities;
};

type AllowedAttachmentMime = (typeof DEFAULT_ALLOWED_ATTACHMENT_MIME_TYPES)[number];
