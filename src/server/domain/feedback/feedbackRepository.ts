import { fn, col, literal, Op, QueryTypes, UniqueConstraintError, type WhereOptions } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { formatProfileDisplayName } from '../../../shared/profile/profileDisplayName';
import {
  getFeedbackModels,
  type FeedbackAttachmentAttributes,
  type FeedbackMessageAttributes,
  type FeedbackReadCursorAttributes,
  type FeedbackTicketAttributes,
} from './feedbackSequelizeModels';

/**
 * Data access for Embedded Feedback (#445). Ids come back as `bigint` so the service keeps
 * comparing them with `BigInt(auth.userId)`; Sequelize itself hands BIGINT back as a string
 * on mssql / postgres and as a number on sqlite. Ids go into queries as strings.
 */

type IdInput = bigint | number | string;

export type FeedbackTicketRow = Omit<
  FeedbackTicketAttributes,
  | 'id'
  | 'submitterUserId'
  | 'assigneeUserId'
  | 'manuallyAssignedByUserId'
  | 'claimedByUserId'
  | 'duplicateOfId'
  | 'resolvedByUserId'
> & {
  id: bigint;
  submitterUserId: bigint | null;
  assigneeUserId: bigint | null;
  manuallyAssignedByUserId: bigint | null;
  claimedByUserId: bigint | null;
  duplicateOfId: bigint | null;
  resolvedByUserId: bigint | null;
};

export type FeedbackMessageRow = {
  id: bigint;
  feedbackId: bigint;
  kind: string;
  body: string;
  authorUserId: bigint | null;
  createdAt: Date;
};

export type FeedbackAttachmentRow = {
  id: bigint;
  feedbackId: bigint | null;
  messageId: bigint | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  uploadedByUserId: bigint | null;
  stagedSessionKey: string | null;
  createdAt: Date;
};

export type FeedbackReadCursorRow = {
  feedbackId: bigint;
  userId: bigint;
  lastReadMessageId: bigint | null;
  updatedAt: Date;
};

/** One alternative inside a free-text search: any of them may match. */
export type FeedbackSearchClause =
  | { kind: 'contains'; field: 'title' | 'type' | 'surfaceKey'; value: string }
  | { kind: 'equals'; field: 'status'; value: string }
  | { kind: 'in'; field: 'type'; values: string[] };

export type FeedbackTicketFilter = {
  submitterUserId?: bigint;
  assigneeUserId?: bigint;
  /** No user and no role assigned. */
  unassigned?: boolean;
  /** Role queue: role in `roles`, and either unclaimed or claimed by `userId`. */
  roleQueue?: { roles: string[]; userId: bigint };
  type?: string;
  status?: string;
  priority?: string;
  surfaceKind?: string;
  surfaceKey?: string;
  pageKey?: string;
  /** Tickets tied to a page (page_key set and non-empty). */
  pageKeyIsSet?: boolean;
  /** Page comments hub: viewer's own tickets or tickets on these page keys. */
  pageCommentsVisibleTo?: { submitterUserId: bigint; pageKeys: string[] };
  searchAnyOf?: FeedbackSearchClause[];
};

export type CreateFeedbackTicketInput = {
  type: string;
  title: string;
  status?: string;
  priority?: string;
  surfaceKind?: string | null;
  surfaceKey?: string | null;
  submitterUserId?: bigint | null;
  anonymousContactJson?: string | null;
  assigneeUserId?: bigint | null;
  assigneeRoleName?: string | null;
  routingRuleId?: string | null;
  routedAt?: Date | null;
  portalSlug?: string | null;
  pageKey?: string | null;
  route?: string | null;
  metadataJson?: string | null;
  messageCount?: number;
  lastMessageAt?: Date | null;
};

export type UpdateFeedbackTicketInput = Partial<{
  status: string;
  priority: string;
  duplicateOfId: bigint | null;
  deferredUntil: Date | null;
  needsInfoAt: Date | null;
  needsInfoRemindedAt: Date | null;
  assigneeUserId: bigint | null;
  assigneeRoleName: string | null;
  manuallyAssignedByUserId: bigint | null;
  routingRuleId: string | null;
  claimedByUserId: bigint | null;
  claimedAt: Date | null;
  lastMessageAt: Date | null;
  resolvedAt: Date | null;
  resolvedByUserId: bigint | null;
}>;

