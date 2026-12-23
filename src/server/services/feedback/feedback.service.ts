import type { AuthRequestContext } from '../../middleware/auth.middleware';
import { getPlatformFeedbackConfig, savePlatformFeedbackConfig } from '../../db/feedbackSettingsStore';
import { ForeignKeyConstraintError } from 'sequelize';
import type {
  AssignFeedbackRequest,
  FeedbackAnonymousContact,
  FeedbackBootPolicy,
  FeedbackInboxBucket,
  FeedbackMessageDto,
  FeedbackMetadata,
  FeedbackMineListQuery,
  FeedbackPageCommentsQuery,
  FeedbackStatus,
  FeedbackTicketDetailDto,
  FeedbackTicketDto,
  PlatformFeedbackConfig,
  PostFeedbackMessageRequest,
  PostFeedbackPageReplyRequest,
  SubmitFeedbackRequest,
  UpdateFeedbackStatusRequest,
} from '../../../shared/api/contracts/feedback/types';
import {
  FEEDBACK_PRIORITIES,
  FEEDBACK_STATUSES,
} from '../../../shared/api/contracts/feedback/constants';
import type {
  FeedbackCapabilities,
  FeedbackInboxListQuery,
} from '../../../shared/api/contracts/feedback/types';
import { resolveFeedbackCapabilities } from '../../../shared/lib/feedback/feedbackAccessPolicy';
import {
  feedbackStatusNeedsReason,
  feedbackTransitionActor,
  isFeedbackClosedStatus,
  isFeedbackStatus,
  viewerActsAs,
} from '../../../shared/lib/feedback/feedbackStatusTransitions';
import { emitRecordEvent } from '../../domain/record-events/emitRecordEvent';
import {
  feedbackRepository,
  type FeedbackSearchClause,
  type FeedbackTicketFilter,
  type FeedbackTicketRow,
  type UpdateFeedbackTicketInput,
} from '../../domain/feedback/feedbackRepository';
import { invalidatePersonalInboxProjection } from '../personal-inbox/personalInboxProjectionInvalidate';
import { patchPersonalInboxProjectionAttention } from '../personal-inbox/personalInboxProjectionSync';
import { applyRoutingTarget, resolveFeedbackRouting } from './feedbackRouting.service';
import {
  assertFeedbackSubjectCode,
  buildFeedbackLabelMap,
  listFeedbackSubjectOptions,
} from './feedbackBaseInfo.service';
import {
  FeedbackAttachmentError,
  linkAttachmentsToMessage,
  mapAttachmentRows,
  stageFeedbackAttachments,
} from './feedbackAttachment.service';
import {
  notifyFeedbackMessagePosted,
  notifyFeedbackStatusChanged,
  notifyNewFeedbackTicket,
  runFeedbackNotification,
} from './feedbackNotification.service';
import { listAccessiblePageKeys, userCanOpenPage } from './feedbackPageAccess';

export class FeedbackServiceError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'FeedbackServiceError';
  }
}

/** Leaving these clears `resolvedAt`; entering them sets it. */
const RESOLVED_STATUSES = new Set<FeedbackStatus>(['ACCEPTED', 'REJECTED', 'DUPLICATE', 'CLOSED']);

/**
 * Every status change of a ticket goes to base_record_events (AGENTS rule 11), whether a
 * person, a reply or the NEEDS_INFO sweep made it.
 */
export const recordFeedbackStatusChange = async (input: {
  ticketId: bigint | number;
  from: string;
  to: FeedbackStatus;
  actorUserId: number | null;
  reason?: string | null;
  trigger: 'manual' | 'staff-reply' | 'submitter-reply' | 'claim' | 'needs-info-timeout';
  payload?: Record<string, unknown>;
}): Promise<void> => {
  await emitRecordEvent({
    subjectKind: 'base_app_feedback',
    subjectId: String(input.ticketId),
    eventKind: 'status.changed',
    source: 'status-log',
    field: 'status',
    fromValue: { value: input.from },
    toValue: { value: input.to },
    reasonText: input.reason ?? null,
    payload: { trigger: input.trigger, ...(input.payload ?? {}) },
    ...(input.actorUserId === null
      ? { actorKind: 'system' as const, actorUserId: null }
      : { actorUserId: input.actorUserId }),
  });
};

/** Column values that come with entering `to`. */
const statusEntryFields = (
  to: FeedbackStatus,
  actorUserId: number | null,
  now: Date,
): UpdateFeedbackTicketInput & { status: FeedbackStatus } => ({
  status: to,
  needsInfoAt: to === 'NEEDS_INFO' ? now : null,
  needsInfoRemindedAt: null,
  ...(to === 'DEFERRED' ? {} : { deferredUntil: null }),
  ...(to === 'DUPLICATE' ? {} : { duplicateOfId: null }),
  resolvedAt: RESOLVED_STATUSES.has(to) ? now : null,
  resolvedByUserId: RESOLVED_STATUSES.has(to) && actorUserId !== null ? BigInt(actorUserId) : null,
});

const parseTicketId = (value: string | undefined): bigint | null => {
  const raw = value?.trim();
  if (!raw || !/^\d+$/.test(raw)) return null;
  return BigInt(raw);
};

