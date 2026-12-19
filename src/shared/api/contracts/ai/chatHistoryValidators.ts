import type { AiChatStoredMessage, AiChatSessionCreatePayload, AiChatSessionUpdatePayload } from './chatHistoryTypes';
import { normalizeAgentCapabilityScope } from './agentValidators';
import { parseMessageAttachments, sanitizeUserMessageForUi } from './agentMessageAttachments';
import type { AiAgentCapabilityScope } from './capabilityPacks';
import {
  computeMonotonicSessionTokenTotals,
  computeSessionTokenTotals,
  ensureStoredMessagesHaveTokenUsage,
} from '../../../lib/endo/chatTurnTokenUsage';

export class AiChatHistoryValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiChatHistoryValidationError';
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => (
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
);

const normalizeAttachment = (value: unknown): AiChatStoredMessage['attachments'] => parseMessageAttachments(value);

const normalizeTokenUsage = (value: unknown): AiChatStoredMessage['tokenUsage'] => {
  if (!isRecord(value)) return undefined;

  const inputTokens = Number(value.inputTokens);
  const outputTokens = Number(value.outputTokens);
  if (!Number.isFinite(inputTokens) || !Number.isFinite(outputTokens)) {
    return undefined;
  }

  return {
    inputTokens: Math.max(0, Math.round(inputTokens)),
    outputTokens: Math.max(0, Math.round(outputTokens)),
  };
};

const normalizeVibeProposal = (value: unknown): AiChatStoredMessage['vibeProposal'] => {
  if (!isRecord(value) || typeof value.proposalId !== 'string' || !value.proposalId.trim()) return undefined;
  if (!Array.isArray(value.changeSets)) return undefined;
  const changeSets = value.changeSets.filter((changeSet) => (
    isRecord(changeSet) && typeof changeSet.id === 'string' && typeof changeSet.kind === 'string'
  ));
  if (!changeSets.length || changeSets.length !== value.changeSets.length) return undefined;
  return {
    proposalId: value.proposalId,
    changeSets: changeSets as unknown as NonNullable<AiChatStoredMessage['vibeProposal']>['changeSets'],
  };
};

const normalizeVibeValidation = (value: unknown): AiChatStoredMessage['vibeValidation'] => {
  if (!isRecord(value) || typeof value.ok !== 'boolean' || !Array.isArray(value.violations)) return undefined;
  const violations = value.violations.filter((violation) => (
    isRecord(violation)
    && typeof violation.message === 'string'
    && (violation.severity === 'error' || violation.severity === 'warning')
  ));
  return {
    ok: value.ok,
    violations: violations as unknown as NonNullable<AiChatStoredMessage['vibeValidation']>['violations'],
  };
};

/** Proposal card fields kept on an assistant turn; dropped when the proposal is malformed. */
const normalizeVibeFields = (item: Record<string, unknown>): Partial<AiChatStoredMessage> => {
  const vibeProposal = normalizeVibeProposal(item.vibeProposal);
  if (!vibeProposal) return {};
  const vibeValidation = normalizeVibeValidation(item.vibeValidation);
  return {
    vibeProposal,
    ...(vibeValidation ? { vibeValidation } : {}),
    ...(item.vibeApplied === true ? { vibeApplied: true } : {}),
  };
};

export const normalizeStoredMessages = (value: unknown): AiChatStoredMessage[] => {
  if (!Array.isArray(value)) {
    throw new AiChatHistoryValidationError('messages must be an array.');
  }

  return value.map((item, index) => {
    if (!isRecord(item)) {
      throw new AiChatHistoryValidationError(`messages[${index}] must be an object.`);
    }

    const role = item.role;
    if (role !== 'user' && role !== 'assistant' && role !== 'system') {
      throw new AiChatHistoryValidationError(`messages[${index}].role is invalid.`);
    }

    const normalizedMessage = {
      role,
      content: String(item.content ?? ''),
      attachments: normalizeAttachment(item.attachments),
      ...(role === 'assistant' ? { tokenUsage: normalizeTokenUsage(item.tokenUsage) } : {}),
      ...(role === 'assistant' ? normalizeVibeFields(item) : {}),
    };

    return role === 'user'
      ? sanitizeUserMessageForUi(normalizedMessage)
      : normalizedMessage;
  });
};

export const prepareStoredMessagesForPersistence = (messages: AiChatStoredMessage[]): AiChatStoredMessage[] => (
  ensureStoredMessagesHaveTokenUsage(messages)
);

export { computeMonotonicSessionTokenTotals, computeSessionTokenTotals };

const normalizeTitle = (value: unknown, fallback = 'New Chat'): string => {
  const title = String(value ?? '').trim();
  if (!title) return fallback;
  return title.slice(0, 200);
};

export const generateChatTitleFromMessage = (content: string): string => {
  const trimmed = content.trim().replace(/\s+/g, ' ');
  if (!trimmed) return 'New Chat';
  return trimmed.length > 60 ? `${trimmed.slice(0, 57)}...` : trimmed;
};

const normalizeAgentCapabilityScopeField = (
  value: unknown,
  applyDefaultWhenMissing: boolean,
): AiAgentCapabilityScope | undefined => {
  try {
    return normalizeAgentCapabilityScope(value, { applyDefaultWhenMissing });
  } catch (error) {
    if (error instanceof Error) {
      throw new AiChatHistoryValidationError(error.message);
    }
    throw error;
  }
};

export const normalizeCreatePayload = (payload: AiChatSessionCreatePayload) => {
  const messages = payload.messages ? normalizeStoredMessages(payload.messages) : [];
  const firstUserMessage = messages.find((message) => message.role === 'user')?.content ?? '';
  const title = normalizeTitle(payload.title, generateChatTitleFromMessage(firstUserMessage));

  return {
    title,
    modelId: typeof payload.modelId === 'string' && payload.modelId.trim()
      ? payload.modelId.trim()
      : null,
    messages,
    agentCapabilityScope: normalizeAgentCapabilityScopeField(payload.agentCapabilityScope, true)!,
  };
};

export const normalizeUpdatePayload = (payload: AiChatSessionUpdatePayload) => {
  const normalized: {
    title?: string;
    modelId?: string | null;
    messages?: AiChatStoredMessage[];
    agentCapabilityScope?: AiAgentCapabilityScope;
  } = {};

  if (payload.title !== undefined) {
    normalized.title = normalizeTitle(payload.title);
  }

  if (payload.modelId !== undefined) {
    normalized.modelId = typeof payload.modelId === 'string' && payload.modelId.trim()
      ? payload.modelId.trim()
      : null;
  }

  if (payload.messages !== undefined) {
    normalized.messages = normalizeStoredMessages(payload.messages);
  }

  if (payload.agentCapabilityScope !== undefined) {
    normalized.agentCapabilityScope = normalizeAgentCapabilityScopeField(
      payload.agentCapabilityScope,
      false,
    );
  }

  return normalized;
};

export const parseStoredMessagesJson = (raw: string | null): AiChatStoredMessage[] => {
  if (!raw) return [];
  try {
    return normalizeStoredMessages(JSON.parse(raw));
  } catch {
    return [];
  }
};