export const toBigIntId = (value: unknown): bigint => {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') return BigInt(Math.trunc(value));
  if (typeof value === 'string' && value.trim() !== '') return BigInt(value.trim());
  throw new TypeError(`Invalid feedback id value: ${String(value)}`);
};

const toBigIntOrNull = (value: unknown): bigint | null => (
  value === null || value === undefined ? null : toBigIntId(value)
);

const idParam = (value: IdInput): string => String(value);

const idParamOrNull = (value: IdInput | null | undefined): string | null => (
  value === null || value === undefined ? null : String(value)
);

const toDate = (value: unknown): Date => (value instanceof Date ? value : new Date(String(value)));

const toDateOrNull = (value: unknown): Date | null => (
  value === null || value === undefined ? null : toDate(value)
);

const plain = <T>(row: unknown): T => (
  row && typeof (row as { get?: unknown }).get === 'function'
    ? ((row as { get: (opts: { plain: true }) => T }).get({ plain: true }))
    : (row as T)
);

export const mapFeedbackTicketRow = (raw: unknown): FeedbackTicketRow => {
  const row = plain<FeedbackTicketAttributes>(raw);
  return {
    ...row,
    id: toBigIntId(row.id),
    submitterUserId: toBigIntOrNull(row.submitterUserId),
    assigneeUserId: toBigIntOrNull(row.assigneeUserId),
    manuallyAssignedByUserId: toBigIntOrNull(row.manuallyAssignedByUserId),
    claimedByUserId: toBigIntOrNull(row.claimedByUserId),
    duplicateOfId: toBigIntOrNull(row.duplicateOfId),
    resolvedByUserId: toBigIntOrNull(row.resolvedByUserId),
    messageCount: Number(row.messageCount ?? 0),
    submittedAt: toDate(row.submittedAt),
    routedAt: toDateOrNull(row.routedAt),
    claimedAt: toDateOrNull(row.claimedAt),
    lastMessageAt: toDateOrNull(row.lastMessageAt),
    deferredUntil: toDateOrNull(row.deferredUntil),
    needsInfoAt: toDateOrNull(row.needsInfoAt),
    needsInfoRemindedAt: toDateOrNull(row.needsInfoRemindedAt),
    resolvedAt: toDateOrNull(row.resolvedAt),
    createdAt: toDateOrNull(row.createdAt),
    updatedAt: toDateOrNull(row.updatedAt),
  };
};

export const mapFeedbackMessageRow = (raw: unknown): FeedbackMessageRow => {
  const row = plain<FeedbackMessageAttributes>(raw);
  return {
    id: toBigIntId(row.id),
    feedbackId: toBigIntId(row.feedbackId),
    kind: row.kind,
    body: row.body,
    authorUserId: toBigIntOrNull(row.authorUserId),
    createdAt: toDate(row.createdAt),
  };
};

export const mapFeedbackAttachmentRow = (raw: unknown): FeedbackAttachmentRow => {
  const row = plain<FeedbackAttachmentAttributes>(raw);
  return {
    id: toBigIntId(row.id),
    feedbackId: toBigIntOrNull(row.feedbackId),
    messageId: toBigIntOrNull(row.messageId),
    fileName: row.fileName,
    mimeType: row.mimeType,
    sizeBytes: Number(row.sizeBytes),
    storageKey: row.storageKey,
    uploadedByUserId: toBigIntOrNull(row.uploadedByUserId),
    stagedSessionKey: row.stagedSessionKey ?? null,
    createdAt: toDate(row.createdAt),
  };
};

const mapReadCursorRow = (raw: unknown): FeedbackReadCursorRow => {
  const row = plain<FeedbackReadCursorAttributes>(raw);
  return {
    feedbackId: toBigIntId(row.feedbackId),
    userId: toBigIntId(row.userId),
    lastReadMessageId: toBigIntOrNull(row.lastReadMessageId),
    updatedAt: toDate(row.updatedAt),
  };
};

/**
 * `%value%` with LIKE wildcards in the value matched literally.
 * SQL Server uses brackets; postgres / mysql use the default backslash escape.
 */
export const likeContainsPattern = (value: string, dialect: string): string => {
  if (dialect === 'mssql') {
    return `%${value.replace(/\[/g, '[[]').replace(/%/g, '[%]').replace(/_/g, '[_]')}%`;
  }
  if (dialect === 'postgres' || dialect === 'mysql' || dialect === 'mariadb') {
    return `%${value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')}%`;
  }
  return `%${value}%`;
};