const parseFutureDate = (value: string | null | undefined): Date | null | 'invalid' => {
  if (value === null || value === undefined || value === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'invalid' : date;
};

const MINE_LIST_MAX_PAGE_SIZE = 100;

const buildMineListWhere = (
  auth: AuthRequestContext,
  query: FeedbackMineListQuery,
  matchingSubjectIds: string[] = [],
): FeedbackTicketFilter => {
  const where: FeedbackTicketFilter = {
    submitterUserId: BigInt(auth.userId),
  };

  if (query.status && FEEDBACK_STATUSES.includes(query.status)) {
    where.status = query.status;
  }

  if (query.subjectId?.trim()) {
    where.type = query.subjectId.trim();
  }

  const search = query.search?.trim();
  if (search) {
    const or: FeedbackSearchClause[] = [
      { kind: 'contains', field: 'title', value: search },
      { kind: 'contains', field: 'type', value: search },
    ];
    const upper = search.toUpperCase();
    if (FEEDBACK_STATUSES.includes(upper as (typeof FEEDBACK_STATUSES)[number])) {
      or.push({ kind: 'equals', field: 'status', value: upper });
    }
    if (matchingSubjectIds.length > 0) {
      or.push({ kind: 'in', field: 'type', values: matchingSubjectIds });
    }
    where.searchAnyOf = or;
  }

  return where;
};

type TicketWithRelations = FeedbackTicketRow & {
  submitterUser?: { username: string } | null;
  assigneeUser?: { username: string } | null;
  readCursors?: Array<{ lastReadMessageId: bigint | null }>;
  messages?: Array<{ body: string; kind?: string }>;
  voteCount?: number;
  viewerHasVoted?: boolean;
};

/**
 * Loads the related data: submitter / assignee usernames, optionally the
 * latest non-INTERNAL message and the viewer's read cursor.
 */
const attachTicketRelations = async (
  rows: FeedbackTicketRow[],
  options: { latestPublicMessage?: boolean; readCursorUserId?: number; viewerUserId?: number },
): Promise<TicketWithRelations[]> => {
  if (rows.length === 0) return [];
  const ticketIds = rows.map((row) => row.id);
  const userIds = rows.flatMap((row) => [row.submitterUserId, row.assigneeUserId])
    .filter((id): id is bigint => id !== null);
  const [usernames, voteCounts, votedIds, latestMessages, cursors] = await Promise.all([
    feedbackRepository.findUsernames(userIds),
    feedbackRepository.countVotesByFeedbackIds(ticketIds),
    options.viewerUserId !== undefined
      ? feedbackRepository.findVotedFeedbackIds(ticketIds, BigInt(options.viewerUserId))
      : Promise.resolve(new Set<string>()),
    options.latestPublicMessage
      ? feedbackRepository.findLatestPublicMessages(ticketIds)
      : Promise.resolve(null),
    options.readCursorUserId !== undefined
      ? feedbackRepository.findReadCursors(ticketIds, BigInt(options.readCursorUserId))
      : Promise.resolve(null),
  ]);
  const userOf = (id: bigint | null) => {
    if (id === null) return null;
    const username = usernames.get(String(id));
    return username === undefined ? null : { username };
  };
  return rows.map((row) => {
    const key = String(row.id);
    const withRelations: TicketWithRelations = {
      ...row,
      submitterUser: userOf(row.submitterUserId),
      assigneeUser: userOf(row.assigneeUserId),
      voteCount: voteCounts.get(key) ?? 0,
      viewerHasVoted: votedIds.has(key),
    };
    if (latestMessages) {
      const latest = latestMessages.get(key);
      withRelations.messages = latest ? [{ body: latest.body, kind: latest.kind }] : [];
    }
    if (cursors) {
      const cursor = cursors.get(key);
      withRelations.readCursors = cursor ? [cursor] : [];
    }
    return withRelations;
  });
};

const resolveLastMessagePreview = (
  messages?: Array<{ body: string; kind?: string }>,
): string | null => {
  if (!messages?.length) return null;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.kind === 'INTERNAL') continue;
    const body = message.body?.trim();
    if (body) return body;
  }
  return null;
};

const isFkViolation = (error: unknown): boolean => error instanceof ForeignKeyConstraintError;

const assertUserExists = async (
  userId: number,
  error: { code: string; status: number; message: string },
): Promise<void> => {
  if (!(await feedbackRepository.userExists(BigInt(userId)))) {
    throw new FeedbackServiceError(error.code, error.status, error.message);
  }
};

const toIso = (value: Date | null | undefined): string | null =>
  value ? value.toISOString() : null;

const parseJson = <T>(raw: string | null | undefined): T | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

const isAdmin = (auth: AuthRequestContext | undefined): boolean =>
  Boolean(auth?.roles?.includes('ADMIN') || auth?.role === 'ADMIN');

const userRoles = (auth: AuthRequestContext | undefined): string[] =>
  auth?.roles?.length ? auth.roles : auth?.role ? [auth.role] : [];

export class FeedbackService {
  constructor(private readonly settingsPath: string) {}

  getConfig(): PlatformFeedbackConfig {
    return getPlatformFeedbackConfig(this.settingsPath);
  }

  saveConfig(config: PlatformFeedbackConfig, actorId: number | null): PlatformFeedbackConfig {
    return savePlatformFeedbackConfig(this.settingsPath, config);
  }

  async getBootPolicy(): Promise<FeedbackBootPolicy> {
    const config = this.getConfig();
    const { policy } = config;
    const subjects = await listFeedbackSubjectOptions();
    return {
      enabled: policy.enabled,
      allowAuthenticated: policy.allowAuthenticated,
      allowAnonymous: policy.allowAnonymous,
      showContactFieldsForAnonymous: policy.showContactFieldsForAnonymous,
      requireSubject: policy.requireSubject,
      allowAttachments: policy.allowAttachments,
      widgetPlacement: policy.widgetPlacement,
      showOnDashboard: policy.showOnDashboard,
      showCommentAdd: policy.showCommentAdd,
      showCommentList: policy.showCommentList,
      pageKeyDenylist: policy.pageKeyDenylist,
      roleAccess: policy.roleAccess,
      subjects,
    };
  }

  getCapabilities(auth: AuthRequestContext | undefined): FeedbackCapabilities {
    const { policy } = this.getConfig();
    const roles = userRoles(auth);
    return resolveFeedbackCapabilities(
      policy,
      { roles, userId: auth?.userId ?? null },
    );
  }

  async listSubjects() {
    return listFeedbackSubjectOptions();
  }

