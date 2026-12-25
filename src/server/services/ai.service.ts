import type { ChatMessage } from '../../core/ai/IAiProvider';
import { aiManager } from '../../core/ai/AiManager';
import { wrapAttachedRecord } from '../../core/ai/agent/untrustedContent';
import { agentRegistry } from '../../core/ai/agents/agentRegistry';
import { resolveAgentModelId } from '../../core/ai/agent/codingModelRoute';
import type { AiSettings } from '../../shared/api/contracts/ai/types';
import { refreshAgentOverrides } from './ai/agentOverrides.service';
import { agentInstructionsBlock } from '../../shared/api/contracts/ai/agentDefinition';
import { AiValidationError } from '../../shared/api/contracts/ai/validators';
import {
  APPENDO_ASK_BASE_CONTEXT,
  buildAiSystemContextWithResources,
  normalizeChatContextResourceIds,
  resolveChatContextResources,
} from '../../shared/api/contracts/ai/chatContextResources';
import { normalizeAgentChatMessage, normalizeAiPageContext } from '../../shared/api/contracts/ai/agentValidators';
import type { AgentMessageAttachment } from '../../shared/api/contracts/ai/agentMessageAttachments';
import { resolveMessagesFiles, withFilesText } from './ai/chatMessageMedia';
import { HttpError } from '../errors/HttpError';
import { buildPageContextPreload } from './ai/pageContextPreload.service';
import { resolveChatContextEntityBlock } from './ai/chatContextEntity.service';
import { auditContextualChatLaunch } from './ai/chatContextEntityLaunchAudit';
import { normalizeAiChatContextEntityRef } from '../../shared/api/contracts/ai/chatContextEntity';
import type { AuthRequestContext } from '../middleware/auth.middleware';
import { buildAiSystemContext } from '../../shared/api/contracts/ai/pageContext';
import {
  createStudioLinkStreamGuard,
  isProductAudience,
  PRODUCT_AUDIENCE_RULES,
  stripStudioLinks,
  type AssistantAudienceScope,
} from '../../shared/api/contracts/ai/assistantAudience';

/** CACL — the record a launched chat carries; the server loads it with `auth`. */
export type AiChatEntityOptions = {
  contextEntity?: unknown;
  auth?: AuthRequestContext;
  /** #31 decision 26 — decided by the controller from the chat's portal. */
  audience?: AssistantAudienceScope;
};

const buildSystemContext = async (
  pageContext?: unknown,
  contextResources?: unknown,
  entityOptions?: AiChatEntityOptions,
) => {
  const settings = aiManager.getSettings();
  const normalizedPageContext = normalizeAiPageContext(pageContext);
  const normalizedResources = normalizeChatContextResourceIds(contextResources);
  const contextEntity = normalizeAiChatContextEntityRef(entityOptions?.contextEntity);
  const effectiveResources = resolveChatContextResources(
    'ask',
    normalizedResources,
    normalizedPageContext,
    { hasProjectNotes: Boolean(settings?.projectNotes?.trim()), contextEntity },
  );
  const entityBlock = await resolveChatContextEntityBlock(
    contextEntity,
    effectiveResources,
    entityOptions?.auth,
  );

  // #31 decision 26 — a product portal gets the product assistant: no standards, code, notes or Studio preloads.
  if (isProductAudience(entityOptions?.audience)) {
    const agent = agentRegistry.forAudience(entityOptions?.audience);
    const productParts = [buildAiSystemContext(normalizedPageContext, agent.identity), '', PRODUCT_AUDIENCE_RULES];
    const agentInstructions = agentInstructionsBlock(agent);
    if (agentInstructions) productParts.push('', agentInstructions);
    return { systemContext: productParts.join('\n'), entityBlock };
  }

  const base = buildAiSystemContextWithResources(
    normalizedPageContext,
    effectiveResources,
    APPENDO_ASK_BASE_CONTEXT,
    { projectNotes: settings?.projectNotes, askMode: true },
  );

  const parts = [base];
  const agentInstructions = agentInstructionsBlock(agentRegistry.forAudience(entityOptions?.audience));
  if (agentInstructions) parts.push('', agentInstructions);
  // Ask has no tools: lookup profile only, never the Agent coding seeds (playbook, workflow shards).
  const preload = await buildPageContextPreload(normalizedPageContext, '', 'ask_lookup');
  if (preload.block?.trim()) {
    parts.push('', preload.block.trim());
  }

  return { systemContext: parts.join('\n'), entityBlock };
};

/** #327 P3 — the record's text is data: it goes in a user turn, never in the system text. */
const withAttachedRecord = (messages: ChatMessage[], entityBlock: string | null | undefined): ChatMessage[] => (
  entityBlock?.trim()
    ? [{ role: 'user', content: wrapAttachedRecord(entityBlock.trim()) }, ...messages]
    : messages
);

const maybeAuditAskLaunch = (
  messages: ChatMessage[],
  entityOptions?: AiChatEntityOptions,
): void => {
  const contextEntity = normalizeAiChatContextEntityRef(entityOptions?.contextEntity);
  if (!contextEntity) return;
  const userTurns = messages.filter((message) => message.role === 'user').length;
  if (userTurns > 1) return;
  auditContextualChatLaunch({
    auth: entityOptions?.auth,
    contextEntity,
    channel: 'ask',
  });
};