const searchClauseWhere = (clause: FeedbackSearchClause, dialect: string): WhereOptions => {
  if (clause.kind === 'contains') {
    return { [clause.field]: { [Op.like]: likeContainsPattern(clause.value, dialect) } };
  }
  if (clause.kind === 'equals') {
    return { [clause.field]: clause.value };
  }
  return { [clause.field]: { [Op.in]: clause.values } };
};

/** Turns the service filter into a Sequelize `where` (attribute names, not column names). */
export const buildFeedbackTicketWhere = (
  filter: FeedbackTicketFilter,
  dialect: string = getControlPlaneSequelize().getDialect(),
): WhereOptions => {
  const and: WhereOptions[] = [];
  const equals: Record<string, unknown> = {};

  if (filter.submitterUserId !== undefined) equals.submitterUserId = idParam(filter.submitterUserId);
  if (filter.assigneeUserId !== undefined) equals.assigneeUserId = idParam(filter.assigneeUserId);
  if (filter.unassigned) {
    equals.assigneeUserId = null;
    equals.assigneeRoleName = null;
  }
  for (const key of [
    'type',
    'status',
    'priority',
    'surfaceKind',
    'surfaceKey',
    'pageKey',
  ] as const) {
    if (filter[key] !== undefined) equals[key] = filter[key];
  }
  if (Object.keys(equals).length > 0) and.push(equals);

  if (filter.pageKeyIsSet) {
    and.push({
      pageKey: {
        [Op.and]: [
          { [Op.ne]: null },
          { [Op.ne]: '' },
        ],
      },
    });
  }
  if (filter.pageCommentsVisibleTo) {
    const { submitterUserId, pageKeys } = filter.pageCommentsVisibleTo;
    const or: WhereOptions[] = [{ submitterUserId: idParam(submitterUserId) }];
    if (pageKeys.length > 0) {
      or.push({ pageKey: { [Op.in]: pageKeys } });
    }
    and.push({ [Op.or]: or });
  }
  if (filter.roleQueue) {
    and.push({ assigneeRoleName: { [Op.in]: filter.roleQueue.roles } });
    and.push({
      [Op.or]: [
        { assigneeUserId: null },
        { assigneeUserId: idParam(filter.roleQueue.userId) },
      ],
    });
  }
  if (filter.searchAnyOf?.length) {
    and.push({ [Op.or]: filter.searchAnyOf.map((clause) => searchClauseWhere(clause, dialect)) });
  }

  if (and.length === 0) return {};
  if (and.length === 1) return and[0];
  return { [Op.and]: and };
};

const models = () => getFeedbackModels();

const ticketAttributeFields: Record<keyof UpdateFeedbackTicketInput, true> = {
  status: true,
  priority: true,
  duplicateOfId: true,
  deferredUntil: true,
  needsInfoAt: true,
  needsInfoRemindedAt: true,
  assigneeUserId: true,
  assigneeRoleName: true,
  manuallyAssignedByUserId: true,
  routingRuleId: true,
  claimedByUserId: true,
  claimedAt: true,
  lastMessageAt: true,
  resolvedAt: true,
  resolvedByUserId: true,
};

/** bigint values become strings; keys outside the update contract are dropped. */
const toTicketUpdateValues = (data: UpdateFeedbackTicketInput): Record<string, unknown> => {
  const values: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (!(key in ticketAttributeFields) || value === undefined) continue;
    values[key] = typeof value === 'bigint' ? String(value) : value;
  }
  return values;
};

