import { Op, type Sequelize } from 'sequelize';
import { parseStoredMessagesJson } from '../../../shared/api/contracts/ai/chatHistoryValidators';
import type {
  AiChatExport,
  AiChatExportSession,
  AiChatExportToolCall,
} from '../../../shared/api/contracts/ai/chatExport';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { getAiAgentTraceModel, getAiChatSessionModel } from '../../domain/ai/aiControlPlaneSequelizeModels';

/**
 * #31 decision 27 — a user's own chats as a file: JSON (machine-readable) or Markdown (readable).
 * Only the caller's chats; nothing is masked (it is their own data), and what was stored redacted
 * stays redacted. Tool calls come from the agent traces: name, time, outcome and a short result.
 */

const TOOL_RESULT_MAX_CHARS = 500;

let testSequelize: Sequelize | null = null;

/** Tests only: point the export at an in-memory database. */
export const configureChatExportSequelizeForTests = (sequelize: Sequelize | null): void => {
  testSequelize = sequelize;
};

const db = (): Sequelize => testSequelize ?? getControlPlaneSequelize();

const iso = (value: Date | string | null | undefined): string | null => (
  value ? new Date(value).toISOString() : null
);

const short = (value: string | null | undefined): string | null => {
  const text = (value ?? '').trim();
  if (!text) return null;
  return text.length > TOOL_RESULT_MAX_CHARS ? `${text.slice(0, TOOL_RESULT_MAX_CHARS)}…` : text;
};

/**
 * The caller's chats: one when `sessionId` is given (null when it is not theirs or not there),
 * else all of them, newest first.
 */
export const buildChatExport = async (
  userId: number,
  sessionId?: number,
  now: Date = new Date(),
): Promise<AiChatExport | null> => {
  const rows = await getAiChatSessionModel(db()).findAll({
    attributes: ['id', 'title', 'modelId', 'messagesJson', 'createdAt', 'updatedAt'],
    where: {
      userId: String(userId),
      deletedAt: { [Op.is]: null },
      ...(sessionId !== undefined ? { id: String(sessionId) } : {}),
    },
    order: [['updatedAt', 'DESC'], ['id', 'DESC']],
    raw: true,
  });
  if (sessionId !== undefined && rows.length === 0) return null;

  const traces = rows.length === 0 ? [] : await getAiAgentTraceModel(db()).findAll({
    attributes: ['sessionId', 'toolName', 'ok', 'summary', 'error', 'createdAt'],
    where: {
      userId: String(userId),
      sessionId: { [Op.in]: rows.map((row) => String(row.id)) },
      toolName: { [Op.ne]: null },
    },
    order: [['createdAt', 'ASC'], ['id', 'ASC']],
    raw: true,
  });
  const toolCallsBySession = new Map<string, AiChatExportToolCall[]>();
  for (const trace of traces) {
    const key = String(trace.sessionId);
    const list = toolCallsBySession.get(key) ?? [];
    // Raw rows give a bit column as 0 / 1 on some databases.
    const ok = trace.ok === null || trace.ok === undefined ? null : Boolean(trace.ok);
    list.push({
      name: String(trace.toolName),
      at: iso(trace.createdAt),
      ok,
      result: short(ok === false ? (trace.error ?? trace.summary) : trace.summary),
    });
    toolCallsBySession.set(key, list);
  }

  const sessions: AiChatExportSession[] = rows.map((row) => ({
    id: Number(row.id),
    title: row.title,
    modelId: row.modelId,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    messages: parseStoredMessagesJson(row.messagesJson).map((message) => ({
      role: message.role,
      text: message.content,
      ...(message.attachments?.length
        ? { attachments: message.attachments.map((attachment) => ({ name: attachment.name, mimeType: attachment.mimeType })) }
        : {}),
    })),
    toolCalls: toolCallsBySession.get(String(row.id)) ?? [],
  }));

  return { format: 'appendo-chat-export', version: 1, exportedAt: now.toISOString(), sessions };
};

const ROLE_LABEL: Record<string, string> = { user: 'User', assistant: 'Assistant', system: 'System' };

/** The same export as readable Markdown. */
export const renderChatExportMarkdown = (data: AiChatExport): string => {
  const lines: string[] = [`# Chat export`, '', `Exported ${data.exportedAt}. ${data.sessions.length} chat(s).`, ''];
  for (const session of data.sessions) {
    lines.push(`## ${session.title || `Chat ${session.id}`}`, '');
    lines.push(`- Chat id: ${session.id}`);
    if (session.modelId) lines.push(`- Model: ${session.modelId}`);
    if (session.createdAt) lines.push(`- Started: ${session.createdAt}`);
    if (session.updatedAt) lines.push(`- Last activity: ${session.updatedAt}`);
    lines.push('');
    for (const message of session.messages) {
      lines.push(`### ${ROLE_LABEL[message.role] ?? message.role}`, '', message.text || '_(no text)_', '');
      for (const attachment of message.attachments ?? []) {
        lines.push(`- Attached: ${attachment.name} (${attachment.mimeType})`);
      }
      if (message.attachments?.length) lines.push('');
    }
    if (session.toolCalls.length > 0) {
      lines.push('### Tool calls', '');
      for (const call of session.toolCalls) {
        const outcome = call.ok === false ? 'failed' : call.ok === true ? 'ok' : 'unknown';
        const result = call.result ? ` — ${call.result.replace(/\s+/g, ' ')}` : '';
        lines.push(`- \`${call.name}\`${call.at ? ` (${call.at})` : ''}: ${outcome}${result}`);
      }
      lines.push('');
    }
  }
  return `${lines.join('\n').trimEnd()}\n`;
};
