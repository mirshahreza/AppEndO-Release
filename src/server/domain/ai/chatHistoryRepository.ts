import {
  parseStoredMessagesJson,
  prepareStoredMessagesForPersistence,
  computeMonotonicSessionTokenTotals,
  computeSessionTokenTotals,
} from '../../../shared/api/contracts/ai/chatHistoryValidators';
import {
  parseAgentCapabilityScopeJson,
  serializeAgentCapabilityScope,
} from '../../../shared/api/contracts/ai/agentValidators';
import type { AiAgentCapabilityScope } from '../../../shared/api/contracts/ai/capabilityPacks';
import type {
  AiChatSessionAdminDetail,
  AiChatSessionAdminSummary,
  AiChatSessionDetail,
  AiChatSessionSummary,
  AiChatStoredMessage,
} from '../../../shared/api/contracts/ai/chatHistoryTypes';
import type { ChatSessionListQuery } from '../../../shared/api/contracts/ai/chatHistoryListQuery';
import { CHAT_SESSION_DEFAULT_PAGE_SIZE } from '../../../shared/api/contracts/ai/chatHistoryListQuery';
import { Op, QueryTypes, type Order, type WhereOptions } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { fromDbDate, fromDbId, toDbBigint, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import { containsInsensitive, containsInsensitiveSql } from '../../db/controlPlaneTextFilters';
import { getAiChatSessionModel, type AiChatSessionAttributes } from './aiControlPlaneSequelizeModels';

type ChatSessionRow = {
  id: number;
  user_id: number;
  title: string;
  model_id: string | null;
  messages_json: string;
  message_count: number;
  total_input_tokens: number;
  total_output_tokens: number;
  agent_capability_scope_json: string | null;
  context_history_summary: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

type ChatSessionAdminRow = ChatSessionRow & {
  username: string;
};

const toIsoString = (value: unknown): string => fromDbDate(value)?.toISOString() ?? '';

type SessionRowInput = Omit<AiChatSessionAttributes, 'createdBy' | 'updatedBy' | 'messagesJson'> & {
  messagesJson?: string;
};

const mapSessionRow = (row: SessionRowInput): ChatSessionRow => ({
  id: fromDbId(row.id),
  user_id: fromDbId(row.userId),
  title: row.title,
  model_id: row.modelId,
  messages_json: row.messagesJson ?? '[]',
  message_count: Number(row.messageCount),
  total_input_tokens: Number(row.totalInputTokens),
  total_output_tokens: Number(row.totalOutputTokens),
  agent_capability_scope_json: row.agentCapabilityScopeJson,
  context_history_summary: row.contextHistorySummary,
  deleted_at: row.deletedAt ? toIsoString(row.deletedAt) : null,
  created_at: toIsoString(row.createdAt),
  updated_at: toIsoString(row.updatedAt),
});

const SESSION_LIST_ATTRIBUTES = [
  'id',
  'userId',
  'title',
  'modelId',
  'messageCount',
  'totalInputTokens',
  'totalOutputTokens',
  'agentCapabilityScopeJson',
  'contextHistorySummary',
  'deletedAt',
  'createdAt',
  'updatedAt',
] as const;

const SESSION_DETAIL_ATTRIBUTES = [...SESSION_LIST_ATTRIBUTES, 'messagesJson'] as const;

const toAgentCapabilityScope = (raw: string | null): AiAgentCapabilityScope => (
  parseAgentCapabilityScopeJson(raw)
);

/**
 * What a chat has read from outside (#327 P3). It lives beside the capability scope in the same JSON
 * column, is written by the server only, and is never part of what the API returns.
 */
const readUntrustedSources = (raw: string | null | undefined): string[] => {
  if (!raw?.trim()) return [];
  try {
    const { untrustedSources } = JSON.parse(raw) as { untrustedSources?: unknown };
    return Array.isArray(untrustedSources) ? untrustedSources.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
};

const serializeScopeWithSources = (scope: AiAgentCapabilityScope, sources: readonly string[]): string => (
  sources.length === 0
    ? serializeAgentCapabilityScope(scope)
    : JSON.stringify({ ...JSON.parse(serializeAgentCapabilityScope(scope)), untrustedSources: sources })
);

const readScopeColumn = async (sessionId: number, userId: number): Promise<string | null> => {
  const row = await getAiChatSessionModel().findOne({
    attributes: ['agentCapabilityScopeJson'],
    where: { id: toDbBigint(sessionId), userId: toDbBigint(userId), deletedAt: { [Op.is]: null } },
    raw: true,
  });
  return row?.agentCapabilityScopeJson ?? null;
};

export const listChatSessionUntrustedSources = async (sessionId: number, userId: number): Promise<string[]> => (
  readUntrustedSources(await readScopeColumn(sessionId, userId))
);

/** True only for a chat of this user that is known to have read nothing from outside. */
export const isCleanChatSession = async (sessionId: number, userId: number): Promise<boolean> => {
  const row = await getAiChatSessionModel().findOne({
    attributes: ['agentCapabilityScopeJson'],
    where: { id: toDbBigint(sessionId), userId: toDbBigint(userId), deletedAt: { [Op.is]: null } },
    raw: true,
  });
  return row !== null && readUntrustedSources(row.agentCapabilityScopeJson).length === 0;
};

export const addChatSessionUntrustedSources = async (
  sessionId: number,
  userId: number,
  sources: readonly string[],
): Promise<void> => {
  const raw = await readScopeColumn(sessionId, userId);
  const known = readUntrustedSources(raw);
  const next = [...new Set([...known, ...sources])];
  if (next.length === known.length) return;
  await getAiChatSessionModel().update(
    { agentCapabilityScopeJson: serializeScopeWithSources(toAgentCapabilityScope(raw), next) },
    { where: { id: toDbBigint(sessionId), userId: toDbBigint(userId), deletedAt: { [Op.is]: null } } },
  );
};

const resolveMessageCount = (row: ChatSessionRow): number => {
  if (row.message_count > 0) {
    return row.message_count;
  }
  if (!row.messages_json) {
    return 0;
  }
  try {
    const parsed = JSON.parse(row.messages_json) as unknown;
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
};

const toSummary = (row: ChatSessionRow): AiChatSessionSummary => ({
  id: Number(row.id),
  title: row.title,
  modelId: row.model_id,
  agentCapabilityScope: toAgentCapabilityScope(row.agent_capability_scope_json),
  contextHistorySummary: row.context_history_summary,
  messageCount: resolveMessageCount(row),
  totalInputTokens: row.total_input_tokens,
  totalOutputTokens: row.total_output_tokens,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const toDetail = (row: ChatSessionRow): AiChatSessionDetail => {
  const summary = toSummary(row);
  return {
    ...summary,
    messages: parseStoredMessagesJson(row.messages_json),
  };
};

const toAdminSummary = (row: ChatSessionAdminRow): AiChatSessionAdminSummary => ({
  ...toSummary(row),
  userId: Number(row.user_id),
  username: row.username,
  userDeleted: row.deleted_at != null,
});

const toAdminDetail = (row: ChatSessionAdminRow): AiChatSessionAdminDetail => ({
  ...toAdminSummary(row),
  messages: parseStoredMessagesJson(row.messages_json),
});

const quoteIdentifier = (name: string): string =>
  getControlPlaneSequelize().getQueryInterface().quoteIdentifier(name);

/** `base_users.username` of the session owner, as a correlated subquery on the session row. */
const ownerUsernameSql = (): string =>
  `(SELECT u.username FROM base_users u WHERE u.id = ${quoteIdentifier('BaseAiChatSession')}.${quoteIdentifier('user_id')})`;

const buildAdminSearchWhere = (search?: string): WhereOptions<AiChatSessionAttributes> => {
  const needle = search?.trim().toLowerCase();
  if (!needle) return {};

  const sequelize = getControlPlaneSequelize();
  const contains = containsInsensitive(needle);
  const usernameMatch = containsInsensitiveSql('u.username', 'needle');
  const ownerMatches = sequelize.literal(
    `(SELECT u.id FROM base_users u WHERE ${usernameMatch.sql.replace(':needle', sequelize.escape(usernameMatch.pattern(needle)))})`,
  );
  const orFilters: WhereOptions<AiChatSessionAttributes>[] = [
    { title: contains },
    { userId: { [Op.in]: ownerMatches } },
    { modelId: contains },
  ];

  if (/^\d+$/.test(needle)) {
    orFilters.push({ id: needle }, { userId: needle });
  }

  return { [Op.or]: orFilters };
};

const buildAdminOrderBy = (query: ChatSessionListQuery): Order => {
  const direction = query.sortDir === 'asc' ? 'ASC' : 'DESC';
  switch (query.sortBy) {
    case 'title':
      return [['title', direction]];
    case 'username':
      return [[getControlPlaneSequelize().literal(ownerUsernameSql()), direction]];
    case 'created_at':
      return [['createdAt', direction]];
    case 'id':
      return [['id', direction]];
    case 'updated_at':
    default:
      return [['updatedAt', direction], ['id', direction]];
  }
};

const loadOwnerUsernames = async (userIds: readonly string[]): Promise<Map<string, string>> => {
  const ids = Array.from(new Set(userIds.map(String)));
  if (ids.length === 0) return new Map();
  const rows = await getControlPlaneSequelize().query<{ id: unknown; username: string }>(
    'SELECT id, username FROM base_users WHERE id IN (:ids)',
    { replacements: { ids }, type: QueryTypes.SELECT },
  );
  return new Map(rows.map((row) => [String(row.id), row.username]));
};

// Sidebar-facing list — unbounded, this grows with every session a user has ever created and
// gets re-fetched on every chat sidebar load. Cap it at the app's own default page size rather
// than returning full history; a user wanting older sessions has the admin-facing paginated
// listAllChatSessions below.
const CHAT_SESSION_USER_LIST_MAX = CHAT_SESSION_DEFAULT_PAGE_SIZE;

export const listChatSessionsForUser = async (userId: number): Promise<AiChatSessionSummary[]> => {
  const rows = await getAiChatSessionModel().findAll({
    attributes: [...SESSION_LIST_ATTRIBUTES],
    where: { userId: toDbBigint(userId), deletedAt: { [Op.is]: null } },
    order: [['updatedAt', 'DESC'], ['id', 'DESC']],
    limit: CHAT_SESSION_USER_LIST_MAX,
    raw: true,
  });

  return rows.map((row) => toSummary(mapSessionRow(row)));
};

export const listAllChatSessions = async (
  query: ChatSessionListQuery = {},
): Promise<{ items: AiChatSessionAdminSummary[]; totalCount: number; page: number; pageSize: number }> => {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? CHAT_SESSION_DEFAULT_PAGE_SIZE;
  const where = buildAdminSearchWhere(query.search);
  const order = buildAdminOrderBy(query);
  const offset = (page - 1) * pageSize;
  const sessions = getAiChatSessionModel();

  const [rows, totalCount] = await Promise.all([
    sessions.findAll({
      attributes: [...SESSION_LIST_ATTRIBUTES],
      where,
      order,
      offset,
      limit: pageSize,
      raw: true,
    }),
    sessions.count({ where }),
  ]);
  const usernames = await loadOwnerUsernames(rows.map((row) => row.userId));

  return {
    items: rows.map((row) => toAdminSummary({
      ...mapSessionRow(row),
      username: usernames.get(String(row.userId)) ?? '',
    })),
    totalCount,
    page,
    pageSize,
  };
};

export const findChatSessionForUser = async (
  sessionId: number,
  userId: number,
): Promise<AiChatSessionDetail | undefined> => {
  const row = await getAiChatSessionModel().findOne({
    attributes: [...SESSION_DETAIL_ATTRIBUTES],
    where: {
      id: toDbBigint(sessionId),
      userId: toDbBigint(userId),
      deletedAt: { [Op.is]: null },
    },
    raw: true,
  });

  return row ? toDetail(mapSessionRow(row)) : undefined;
};

export const createChatSession = async (input: {
  userId: number;
  actorId: number | null;
  title: string;
  modelId: string | null;
  messages: AiChatStoredMessage[];
  agentCapabilityScope?: AiAgentCapabilityScope;
}): Promise<AiChatSessionDetail> => {
  const messages = prepareStoredMessagesForPersistence(input.messages);
  const tokenTotals = computeSessionTokenTotals(messages);
  const actor = toDbBigintOrNull(input.actorId);
  const now = new Date();
  const created = await getAiChatSessionModel().create({
    userId: toDbBigint(input.userId),
    title: input.title,
    modelId: input.modelId,
    messagesJson: JSON.stringify(messages),
    messageCount: messages.length,
    totalInputTokens: tokenTotals.totalInputTokens,
    totalOutputTokens: tokenTotals.totalOutputTokens,
    agentCapabilityScopeJson: serializeAgentCapabilityScope(
      input.agentCapabilityScope ?? parseAgentCapabilityScopeJson(null),
    ),
    contextHistorySummary: null,
    deletedAt: null,
    createdAt: now,
    createdBy: actor,
    updatedAt: now,
    updatedBy: actor,
  });

  return toDetail(mapSessionRow(created.get({ plain: true })));
};

export const updateChatSession = async (input: {
  sessionId: number;
  userId: number;
  actorId: number | null;
  title?: string;
  modelId?: string | null;
  messages?: AiChatStoredMessage[];
  agentCapabilityScope?: AiAgentCapabilityScope;
}): Promise<AiChatSessionDetail | undefined> => {
  const existing = await findChatSessionForUser(input.sessionId, input.userId);
  if (!existing) return undefined;

  const nextTitle = input.title ?? existing.title;
  const nextModelId = input.modelId !== undefined ? input.modelId : existing.modelId;
  const previousMessages = prepareStoredMessagesForPersistence(existing.messages);
  const nextMessages = prepareStoredMessagesForPersistence(input.messages ?? existing.messages);
  const tokenTotals = computeMonotonicSessionTokenTotals(
    previousMessages,
    nextMessages,
    {
      totalInputTokens: existing.totalInputTokens,
      totalOutputTokens: existing.totalOutputTokens,
    },
  );
  const nextAgentCapabilityScope = input.agentCapabilityScope !== undefined
    ? input.agentCapabilityScope
    : existing.agentCapabilityScope;

  const [count] = await getAiChatSessionModel().update(
    {
      title: nextTitle,
      modelId: nextModelId,
      messagesJson: JSON.stringify(nextMessages),
      messageCount: nextMessages.length,
      totalInputTokens: tokenTotals.totalInputTokens,
      totalOutputTokens: tokenTotals.totalOutputTokens,
      ...(input.agentCapabilityScope !== undefined ? {
        agentCapabilityScopeJson: serializeScopeWithSources(
          nextAgentCapabilityScope,
          await listChatSessionUntrustedSources(input.sessionId, input.userId),
        ),
      } : {}),
      updatedAt: new Date(),
      updatedBy: toDbBigintOrNull(input.actorId),
    },
    {
      where: {
        id: toDbBigint(input.sessionId),
        userId: toDbBigint(input.userId),
        deletedAt: { [Op.is]: null },
      },
    },
  );

  if (count === 0) return undefined;

  return {
    ...existing,
    title: nextTitle,
    modelId: nextModelId,
    messages: nextMessages,
    messageCount: nextMessages.length,
    totalInputTokens: tokenTotals.totalInputTokens,
    totalOutputTokens: tokenTotals.totalOutputTokens,
    agentCapabilityScope: nextAgentCapabilityScope,
    updatedAt: new Date().toISOString(),
  };
};

export const findChatSessionById = async (
  sessionId: number,
): Promise<AiChatSessionAdminDetail | undefined> => {
  const row = await getAiChatSessionModel().findOne({
    attributes: [...SESSION_DETAIL_ATTRIBUTES],
    where: { id: toDbBigint(sessionId) },
    raw: true,
  });
  if (!row) return undefined;

  const usernames = await loadOwnerUsernames([row.userId]);
  return toAdminDetail({
    ...mapSessionRow(row),
    username: usernames.get(String(row.userId)) ?? '',
  });
};

export const updateChatSessionContextHistorySummary = async (input: {
  sessionId: number;
  userId: number;
  actorId: number | null;
  contextHistorySummary: string | null;
}): Promise<void> => {
  await getAiChatSessionModel().update(
    {
      contextHistorySummary: input.contextHistorySummary,
      updatedAt: new Date(),
      updatedBy: toDbBigintOrNull(input.actorId),
    },
    {
      where: {
        id: toDbBigint(input.sessionId),
        userId: toDbBigint(input.userId),
        deletedAt: { [Op.is]: null },
      },
    },
  );
};