export const feedbackRepository = {
  async findTicketById(id: IdInput): Promise<FeedbackTicketRow | null> {
    const row = await models().ticket.findByPk(idParam(id));
    return row ? mapFeedbackTicketRow(row) : null;
  },

  async findTickets(input: {
    filter: FeedbackTicketFilter;
    orderBy: 'lastMessageAt' | 'submittedAt';
    limit: number;
    offset?: number;
  }): Promise<FeedbackTicketRow[]> {
    const rows = await models().ticket.findAll({
      where: buildFeedbackTicketWhere(input.filter),
      order: [[input.orderBy, 'DESC'], ['id', 'DESC']],
      limit: input.limit,
      ...(input.offset ? { offset: input.offset } : {}),
    });
    return rows.map(mapFeedbackTicketRow);
  },

  async countTickets(filter: FeedbackTicketFilter): Promise<number> {
    return models().ticket.count({ where: buildFeedbackTicketWhere(filter) });
  },

  /**
   * Changes the status only while it is still `fromStatus` (compare-and-set), so two
   * concurrent changes cannot both win. Returns whether this call made the change.
   */
  async transitionTicket(
    id: IdInput,
    fromStatus: string,
    data: UpdateFeedbackTicketInput & { status: string },
  ): Promise<boolean> {
    const [updated] = await models().ticket.update(
      { ...toTicketUpdateValues(data), updatedAt: new Date() },
      { where: { id: idParam(id), status: fromStatus } },
    );
    return updated > 0;
  },

  /** NEEDS_INFO tickets that entered the state before `before`; with `unremindedOnly`, not reminded yet. */
  async findNeedsInfoTickets(input: { before: Date; unremindedOnly: boolean; limit: number }): Promise<FeedbackTicketRow[]> {
    const rows = await models().ticket.findAll({
      where: {
        status: 'NEEDS_INFO',
        needsInfoAt: { [Op.lt]: input.before },
        ...(input.unremindedOnly ? { needsInfoRemindedAt: null } : {}),
      },
      order: [['needsInfoAt', 'ASC'], ['id', 'ASC']],
      limit: input.limit,
    });
    return rows.map(mapFeedbackTicketRow);
  },

  async createTicket(data: CreateFeedbackTicketInput): Promise<FeedbackTicketRow> {
    const row = await models().ticket.create({
      type: data.type,
      title: data.title,
      ...(data.status !== undefined ? { status: data.status } : {}),
      ...(data.priority !== undefined ? { priority: data.priority } : {}),
      surfaceKind: data.surfaceKind ?? null,
      surfaceKey: data.surfaceKey ?? null,
      submitterUserId: idParamOrNull(data.submitterUserId),
      anonymousContactJson: data.anonymousContactJson ?? null,
      assigneeUserId: idParamOrNull(data.assigneeUserId),
      assigneeRoleName: data.assigneeRoleName ?? null,
      routingRuleId: data.routingRuleId ?? null,
      routedAt: data.routedAt ?? null,
      portalSlug: data.portalSlug ?? null,
      pageKey: data.pageKey ?? null,
      route: data.route ?? null,
      metadataJson: data.metadataJson ?? null,
      messageCount: data.messageCount ?? 0,
      lastMessageAt: data.lastMessageAt ?? null,
      submittedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    return mapFeedbackTicketRow(row);
  },

  async updateTicket(id: IdInput, data: UpdateFeedbackTicketInput): Promise<void> {
    const values = toTicketUpdateValues(data);
    if (Object.keys(values).length === 0) return;
    await models().ticket.update(values, { where: { id: idParam(id) } });
  },

  /** One statement: message_count + 1, plus the other fields. */
  async incrementTicketMessageCount(id: IdInput, data: UpdateFeedbackTicketInput): Promise<void> {
    await models().ticket.update(
      { ...toTicketUpdateValues(data), messageCount: literal('message_count + 1') as unknown as number },
      { where: { id: idParam(id) } },
    );
  },

  async listVoterIds(feedbackId: IdInput): Promise<bigint[]> {
    const rows = await models().vote.findAll({
      attributes: ['userId'],
      where: { feedbackId: idParam(feedbackId) },
      order: [['createdAt', 'ASC']],
      raw: true,
    }) as unknown as Array<{ userId: unknown }>;
    return rows.map((row) => toBigIntId(row.userId));
  },

  /** Vote totals per ticket. Key: ticket id as a string. */
  async countVotesByFeedbackIds(feedbackIds: IdInput[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (feedbackIds.length === 0) return counts;
    const rows = await models().vote.findAll({
      attributes: ['feedbackId', [fn('COUNT', col('user_id')), 'total']],
      where: { feedbackId: { [Op.in]: feedbackIds.map(idParam) } },
      group: ['feedback_id'],
      raw: true,
    }) as unknown as Array<{ feedbackId: unknown; total: unknown }>;
    for (const row of rows) {
      counts.set(String(toBigIntId(row.feedbackId)), Number(row.total));
    }
    return counts;
  },

  /** Adds a +1 unless the user already voted. Returns whether a vote was added. */
  async addVote(feedbackId: IdInput, userId: IdInput): Promise<boolean> {
    try {
      await models().vote.create({
        feedbackId: idParam(feedbackId),
        userId: idParam(userId),
        createdAt: new Date(),
      });
      return true;
    } catch (error) {
      if (error instanceof UniqueConstraintError) return false;
      throw error;
    }
  },

  /** Takes back the user's +1. Returns whether a vote was removed. */
  async removeVote(feedbackId: IdInput, userId: IdInput): Promise<boolean> {
    const removed = await models().vote.destroy({
      where: { feedbackId: idParam(feedbackId), userId: idParam(userId) },
    });
    return removed > 0;
  },

  /** Ticket ids, among `feedbackIds`, the user has voted on. Values: ticket id as a string. */
  async findVotedFeedbackIds(feedbackIds: IdInput[], userId: IdInput): Promise<Set<string>> {
    const voted = new Set<string>();
    if (feedbackIds.length === 0) return voted;
    const rows = await models().vote.findAll({
      attributes: ['feedbackId'],
      where: { feedbackId: { [Op.in]: feedbackIds.map(idParam) }, userId: idParam(userId) },
      raw: true,
    }) as unknown as Array<{ feedbackId: unknown }>;
    for (const row of rows) voted.add(String(toBigIntId(row.feedbackId)));
    return voted;
  },

  async deleteVotes(feedbackId: IdInput): Promise<void> {
    await models().vote.destroy({ where: { feedbackId: idParam(feedbackId) } });
  },

  async createMessage(data: {
    feedbackId: IdInput;
    kind: string;
    body: string;
    authorUserId: IdInput | null;
  }): Promise<FeedbackMessageRow> {
    const row = await models().message.create({
      feedbackId: idParam(data.feedbackId),
      kind: data.kind,
      body: data.body,
      authorUserId: idParamOrNull(data.authorUserId),
      createdAt: new Date(),
    });
    return mapFeedbackMessageRow(row);
  },

  async listMessages(feedbackId: IdInput): Promise<FeedbackMessageRow[]> {
    const rows = await models().message.findAll({
      where: { feedbackId: idParam(feedbackId) },
      order: [['createdAt', 'ASC'], ['id', 'ASC']],
    });
    return rows.map(mapFeedbackMessageRow);
  },

  /** Latest message per ticket that is not an INTERNAL note. Key: ticket id as a string. */
  async findLatestPublicMessages(feedbackIds: IdInput[]): Promise<Map<string, FeedbackMessageRow>> {
    const result = new Map<string, FeedbackMessageRow>();
    if (feedbackIds.length === 0) return result;
    const latest = await models().message.findAll({
      attributes: [[fn('MAX', col('id')), 'maxId']],
      where: { feedbackId: { [Op.in]: feedbackIds.map(idParam) }, kind: { [Op.ne]: 'INTERNAL' } },
      group: ['feedback_id'],
      raw: true,
    }) as unknown as Array<{ maxId: unknown }>;
    const ids = latest.map((row) => row.maxId).filter((value) => value !== null && value !== undefined);
    if (ids.length === 0) return result;
    const rows = await models().message.findAll({ where: { id: { [Op.in]: ids.map(String) } } });
    for (const row of rows.map(mapFeedbackMessageRow)) {
      result.set(String(row.feedbackId), row);
    }
    return result;
  },

  async findLatestMessageIdByKinds(feedbackId: IdInput, kinds: string[]): Promise<bigint | null> {
    const row = await models().message.findOne({
      attributes: ['id'],
      where: { feedbackId: idParam(feedbackId), kind: { [Op.in]: kinds } },
      order: [['id', 'DESC']],
      raw: true,
    });
    return row ? toBigIntId((row as { id: unknown }).id) : null;
  },

  /** Messages of the given kinds; with `afterMessageId`, only those with a larger id. */
  /**
   * Messages newer than the user's read cursor, per ticket and kind, in one query. Key: ticket id as a
   * string; a ticket or kind without any is left out.
   */
  async countUnreadMessagesByKind(
    feedbackIds: IdInput[],
    userId: IdInput,
    kinds: string[],
  ): Promise<Map<string, Record<string, number>>> {
    const result = new Map<string, Record<string, number>>();
    if (feedbackIds.length === 0) return result;
    const message = models().message;
    const sequelize = getControlPlaneSequelize();
    const outer = sequelize.getQueryInterface().quoteIdentifier(message.name);
    const lastRead = `COALESCE((SELECT MAX(c.last_read_message_id) FROM base_app_feedback_read_cursors c
      WHERE c.feedback_id = ${outer}.feedback_id AND c.user_id = ${sequelize.escape(idParam(userId))}), 0)`;
    const rows = await message.findAll({
      attributes: ['feedbackId', 'kind', [fn('COUNT', literal('*')), 'unread']],
      where: {
        feedbackId: { [Op.in]: feedbackIds.map(idParam) },
        kind: { [Op.in]: kinds },
        id: { [Op.gt]: literal(lastRead) },
      },
      group: ['feedback_id', 'kind'],
      raw: true,
    }) as unknown as Array<{ feedbackId: string | number; kind: string; unread: number }>;
    for (const row of rows) {
      const key = String(row.feedbackId);
      result.set(key, { ...result.get(key), [row.kind]: Number(row.unread) });
    }
    return result;
  },

  /** Read cursors of one user. Key: ticket id as a string. */
  async findReadCursors(feedbackIds: IdInput[], userId: IdInput): Promise<Map<string, FeedbackReadCursorRow>> {
    const result = new Map<string, FeedbackReadCursorRow>();
    if (feedbackIds.length === 0) return result;
    const rows = await models().readCursor.findAll({
      where: { feedbackId: { [Op.in]: feedbackIds.map(idParam) }, userId: idParam(userId) },
    });
    for (const row of rows.map(mapReadCursorRow)) {
      result.set(String(row.feedbackId), row);
    }
    return result;
  },

  async upsertReadCursor(input: {
    feedbackId: IdInput;
    userId: IdInput;
    lastReadMessageId: IdInput | null;
  }): Promise<void> {
    const key = { feedbackId: idParam(input.feedbackId), userId: idParam(input.userId) };
    const values = { lastReadMessageId: idParamOrNull(input.lastReadMessageId), updatedAt: new Date() };
    const [updated] = await models().readCursor.update(values, { where: key });
    if (updated > 0) return;
    try {
      await models().readCursor.create({ ...key, ...values });
    } catch (error) {
      if (!(error instanceof UniqueConstraintError)) throw error;
      await models().readCursor.update(values, { where: key });
    }
  },

  async deleteReadCursor(feedbackId: IdInput, userId: IdInput): Promise<void> {
    await models().readCursor.destroy({
      where: { feedbackId: idParam(feedbackId), userId: idParam(userId) },
    });
  },

  async createAttachment(data: {
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    storageKey: string;
    uploadedByUserId: IdInput | null;
    stagedSessionKey: string | null;
  }): Promise<FeedbackAttachmentRow> {
    const row = await models().attachment.create({
      fileName: data.fileName,
      mimeType: data.mimeType,
      sizeBytes: data.sizeBytes,
      storageKey: data.storageKey,
      uploadedByUserId: idParamOrNull(data.uploadedByUserId),
      stagedSessionKey: data.stagedSessionKey,
      createdAt: new Date(),
    });
    return mapFeedbackAttachmentRow(row);
  },

  async findAttachmentById(id: IdInput): Promise<FeedbackAttachmentRow | null> {
    const row = await models().attachment.findByPk(idParam(id));
    return row ? mapFeedbackAttachmentRow(row) : null;
  },

  /** Attachments not linked to a message yet, optionally limited to one staging session. */
  async findUnlinkedAttachments(ids: IdInput[], stagedSessionKey?: string | null): Promise<FeedbackAttachmentRow[]> {
    if (ids.length === 0) return [];
    const rows = await models().attachment.findAll({
      where: {
        id: { [Op.in]: ids.map(idParam) },
        messageId: null,
        ...(stagedSessionKey ? { stagedSessionKey } : {}),
      },
    });
    return rows.map(mapFeedbackAttachmentRow);
  },

  /** Files uploaded before `before` whose message was never sent, oldest first. */
  async findAbandonedAttachments(before: Date, limit: number): Promise<FeedbackAttachmentRow[]> {
    const rows = await models().attachment.findAll({
      where: { messageId: null, createdAt: { [Op.lt]: before } },
      order: [['id', 'ASC']],
      limit,
    });
    return rows.map(mapFeedbackAttachmentRow);
  },

  /** False when a message has taken the attachment meanwhile. */
  async deleteUnlinkedAttachment(id: IdInput): Promise<boolean> {
    return await models().attachment.destroy({ where: { id: idParam(id), messageId: null } }) > 0;
  },

  async linkAttachments(ids: IdInput[], feedbackId: IdInput, messageId: IdInput): Promise<void> {
    if (ids.length === 0) return;
    await models().attachment.update(
      { feedbackId: idParam(feedbackId), messageId: idParam(messageId), stagedSessionKey: null },
      { where: { id: { [Op.in]: ids.map(idParam) } } },
    );
  },

  async listAttachmentsByMessageIds(messageIds: IdInput[]): Promise<FeedbackAttachmentRow[]> {
    if (messageIds.length === 0) return [];
    const rows = await models().attachment.findAll({
      where: { messageId: { [Op.in]: messageIds.map(idParam) } },
      order: [['id', 'ASC']],
    });
    return rows.map(mapFeedbackAttachmentRow);
  },

  /** Attachment totals per ticket. Key: ticket id as a number. */
  async countAttachmentsByFeedbackIds(feedbackIds: IdInput[]): Promise<Map<number, number>> {
    const counts = new Map<number, number>();
    if (feedbackIds.length === 0) return counts;
    const rows = await models().attachment.findAll({
      attributes: ['feedbackId', [fn('COUNT', col('id')), 'total']],
      where: { feedbackId: { [Op.in]: feedbackIds.map(idParam) } },
      group: ['feedback_id'],
      raw: true,
    }) as unknown as Array<{ feedbackId: unknown; total: unknown }>;
    for (const row of rows) {
      if (row.feedbackId !== null && row.feedbackId !== undefined) {
        counts.set(Number(row.feedbackId), Number(row.total));
      }
    }
    return counts;
  },

  /**
   * Usernames for submitter / assignee / author ids: a parameterized read of base_users on the
   * same control-plane database. Key: id as a string.
   */
  async findUsernames(userIds: IdInput[]): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const ids = [...new Set(userIds.map(idParam))];
    if (ids.length === 0) return result;
    const rows = await getControlPlaneSequelize().query<{ id: unknown; username: string }>(
      'SELECT id, username FROM base_users WHERE id IN (:ids)',
      { type: QueryTypes.SELECT, replacements: { ids } },
    );
    for (const row of rows) {
      result.set(String(toBigIntId(row.id)), row.username);
    }
    return result;
  },

  /**
   * Names shown to other users (#439): the profile's display name (person or company),
   * else the username: a parameterized read of base_users / base_user_profiles. Key: id as a string.
   */
  async findUserDisplayNames(userIds: IdInput[]): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const ids = [...new Set(userIds.map(idParam))];
    if (ids.length === 0) return result;
    const rows = await getControlPlaneSequelize().query<{
      id: unknown;
      username: string;
      firstname: string | null;
      lastname: string | null;
      company_name: string | null;
      person_type_code: string | null;
    }>(
      `SELECT u.id AS id, u.username AS username, p.firstname AS firstname, p.lastname AS lastname,
              p.company_name AS company_name, p.person_type_code AS person_type_code
       FROM base_users u
       LEFT JOIN base_user_profiles p ON p.user_id = u.id
       WHERE u.id IN (:ids)`,
      { type: QueryTypes.SELECT, replacements: { ids } },
    );
    for (const row of rows) {
      result.set(String(toBigIntId(row.id)), formatProfileDisplayName(row) ?? row.username);
    }
    return result;
  },

  async userExists(userId: IdInput): Promise<boolean> {
    const names = await feedbackRepository.findUsernames([userId]);
    return names.size > 0;
  },

  /** Active children of a Base Info node (feedback subjects), in view order. */
  async listActiveBaseInfoChildren(parentId: string): Promise<Array<{ id: string; title: string | null }>> {
    return getControlPlaneSequelize().query<{ id: string; title: string | null }>(
      'SELECT id, title FROM base_info WHERE parent_id = :parentId AND is_active = :active ORDER BY view_order ASC, id ASC',
      { type: QueryTypes.SELECT, replacements: { parentId, active: true } },
    );
  },

  async findBaseInfoTitles(ids: string[]): Promise<Array<{ id: string; title: string | null }>> {
    if (ids.length === 0) return [];
    return getControlPlaneSequelize().query<{ id: string; title: string | null }>(
      'SELECT id, title FROM base_info WHERE id IN (:ids)',
      { type: QueryTypes.SELECT, replacements: { ids } },
    );
  },
};