  async submitFeedback(
    input: SubmitFeedbackRequest,
    auth: AuthRequestContext | undefined,
    stagedSessionKey: string,
    clientIp?: string,
  ): Promise<{ ticket: FeedbackTicketDetailDto }> {
    const config = this.getConfig();
    const { policy } = config;

    if (!policy.enabled) {
      throw new FeedbackServiceError('FEEDBACK_DISABLED', 403, 'Feedback is disabled.');
    }
    if (input.honeypot) {
      throw new FeedbackServiceError('FEEDBACK_REJECTED', 400, 'Submission rejected.');
    }

    const isAuthenticated = Boolean(auth?.userId);
    if (isAuthenticated && !policy.allowAuthenticated) {
      throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'Authenticated feedback is disabled.');
    }
    if (!isAuthenticated && !policy.allowAnonymous) {
      throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'Anonymous feedback is disabled.');
    }

    const capabilities = resolveFeedbackCapabilities(policy, {
      roles: userRoles(auth),
      userId: auth?.userId ?? null,
    }, { pageKey: input.pageKey ?? null });
    if (isAuthenticated && !capabilities.canSubmit) {
      throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'Your role cannot submit feedback.');
    }

    const priority = input.priority && FEEDBACK_PRIORITIES.includes(input.priority)
      ? input.priority
      : 'NORMAL';

    if (policy.requireSubject && !input.subjectId?.trim()) {
      throw new FeedbackServiceError('FEEDBACK_VALIDATION', 400, 'Subject is required.');
    }
    if (policy.requireTitle && !input.title?.trim()) {
      throw new FeedbackServiceError('FEEDBACK_VALIDATION', 400, 'Title is required.');
    }
    if (!input.body?.trim() && !(input.attachmentIds?.length)) {
      throw new FeedbackServiceError('FEEDBACK_VALIDATION', 400, 'Message or attachment is required.');
    }

    try {
      await assertFeedbackSubjectCode(input.subjectId);
    } catch (error) {
      throw new FeedbackServiceError(
        'FEEDBACK_VALIDATION',
        400,
        error instanceof Error ? error.message : 'Invalid feedback subject.',
      );
    }

    const routing = resolveFeedbackRouting(config, {
      subjectId: input.subjectId,
      portalSlug: input.portalSlug ?? null,
    });
    const assignment = applyRoutingTarget(routing.target);

    if (isAuthenticated) {
      await assertUserExists(auth!.userId, {
        code: 'FEEDBACK_SESSION_INVALID',
        status: 401,
        message: 'Your session is no longer valid. Please sign in again.',
      });
    }
    if (assignment.assigneeUserId != null) {
      await assertUserExists(assignment.assigneeUserId, {
        code: 'FEEDBACK_ROUTING_INVALID',
        status: 400,
        message: 'Feedback routing is misconfigured. Please contact an administrator.',
      });
    }

    const metadata: FeedbackMetadata = {
      ...(input.metadata ?? {}),
      surfaceKind: input.surfaceKind ?? input.metadata?.surfaceKind,
      surfaceKey: input.surfaceKey ?? input.metadata?.surfaceKey,
      clientIpHash: clientIp ? Buffer.from(clientIp).toString('base64url').slice(0, 32) : undefined,
    };

    const surfaceKind = input.surfaceKind ?? metadata.surfaceKind ?? null;
    const surfaceKey = input.surfaceKey ?? metadata.surfaceKey ?? null;

    let ticket;
    try {
      ticket = await feedbackRepository.createTicket({
        type: input.subjectId,
        title: input.title.trim(),
        priority,
        surfaceKind,
        surfaceKey,
        submitterUserId: isAuthenticated ? BigInt(auth!.userId) : null,
        anonymousContactJson: !isAuthenticated && input.anonymousContact
          ? JSON.stringify(input.anonymousContact)
          : null,
        assigneeUserId: assignment.assigneeUserId ? BigInt(assignment.assigneeUserId) : null,
        assigneeRoleName: assignment.assigneeRoleName,
        routingRuleId: routing.routingRuleId,
        routedAt: new Date(),
        portalSlug: input.portalSlug ?? null,
        pageKey: input.pageKey ?? null,
        route: input.route ?? null,
        metadataJson: policy.captureContext ? JSON.stringify(metadata) : null,
        messageCount: 1,
        lastMessageAt: new Date(),
      });
    } catch (error) {
      if (isFkViolation(error)) {
        throw new FeedbackServiceError(
          'FEEDBACK_REFERENCE_INVALID',
          400,
          'Feedback could not be saved. Please sign in again or contact support.',
        );
      }
      throw error;
    }

    const message = await feedbackRepository.createMessage({
      feedbackId: ticket.id,
      kind: 'SUBMITTER',
      body: input.body.trim(),
      authorUserId: isAuthenticated ? BigInt(auth!.userId) : null,
    });

    if (input.attachmentIds?.length) {
      await linkAttachmentsToMessage({
        attachmentIds: input.attachmentIds,
        feedbackId: ticket.id,
        messageId: message.id,
        stagedSessionKey,
        uploaderUserId: auth?.userId ?? null,
      });
    }

    runFeedbackNotification(
      () => notifyNewFeedbackTicket({
        config,
        routing,
        ticketId: Number(ticket.id),
        title: input.title.trim(),
        submitterUserId: isAuthenticated ? auth!.userId : null,
        assigneeUserId: assignment.assigneeUserId,
        assigneeRoleName: assignment.assigneeRoleName,
      }),
      'notifyNewFeedbackTicket',
    );

    return {
      ticket: await this.getTicketDetail(Number(ticket.id), auth, {
        skipViewAuth: !isAuthenticated,
      }),
    };
  }

  async stageAttachments(
    files: Array<{ fileName: string; mimeType: string; buffer: Buffer }>,
    auth: AuthRequestContext | undefined,
    stagedSessionKey: string,
  ) {
    const policy = this.getConfig().policy;
    if (!policy.enabled) {
      throw new FeedbackServiceError('FEEDBACK_DISABLED', 403, 'Feedback is disabled.');
    }
    try {
      return await stageFeedbackAttachments(files.map((file) => ({
        ...file,
        uploadedByUserId: auth?.userId ?? null,
        stagedSessionKey,
        policy,
      })));
    } catch (error) {
      if (error instanceof FeedbackAttachmentError) {
        throw new FeedbackServiceError(error.code, 400, error.message);
      }
      throw error;
    }
  }

  async listMine(
    auth: AuthRequestContext,
    query: FeedbackMineListQuery | number = {},
  ): Promise<{ items: FeedbackTicketDto[]; total: number; page: number; pageSize: number }> {
    const normalizedQuery: FeedbackMineListQuery = typeof query === 'number'
      ? { page: 1, pageSize: query }
      : query;
    const pageSize = Math.min(
      Math.max(normalizedQuery.pageSize ?? 20, 1),
      MINE_LIST_MAX_PAGE_SIZE,
    );
    const page = Math.max(normalizedQuery.page ?? 1, 1);
    const skip = (page - 1) * pageSize;
    const search = normalizedQuery.search?.trim().toLowerCase() ?? '';
    const subjects = search ? await listFeedbackSubjectOptions() : [];
    const matchingSubjectIds = subjects
      .filter((subject) => subject.label.toLowerCase().includes(search))
      .map((subject) => subject.id);
    const where = buildMineListWhere(auth, normalizedQuery, matchingSubjectIds);

    const [ticketRows, total] = await Promise.all([
      feedbackRepository.findTickets({
        filter: where,
        orderBy: 'lastMessageAt',
        limit: pageSize,
        offset: skip,
      }),
      feedbackRepository.countTickets(where),
    ]);
    const rows = await attachTicketRelations(ticketRows, {
      latestPublicMessage: true,
      readCursorUserId: auth.userId,
      viewerUserId: auth.userId,
    });

    const labelMap = await buildFeedbackLabelMap(rows.map((row) => row.type));
    const items = await Promise.all(rows.map((row) => this.mapTicketRow(row, auth, labelMap)));
    return { items, total, page, pageSize };
  }

  async listAdmin(
    auth: AuthRequestContext,
    query: FeedbackInboxListQuery,
  ): Promise<{ items: FeedbackTicketDto[]; total: number }> {
    const capabilities = this.getCapabilities(auth);
    if (!capabilities.canViewInbox) {
      throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'Inbox not allowed.');
    }
    const roles = userRoles(auth);
    const admin = isAdmin(auth) || capabilities.canViewInbox;
    const bucket = query.bucket;
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);
    let where: FeedbackTicketFilter = {};

    if (bucket === 'ALL' && admin) {
      where = {};
    } else if (bucket === 'UNASSIGNED' && admin) {
      where = { unassigned: true };
    } else if (bucket === 'ASSIGNED_TO_ME') {
      where = { assigneeUserId: BigInt(auth.userId) };
    } else if (bucket === 'MY_ROLE_QUEUE') {
      where = { roleQueue: { roles, userId: BigInt(auth.userId) } };
    } else if (admin) {
      where = {};
    } else {
      throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'Inbox bucket not allowed.');
    }

    if (query.pageKey?.trim()) {
      where.pageKey = query.pageKey.trim();
    }
    if (query.status && FEEDBACK_STATUSES.includes(query.status)) {
      where.status = query.status;
    }
    if (query.priority && FEEDBACK_PRIORITIES.includes(query.priority)) {
      where.priority = query.priority;
    }
    if (query.surfaceKind) {
      where.surfaceKind = query.surfaceKind;
    }
    const search = query.search?.trim();
    if (search) {
      where.searchAnyOf = [
        { kind: 'contains', field: 'title', value: search },
        { kind: 'contains', field: 'surfaceKey', value: search },
      ];
    }

    const ticketRows = await feedbackRepository.findTickets({
      filter: where,
      orderBy: 'lastMessageAt',
      limit,
    });
    const rows = await attachTicketRelations(ticketRows, {
      readCursorUserId: auth.userId,
      viewerUserId: auth.userId,
    });
    const total = await feedbackRepository.countTickets(where);
    const labelMap = await buildFeedbackLabelMap(rows.map((row) => row.type));
    const items = await Promise.all(rows.map((row) => this.mapTicketRow(row, auth, labelMap)));
    return { items, total };
  }

  /**
   * Page comments (#439): every ticket of the page, its modals and panels included, for
   * anyone who may open the page. `surfaceKey` narrows the list to one modal or panel.
   */
  async listPageComments(
    auth: AuthRequestContext,
    query: FeedbackPageCommentsQuery,
  ): Promise<{ items: FeedbackTicketDto[]; total: number }> {
    this.assertFeedbackEnabled();
    const pageKey = query.pageKey?.trim();
    const inbox = this.getCapabilities(auth).canViewInbox;
    const limit = Math.min(Math.max(query.limit ?? 30, 1), 100);
    const offset = Math.max(query.offset ?? 0, 0);

    let where: FeedbackTicketFilter;
    if (pageKey) {
      if (!inbox && !userCanOpenPage(pageKey, auth)) {
        throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'You cannot open this page.');
      }
      where = { pageKey };
    } else {
      where = { pageKeyIsSet: true };
      if (!inbox) {
        where.pageCommentsVisibleTo = {
          submitterUserId: BigInt(auth.userId),
          pageKeys: listAccessiblePageKeys(auth),
        };
      }
    }
    if (query.surfaceKey?.trim()) where.surfaceKey = query.surfaceKey.trim();

    const ticketRows = await feedbackRepository.findTickets({
      filter: where,
      orderBy: 'submittedAt',
      limit,
      offset,
    });
    const rows = await attachTicketRelations(ticketRows, {
      latestPublicMessage: true,
      viewerUserId: auth.userId,
    });
    const total = await feedbackRepository.countTickets(where);
    const [labelMap, displayNames] = await Promise.all([
      buildFeedbackLabelMap(rows.map((row) => row.type)),
      feedbackRepository.findUserDisplayNames(
        rows.map((row) => row.submitterUserId).filter((id): id is bigint => id !== null),
      ),
    ]);
    const items = await Promise.all(rows.map(async (row) => this.toPageCommentDto(
      await this.mapTicketRow(row, auth, labelMap),
      { inbox, displayNames },
    )));
    return { items, total };
  }

  /** One page comment with its replies, as a page viewer may see it (#439). */
  async getPageComment(ticketId: number, auth: AuthRequestContext): Promise<FeedbackTicketDetailDto> {
    const row = await this.findPageCommentRow(ticketId, auth);
    return this.buildPageCommentDetail(row, auth);
  }

  /**
   * A reply under a page comment: the submitter's own reply goes through `postMessage`
   * (so NEEDS_INFO hands back to staff); anyone else posts a COMMENT.
   */
  async postPageReply(
    ticketId: number,
    input: PostFeedbackPageReplyRequest,
    auth: AuthRequestContext,
    stagedSessionKey: string,
  ): Promise<FeedbackTicketDetailDto> {
    const row = await this.findPageCommentRow(ticketId, auth);
    this.assertCanParticipate(row, auth);
    const body = typeof input?.body === 'string' ? input.body.trim() : '';
    if (!body) {
      throw new FeedbackServiceError('FEEDBACK_VALIDATION', 400, 'Message is required.');
    }
    if (this.isSubmitter(row, auth)) {
      await this.postMessage(ticketId, { body, kind: 'SUBMITTER' }, auth, stagedSessionKey);
      return this.getPageComment(ticketId, auth);
    }
    if (row.messageCount >= this.getConfig().policy.maxMessagesPerTicket) {
      throw new FeedbackServiceError('FEEDBACK_THREAD_FULL', 400, 'This thread has reached its message limit.');
    }
    await feedbackRepository.createMessage({
      feedbackId: row.id,
      kind: 'COMMENT',
      body,
      authorUserId: BigInt(auth.userId),
    });
    await feedbackRepository.incrementTicketMessageCount(row.id, { lastMessageAt: new Date() });
    runFeedbackNotification(
      () => notifyFeedbackMessagePosted({
        ticketId,
        ticketTitle: row.title,
        kind: 'COMMENT',
        messageBody: body,
        authorUserId: auth.userId,
        submitterUserId: row.submitterUserId ? Number(row.submitterUserId) : null,
        assigneeUserId: row.assigneeUserId ? Number(row.assigneeUserId) : null,
        assigneeRoleName: row.assigneeRoleName,
      }),
      'notifyFeedbackMessagePosted',
    );
    return this.getPageComment(ticketId, auth);
  }

  /** +1 on someone else's page comment, or take it back. Voters follow the ticket (SHIPPED notice). */
  async setPageVote(
    ticketId: number,
    voted: boolean,
    auth: AuthRequestContext,
  ): Promise<FeedbackTicketDetailDto> {
    const row = await this.findPageCommentRow(ticketId, auth);
    if (this.isSubmitter(row, auth)) {
      throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'You cannot vote on your own feedback.');
    }
    if (voted) {
      this.assertCanParticipate(row, auth);
      await feedbackRepository.addVote(row.id, BigInt(auth.userId));
    } else {
      await feedbackRepository.removeVote(row.id, BigInt(auth.userId));
    }
    return this.getPageComment(ticketId, auth);
  }

  async getTicketDetail(
    ticketId: number,
    auth?: AuthRequestContext,
    options?: { skipViewAuth?: boolean },
  ): Promise<FeedbackTicketDetailDto> {
    const ticketRow = await feedbackRepository.findTicketById(BigInt(ticketId));
    if (!ticketRow) {
      throw new FeedbackServiceError('FEEDBACK_NOT_FOUND', 404, 'Feedback not found.');
    }
    if (!options?.skipViewAuth) {
      this.assertCanView(ticketRow, auth);
    }
    const [row] = await attachTicketRelations(
      [ticketRow],
      auth ? { readCursorUserId: auth.userId, viewerUserId: auth.userId } : {},
    );

    const includeInternal = isAdmin(auth) || this.canRespond(row, auth);
    const messageRows = (await feedbackRepository.listMessages(row.id))
      .filter((message) => includeInternal || message.kind !== 'INTERNAL');
    const [authorNames, attachmentRows] = await Promise.all([
      feedbackRepository.findUsernames(
        messageRows.map((message) => message.authorUserId).filter((id): id is bigint => id !== null),
      ),
      feedbackRepository.listAttachmentsByMessageIds(messageRows.map((message) => message.id)),
    ]);
    const messages: FeedbackMessageDto[] = messageRows.map((message) => ({
      id: String(message.id),
      kind: message.kind as FeedbackMessageDto['kind'],
      body: message.body,
      authorUserId: message.authorUserId ? Number(message.authorUserId) : null,
      authorDisplayName: (message.authorUserId !== null ? authorNames.get(String(message.authorUserId)) : undefined)
        ?? (message.kind === 'SUBMITTER' ? 'Submitter' : 'Staff'),
      attachments: mapAttachmentRows(attachmentRows.filter((attachment) => attachment.messageId === message.id)),
      createdAt: message.createdAt.toISOString(),
    }));

    const labelMap = await buildFeedbackLabelMap([row.type]);
    const ticket = await this.mapTicketRow(row, auth, labelMap);
    return { ...ticket, messages };
  }

  async postMessage(
    ticketId: number,
    input: PostFeedbackMessageRequest,
    auth: AuthRequestContext,
    stagedSessionKey: string,
  ): Promise<FeedbackTicketDetailDto> {
    const row = await feedbackRepository.findTicketById(BigInt(ticketId));
    if (!row) throw new FeedbackServiceError('FEEDBACK_NOT_FOUND', 404, 'Feedback not found.');

    const config = this.getConfig().policy;
    const kind = input.kind ?? (this.isSubmitter(row, auth) ? 'SUBMITTER' : 'STAFF');
    if (!(['SUBMITTER', 'STAFF', 'INTERNAL'] as const).includes(kind)) {
      throw new FeedbackServiceError('FEEDBACK_VALIDATION', 400, 'Invalid message kind.');
    }

    if (kind === 'INTERNAL' && !isAdmin(auth)) {
      throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'Internal notes require admin.');
    }
    if (kind === 'SUBMITTER') {
      if (!this.isSubmitter(row, auth)) {
        throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'Only the submitter can reply.');
      }
      if (!config.allowSubmitterReplies || isFeedbackClosedStatus(row.status)) {
        throw new FeedbackServiceError('FEEDBACK_CLOSED', 400, 'This feedback thread is closed.');
      }
    } else if (!this.canRespond(row, auth) && !isAdmin(auth)) {
      throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'You cannot reply to this feedback.');
    }

    if (!input.body?.trim() && !(input.attachmentIds?.length)) {
      throw new FeedbackServiceError('FEEDBACK_VALIDATION', 400, 'Message or attachment is required.');
    }

    const message = await feedbackRepository.createMessage({
      feedbackId: row.id,
      kind,
      body: input.body.trim(),
      authorUserId: BigInt(auth.userId),
    });

    if (input.attachmentIds?.length) {
      await linkAttachmentsToMessage({
        attachmentIds: input.attachmentIds,
        feedbackId: row.id,
        messageId: message.id,
        stagedSessionKey,
        uploaderUserId: auth.userId,
      });
    }

    await feedbackRepository.incrementTicketMessageCount(row.id, { lastMessageAt: new Date() });

    // A staff reply starts the review; the submitter's reply hands NEEDS_INFO back to staff.
    const autoMove: { to: FeedbackStatus; trigger: 'staff-reply' | 'submitter-reply' } | null =
      row.status === 'NEW' && kind === 'STAFF'
        ? { to: 'UNDER_REVIEW', trigger: 'staff-reply' }
        : row.status === 'NEEDS_INFO' && kind === 'SUBMITTER'
          ? { to: 'UNDER_REVIEW', trigger: 'submitter-reply' }
          : null;
    if (autoMove) {
      const moved = await feedbackRepository.transitionTicket(
        row.id,
        row.status,
        statusEntryFields(autoMove.to, auth.userId, new Date()),
      );
      if (moved) {
        await recordFeedbackStatusChange({
          ticketId: row.id,
          from: row.status,
          to: autoMove.to,
          actorUserId: auth.userId,
          trigger: autoMove.trigger,
        });
      }
    }

    runFeedbackNotification(
      () => notifyFeedbackMessagePosted({
        ticketId,
        ticketTitle: row.title,
        kind,
        messageBody: input.body.trim(),
        authorUserId: auth.userId,
        submitterUserId: row.submitterUserId ? Number(row.submitterUserId) : null,
        assigneeUserId: row.assigneeUserId ? Number(row.assigneeUserId) : null,
        assigneeRoleName: row.assigneeRoleName,
      }),
      'notifyFeedbackMessagePosted',
    );

    return this.getTicketDetail(ticketId, auth);
  }

  async claimTicket(ticketId: number, auth: AuthRequestContext): Promise<FeedbackTicketDetailDto> {
    const row = await feedbackRepository.findTicketById(BigInt(ticketId));
    if (!row) throw new FeedbackServiceError('FEEDBACK_NOT_FOUND', 404, 'Feedback not found.');
    if (!row.assigneeRoleName || !userRoles(auth).includes(row.assigneeRoleName)) {
      throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'You cannot claim this feedback.');
    }
    if (row.assigneeUserId && row.assigneeUserId !== BigInt(auth.userId)) {
      throw new FeedbackServiceError('FEEDBACK_ALREADY_CLAIMED', 409, 'Feedback is already claimed.');
    }
    await feedbackRepository.updateTicket(row.id, {
      assigneeUserId: BigInt(auth.userId),
      claimedByUserId: BigInt(auth.userId),
      claimedAt: new Date(),
    });
    if (row.status === 'NEW') {
      const moved = await feedbackRepository.transitionTicket(
        row.id,
        'NEW',
        statusEntryFields('UNDER_REVIEW', auth.userId, new Date()),
      );
      if (moved) {
        await recordFeedbackStatusChange({
          ticketId: row.id,
          from: 'NEW',
          to: 'UNDER_REVIEW',
          actorUserId: auth.userId,
          trigger: 'claim',
        });
      }
    }
    return this.getTicketDetail(ticketId, auth);
  }

  async assignTicket(
    ticketId: number,
    input: AssignFeedbackRequest,
    auth: AuthRequestContext,
  ): Promise<FeedbackTicketDetailDto> {
    if (!isAdmin(auth)) {
      throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'Only admins can reassign feedback.');
    }
    await feedbackRepository.updateTicket(BigInt(ticketId), {
      assigneeUserId: input.assigneeUserId ? BigInt(input.assigneeUserId) : null,
      assigneeRoleName: input.assigneeRoleName ?? null,
      manuallyAssignedByUserId: BigInt(auth.userId),
      routingRuleId: null,
    });
    return this.getTicketDetail(ticketId, auth);
  }

  /**
   * The one way to change a ticket's status by hand (#438). Checks the move against
   * `feedbackStatusTransitions`, requires a reason where the lifecycle asks for one (posted
   * as a message), merges duplicates, records the change and notifies.
   */
  async updateStatus(
    ticketId: number,
    input: UpdateFeedbackStatusRequest,
    auth: AuthRequestContext,
  ): Promise<FeedbackTicketDetailDto> {
    const row = await feedbackRepository.findTicketById(BigInt(ticketId));
    if (!row) throw new FeedbackServiceError('FEEDBACK_NOT_FOUND', 404, 'Feedback not found.');
    this.assertCanView(row, auth);

    const to = input?.status;
    if (!isFeedbackStatus(to)) {
      throw new FeedbackServiceError('FEEDBACK_VALIDATION', 400, 'Invalid status.');
    }
    if (input.priority !== undefined && !FEEDBACK_PRIORITIES.includes(input.priority)) {
      throw new FeedbackServiceError('FEEDBACK_VALIDATION', 400, 'Invalid priority.');
    }
    const from = row.status as FeedbackStatus;
    const capabilities = this.getCapabilities(auth);
    const isSubmitter = this.isSubmitter(row, auth);

    if (to === from) {
      if (input.priority === undefined || !capabilities.canTriage) {
        throw new FeedbackServiceError('FEEDBACK_VALIDATION', 400, `The ticket is already ${from}.`);
      }
      await feedbackRepository.updateTicket(row.id, { priority: input.priority });
      return this.getTicketDetail(ticketId, auth);
    }

    const actor = feedbackTransitionActor(from, to);
    if (!actor) {
      throw new FeedbackServiceError('FEEDBACK_TRANSITION_INVALID', 409, `Cannot move feedback from ${from} to ${to}.`);
    }
    if (!viewerActsAs(actor, { capabilities, isSubmitter })) {
      throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, `You cannot move this feedback to ${to}.`);
    }
    if (input.priority !== undefined && !capabilities.canTriage) {
      throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'You cannot change the priority.');
    }

    const note = typeof input.note === 'string' ? input.note.trim() : '';
    if (feedbackStatusNeedsReason(to) && !note) {
      throw new FeedbackServiceError('FEEDBACK_REASON_REQUIRED', 400, `A reason is required for ${to}.`);
    }

    const now = new Date();
    const data = statusEntryFields(to, auth.userId, now);
    if (input.priority !== undefined) data.priority = input.priority;

    let original: FeedbackTicketRow | null = null;
    if (to === 'DUPLICATE') {
      const originalId = parseTicketId(input.duplicateOfId);
      if (originalId === null) {
        throw new FeedbackServiceError('FEEDBACK_VALIDATION', 400, 'The original ticket is required for DUPLICATE.');
      }
      if (originalId === row.id) {
        throw new FeedbackServiceError('FEEDBACK_VALIDATION', 400, 'A ticket cannot duplicate itself.');
      }
      original = await feedbackRepository.findTicketById(originalId);
      if (!original) {
        throw new FeedbackServiceError('FEEDBACK_VALIDATION', 400, 'The original ticket was not found.');
      }
      if (original.status === 'DUPLICATE') {
        throw new FeedbackServiceError(
          'FEEDBACK_VALIDATION',
          400,
          'The original ticket is itself a duplicate; link to its original instead.',
        );
      }
      data.duplicateOfId = originalId;
    }
    if (to === 'DEFERRED') {
      const deferredUntil = parseFutureDate(input.deferredUntil);
      if (deferredUntil === 'invalid') {
        throw new FeedbackServiceError('FEEDBACK_VALIDATION', 400, 'Invalid review date.');
      }
      data.deferredUntil = deferredUntil;
    }

    const moved = await feedbackRepository.transitionTicket(row.id, from, data);
    if (!moved) {
      throw new FeedbackServiceError(
        'FEEDBACK_STATUS_CONFLICT',
        409,
        'The feedback changed while you were working on it. Reload and try again.',
      );
    }

    if (note) {
      // The submitter's own rework reason is their message; everything else is a STAFF
      // message, which the submitter and (with #439) every page viewer can read.
      const kind = actor === 'accept' && isSubmitter ? 'SUBMITTER' : 'STAFF';
      await feedbackRepository.createMessage({
        feedbackId: row.id,
        kind,
        body: note,
        authorUserId: BigInt(auth.userId),
      });
      await feedbackRepository.incrementTicketMessageCount(row.id, { lastMessageAt: now });
    }

    let movedVoterIds: bigint[] = [];
    if (original) {
      movedVoterIds = await this.mergeVotesIntoOriginal(row, original);
    }

    await recordFeedbackStatusChange({
      ticketId: row.id,
      from,
      to,
      actorUserId: auth.userId,
      reason: note || null,
      trigger: 'manual',
      payload: {
        ...(original ? { duplicateOfId: String(original.id), movedVoterCount: movedVoterIds.length } : {}),
        ...(to === 'DEFERRED' && data.deferredUntil ? { deferredUntil: data.deferredUntil.toISOString() } : {}),
      },
    });

    const voterIds = to === 'SHIPPED'
      ? (await feedbackRepository.listVoterIds(row.id)).map(Number)
      : [];
    runFeedbackNotification(
      () => notifyFeedbackStatusChanged({
        ticketId,
        ticketTitle: row.title,
        to,
        reason: note || null,
        actorUserId: auth.userId,
        submitterUserId: row.submitterUserId ? Number(row.submitterUserId) : null,
        assigneeUserId: row.assigneeUserId ? Number(row.assigneeUserId) : null,
        assigneeRoleName: row.assigneeRoleName,
        voterUserIds: voterIds,
        duplicateOfId: original ? Number(original.id) : null,
        pageRoute: row.route,
      }),
      'notifyFeedbackStatusChanged',
    );

    return this.getTicketDetail(ticketId, auth);
  }

  /**
   * DUPLICATE: the duplicate's voters, and its submitter, become +1 votes on the original
   * (nobody votes on their own ticket). Returns the user ids that were moved.
   */
  private async mergeVotesIntoOriginal(
    duplicate: FeedbackTicketRow,
    original: FeedbackTicketRow,
  ): Promise<bigint[]> {
    const followers = await feedbackRepository.listVoterIds(duplicate.id);
    if (duplicate.submitterUserId !== null) followers.push(duplicate.submitterUserId);
    const moved: bigint[] = [];
    for (const userId of new Set(followers)) {
      if (original.submitterUserId !== null && userId === original.submitterUserId) continue;
      if (await feedbackRepository.addVote(original.id, userId)) moved.push(userId);
    }
    await feedbackRepository.deleteVotes(duplicate.id);
    return moved;
  }

  async markRead(ticketId: number, auth: AuthRequestContext): Promise<void> {
    const row = await feedbackRepository.findTicketById(BigInt(ticketId));
    if (!row) throw new FeedbackServiceError('FEEDBACK_NOT_FOUND', 404, 'Feedback not found.');
    this.assertCanView(row, auth);
    const unreadKinds: Array<'STAFF' | 'SUBMITTER'> = this.isSubmitter(row, auth)
      ? ['STAFF']
      : ['STAFF', 'SUBMITTER'];
    const lastMessageId = await feedbackRepository.findLatestMessageIdByKinds(row.id, unreadKinds);
    await feedbackRepository.upsertReadCursor({
      feedbackId: row.id,
      userId: BigInt(auth.userId),
      lastReadMessageId: lastMessageId,
    });
    await patchPersonalInboxProjectionAttention(auth.userId, `feedback:${ticketId}`, 'none');
    invalidatePersonalInboxProjection(auth.userId);
  }

  async markUnread(ticketId: number, auth: AuthRequestContext): Promise<void> {
    const row = await feedbackRepository.findTicketById(BigInt(ticketId));
    if (!row) throw new FeedbackServiceError('FEEDBACK_NOT_FOUND', 404, 'Feedback not found.');
    this.assertCanView(row, auth);
    await feedbackRepository.deleteReadCursor(row.id, BigInt(auth.userId));
    await patchPersonalInboxProjectionAttention(auth.userId, `feedback:${ticketId}`, 'unread');
    invalidatePersonalInboxProjection(auth.userId);
  }

  /** Inbox text tools (#440) are for Inbox roles only. */
  assertInboxRole(auth: AuthRequestContext | undefined): void {
    if (!auth) throw new FeedbackServiceError('FEEDBACK_UNAUTHORIZED', 401, 'Authentication required.');
    this.assertFeedbackEnabled();
    if (!this.getCapabilities(auth).canViewInbox) {
      throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'Inbox not allowed.');
    }
  }

  /** The ticket and the conversation this Inbox viewer may read, for the text tools (#440). */
  async getTicketForTextTools(ticketId: number, auth: AuthRequestContext): Promise<FeedbackTicketDetailDto> {
    this.assertInboxRole(auth);
    if (!Number.isInteger(ticketId) || ticketId <= 0) {
      throw new FeedbackServiceError('FEEDBACK_NOT_FOUND', 404, 'Feedback not found.');
    }
    return this.getTicketDetail(ticketId, auth);
  }

  /**
   * Tickets the AI triage (#443) may suggest as the original of `ticketId`: the newest tickets
   * of the same page, then the newest overall, never the ticket itself or another duplicate.
   */
  async listTriageCandidates(
    ticketId: number,
    auth: AuthRequestContext,
    limit = 40,
  ): Promise<FeedbackTicketDto[]> {
    this.assertInboxRole(auth);
    const row = Number.isInteger(ticketId) && ticketId > 0
      ? await feedbackRepository.findTicketById(BigInt(ticketId))
      : null;
    if (!row) throw new FeedbackServiceError('FEEDBACK_NOT_FOUND', 404, 'Feedback not found.');
    const [samePage, recent] = await Promise.all([
      row.pageKey
        ? feedbackRepository.findTickets({ filter: { pageKey: row.pageKey }, orderBy: 'submittedAt', limit })
        : Promise.resolve([]),
      feedbackRepository.findTickets({ filter: {}, orderBy: 'submittedAt', limit }),
    ]);
    const seen = new Set<string>([String(row.id)]);
    const candidates: FeedbackTicketRow[] = [];
    for (const candidate of [...samePage, ...recent]) {
      const key = String(candidate.id);
      if (seen.has(key) || candidate.status === 'DUPLICATE') continue;
      seen.add(key);
      candidates.push(candidate);
      if (candidates.length >= limit) break;
    }
    const rows = await attachTicketRelations(candidates, { latestPublicMessage: true });
    const labelMap = await buildFeedbackLabelMap(rows.map((candidate) => candidate.type));
    // No viewer: unread counts do not matter here and would cost a query per candidate.
    return Promise.all(rows.map((candidate) => this.mapTicketRow(candidate, undefined, labelMap)));
  }

  private assertFeedbackEnabled(): void {
    if (!this.getConfig().policy.enabled) {
      throw new FeedbackServiceError('FEEDBACK_DISABLED', 403, 'Feedback is disabled.');
    }
  }

  /** The ticket, when the viewer may open its page (or works the Inbox, or wrote it). */
  private async findPageCommentRow(ticketId: number, auth: AuthRequestContext): Promise<FeedbackTicketRow> {
    this.assertFeedbackEnabled();
    const row = await feedbackRepository.findTicketById(BigInt(ticketId));
    if (!row || !row.pageKey) {
      throw new FeedbackServiceError('FEEDBACK_NOT_FOUND', 404, 'Feedback not found.');
    }
    if (
      !this.getCapabilities(auth).canViewInbox
      && !this.isSubmitter(row, auth)
      && !userCanOpenPage(row.pageKey, auth)
    ) {
      throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'You cannot open this page.');
    }
    return row;
  }

  /** Replies and votes: the viewer may submit feedback on this page, and the ticket is open. */
  private assertCanParticipate(row: FeedbackTicketRow, auth: AuthRequestContext): void {
    const { policy } = this.getConfig();
    const capabilities = resolveFeedbackCapabilities(
      policy,
      { roles: userRoles(auth), userId: auth.userId },
      { pageKey: row.pageKey },
    );
    if (!capabilities.canSubmit) {
      throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'You cannot take part in feedback here.');
    }
    if (isFeedbackClosedStatus(row.status)) {
      throw new FeedbackServiceError('FEEDBACK_CLOSED', 400, 'This feedback thread is closed.');
    }
  }

  /**
   * What a page viewer sees (#439): STAFF replies and COMMENTs, never INTERNAL notes; files,
   * contact details, capture metadata and routing only for Inbox roles. Names are display names.
   */
  private toPageCommentDto<T extends FeedbackTicketDto>(
    ticket: T,
    context: { inbox: boolean; displayNames: Map<string, string> },
  ): T {
    const submitterDisplayName = ticket.submitterUserId !== null
      ? context.displayNames.get(String(ticket.submitterUserId)) ?? null
      : null;
    if (context.inbox) {
      return { ...ticket, submitterDisplayName: submitterDisplayName ?? ticket.submitterDisplayName };
    }
    return {
      ...ticket,
      submitterDisplayName,
      anonymousContact: null,
      metadata: null,
      assigneeUserId: null,
      assigneeDisplayName: null,
      assigneeRoleName: null,
      routingRuleId: null,
      routedAt: null,
      unreadCount: 0,
    };
  }

  private async buildPageCommentDetail(
    ticketRow: FeedbackTicketRow,
    auth: AuthRequestContext,
  ): Promise<FeedbackTicketDetailDto> {
    const inbox = this.getCapabilities(auth).canViewInbox;
    const [row] = await attachTicketRelations([ticketRow], { viewerUserId: auth.userId });
    const messageRows = (await feedbackRepository.listMessages(row.id))
      .filter((message) => inbox || message.kind !== 'INTERNAL');
    const authorIds = messageRows.map((message) => message.authorUserId)
      .concat(row.submitterUserId)
      .filter((id): id is bigint => id !== null);
    const [displayNames, attachmentRows, labelMap] = await Promise.all([
      feedbackRepository.findUserDisplayNames(authorIds),
      inbox
        ? feedbackRepository.listAttachmentsByMessageIds(messageRows.map((message) => message.id))
        : Promise.resolve([]),
      buildFeedbackLabelMap([row.type]),
    ]);
    const messages: FeedbackMessageDto[] = messageRows.map((message) => ({
      id: String(message.id),
      kind: message.kind as FeedbackMessageDto['kind'],
      body: message.body,
      authorUserId: message.authorUserId ? Number(message.authorUserId) : null,
      authorDisplayName: message.authorUserId !== null
        ? displayNames.get(String(message.authorUserId)) ?? null
        : null,
      attachments: mapAttachmentRows(attachmentRows.filter((attachment) => attachment.messageId === message.id)),
      createdAt: message.createdAt.toISOString(),
    }));
    const ticket = await this.mapTicketRow(row, auth, labelMap);
    return this.toPageCommentDto({ ...ticket, messages }, { inbox, displayNames });
  }

  private isSubmitter(
    row: { submitterUserId: bigint | null },
    auth?: AuthRequestContext,
  ): boolean {
    return Boolean(auth?.userId && row.submitterUserId === BigInt(auth.userId));
  }

  private canRespond(
    row: { assigneeUserId: bigint | null; assigneeRoleName: string | null } | null,
    auth?: AuthRequestContext,
  ): boolean {
    if (!row || !auth) return false;
    if (row.assigneeUserId && row.assigneeUserId === BigInt(auth.userId)) return true;
    if (row.assigneeRoleName && userRoles(auth).includes(row.assigneeRoleName)) return true;
    return false;
  }

  private assertCanView(
    row: {
      submitterUserId: bigint | null;
      assigneeUserId: bigint | null;
      assigneeRoleName: string | null;
    },
    auth?: AuthRequestContext,
  ) {
    if (!auth) throw new FeedbackServiceError('FEEDBACK_UNAUTHORIZED', 401, 'Authentication required.');
    if (isAdmin(auth)) return;
    if (this.getCapabilities(auth).canViewInbox) return;
    if (this.isSubmitter(row, auth)) return;
    if (this.canRespond(row, auth)) return;
    throw new FeedbackServiceError('FEEDBACK_FORBIDDEN', 403, 'Access denied.');
  }

  private async mapTicketRow(
    row: {
      id: bigint;
      type: string;
      status: string;
      priority: string;
      title: string;
      submittedAt: Date;
      submitterUserId: bigint | null;
      anonymousContactJson: string | null;
      assigneeUserId: bigint | null;
      assigneeRoleName: string | null;
      routingRuleId: string | null;
      routedAt: Date | null;
      portalSlug: string | null;
      pageKey: string | null;
      route: string | null;
      metadataJson: string | null;
      messageCount: number;
      lastMessageAt: Date | null;
      surfaceKind: string | null;
      surfaceKey: string | null;
      duplicateOfId: bigint | null;
      deferredUntil: Date | null;
      needsInfoAt: Date | null;
      createdAt: Date | null;
      updatedAt: Date | null;
      submitterUser?: { username: string } | null;
      assigneeUser?: { username: string } | null;
      readCursors?: Array<{ lastReadMessageId: bigint | null }>;
      messages?: Array<{ body: string; kind?: string }>;
      voteCount?: number;
      viewerHasVoted?: boolean;
    },
    auth: AuthRequestContext | undefined,
    labelMap: Map<string, string>,
  ): Promise<FeedbackTicketDto> {
    const unreadCount = auth
      ? await this.countUnread(row, auth, row.readCursors?.[0]?.lastReadMessageId ?? null)
      : 0;

    const anonymousContact = parseJson<FeedbackAnonymousContact>(row.anonymousContactJson);
    const submitterDisplayName = row.submitterUser?.username
      ?? anonymousContact?.name
      ?? (anonymousContact?.email || anonymousContact?.phone ? 'Anonymous' : 'Anonymous');

    return {
      id: String(row.id),
      subjectId: row.type,
      subjectLabel: labelMap.get(row.type) ?? null,
      status: row.status as FeedbackTicketDto['status'],
      priority: row.priority as FeedbackTicketDto['priority'],
      duplicateOfId: row.duplicateOfId !== null ? String(row.duplicateOfId) : null,
      deferredUntil: toIso(row.deferredUntil),
      needsInfoSince: row.status === 'NEEDS_INFO' ? toIso(row.needsInfoAt) : null,
      voteCount: row.voteCount ?? 0,
      viewerHasVoted: row.viewerHasVoted ?? false,
      surfaceKind: row.surfaceKind as FeedbackTicketDto['surfaceKind'],
      surfaceKey: row.surfaceKey,
      title: row.title,
      submittedAt: row.submittedAt.toISOString(),
      submitterUserId: row.submitterUserId ? Number(row.submitterUserId) : null,
      submitterDisplayName,
      anonymousContact,
      assigneeUserId: row.assigneeUserId ? Number(row.assigneeUserId) : null,
      assigneeDisplayName: row.assigneeUser?.username ?? null,
      assigneeRoleName: row.assigneeRoleName,
      routingRuleId: row.routingRuleId,
      routedAt: toIso(row.routedAt),
      portalSlug: row.portalSlug,
      pageKey: row.pageKey,
      route: row.route,
      metadata: parseJson<FeedbackMetadata>(row.metadataJson),
      messageCount: row.messageCount,
      lastMessageAt: toIso(row.lastMessageAt),
      lastMessagePreview: resolveLastMessagePreview(row.messages),
      unreadCount,
      createdAt: (row.createdAt ?? row.submittedAt).toISOString(),
      updatedAt: (row.updatedAt ?? row.submittedAt).toISOString(),
    };
  }

  private async countUnread(
    row: { id: bigint; submitterUserId: bigint | null },
    auth: AuthRequestContext,
    lastReadMessageId: bigint | null,
  ): Promise<number> {
    const kinds: Array<'STAFF' | 'SUBMITTER'> = this.isSubmitter(row, auth)
      ? ['STAFF']
      : ['STAFF', 'SUBMITTER'];
    return feedbackRepository.countMessages({
      feedbackId: row.id,
      kinds,
      afterMessageId: lastReadMessageId,
    });
  }
}