type AskMessage = ChatMessage & { attachments?: AgentMessageAttachment[] };

export const normalizeAskMessagesForModel = (messages: unknown): AskMessage[] => {
  if (!messages || !Array.isArray(messages)) {
    throw new HttpError(400, 'Messages array is required.');
  }

  try {
    return messages.map((message, index) => {
      const normalized = normalizeAgentChatMessage(message, index);
      if (normalized.role === 'tool') {
        throw new AiValidationError(`Message at index ${index} has invalid role "tool".`);
      }
      return {
        role: normalized.role,
        content: normalized.content,
        ...(normalized.attachments?.length ? { attachments: normalized.attachments } : {}),
      };
    });
  } catch (error) {
    if (error instanceof AiValidationError) {
      throw new HttpError(400, error.message);
    }
    throw error;
  }
};

/** #31 — the messages' files as the model takes them (media parts, or text), read from the File Store. */
const withAskFiles = async (
  messages: AskMessage[],
  modelId: string | undefined,
  entityOptions?: AiChatEntityOptions,
): Promise<ChatMessage[]> => {
  const userId = entityOptions?.auth?.userId;
  if (!userId || !messages.some((message) => message.attachments?.length)) {
    return messages.map(({ role, content }) => ({ role, content }));
  }
  let vision = false;
  try {
    vision = Boolean(aiManager.resolveModel(modelId).entry.capabilities.vision);
  } catch {
    vision = false;
  }
  const files = await resolveMessagesFiles(messages, userId, { vision });
  return messages.map(({ role, content }, index) => ({
    role,
    content: withFilesText(content, files[index] ?? null),
    ...(role === 'user' && files[index]?.media.length ? { media: files[index]!.media } : {}),
  }));
};

/** The model the user picked, else the one the admin chose for this agent (#242), else none: the default. */
const askModelId = (settings: AiSettings, modelId: unknown, entityOptions?: AiChatEntityOptions): string | undefined => resolveAgentModelId({
  requestedModelId: typeof modelId === 'string' ? modelId : undefined,
  agentModelId: agentRegistry.forAudience(entityOptions?.audience).modelId,
  needsTools: false,
  defaultModelId: settings.defaultModelId,
  models: settings.models ?? [],
});

export class AiService {
  async chat(
    messages: unknown,
    modelId?: unknown,
    pageContext?: unknown,
    contextResources?: unknown,
    entityOptions?: AiChatEntityOptions,
  ) {
    const settings = aiManager.getSettings();
    if (!settings?.enabled) {
      throw new HttpError(503, 'AI is disabled in platform settings.');
    }

    await refreshAgentOverrides();
    const resolvedModelId = askModelId(settings, modelId, entityOptions);

    // Outside the try: a record the user may not read must surface as its own 403/404.
    const normalizedMessages = await withAskFiles(normalizeAskMessagesForModel(messages), resolvedModelId, entityOptions);
    const { systemContext, entityBlock } = await buildSystemContext(pageContext, contextResources, entityOptions);
    maybeAuditAskLaunch(normalizedMessages, entityOptions);

    try {
      const text = stripStudioLinks(await aiManager.processChat(
        withAttachedRecord(normalizedMessages, entityBlock),
        resolvedModelId,
        systemContext,
      ), entityOptions?.audience);
      return { body: { text, modelId: resolvedModelId ?? settings.defaultModelId } };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI request failed.';
      if (/does not support chat/i.test(message)) {
        throw new HttpError(400, message);
      }
      if (/not configured|disabled|not found/i.test(message)) {
        throw new HttpError(503, message);
      }
      throw error;
    }
  }

  async chatStream(
    messages: unknown,
    modelId: unknown,
    onDelta: (delta: string) => void,
    pageContext?: unknown,
    contextResources?: unknown,
    entityOptions?: AiChatEntityOptions,
  ) {
    const settings = aiManager.getSettings();
    if (!settings?.enabled) {
      throw new HttpError(503, 'AI is disabled in platform settings.');
    }

    await refreshAgentOverrides();
    const resolvedModelId = askModelId(settings, modelId, entityOptions);

    // Outside the try: a record the user may not read must surface as its own 403/404.
    const normalizedMessages = await withAskFiles(normalizeAskMessagesForModel(messages), resolvedModelId, entityOptions);
    const { systemContext, entityBlock } = await buildSystemContext(pageContext, contextResources, entityOptions);
    maybeAuditAskLaunch(normalizedMessages, entityOptions);

    // #31 decision 26 — streamed text loses its Studio links in a product portal.
    const streamGuard = createStudioLinkStreamGuard(entityOptions?.audience);
    try {
      const result = await aiManager.processChatStream(
        withAttachedRecord(normalizedMessages, entityBlock),
        resolvedModelId,
        (delta) => {
          const text = streamGuard.push(delta);
          if (text) onDelta(text);
        },
        systemContext,
      );
      const held = streamGuard.flush();
      if (held) onDelta(held);

      return {
        body: {
          text: stripStudioLinks(result.text, entityOptions?.audience),
          modelId: result.modelId,
          streamed: result.streamed,
        },
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI request failed.';
      if (/does not support chat/i.test(message)) {
        throw new HttpError(400, message);
      }
      if (/not configured|disabled|not found/i.test(message)) {
        throw new HttpError(503, message);
      }
      throw error;
    }
  }
}
