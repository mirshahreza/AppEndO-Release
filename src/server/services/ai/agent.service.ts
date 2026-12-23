import { aiManager } from '../../../core/ai/AiManager';
import type { AgentMessage, AgentRunResume } from '../../../core/ai/agent/types';
import type { AgentRunRequest, AgentStreamEvent } from '../../../shared/api/contracts/ai/agentTypes';
import {
  normalizeAgentApplyRequest,
  normalizeAgentChatLatencyRequest,
  normalizeAgentProposalFeedbackRequest,
  normalizeAgentRollbackRequest,
  normalizeAgentRunRequest,
} from '../../../shared/api/contracts/ai/agentValidators';
import { AiValidationError } from '../../../shared/api/contracts/ai/errors';
import type { FunctionDocAccessPrincipal } from '../../../shared/api/openapi/buildManagedFunctionOpenApi';
import type { AiMcpServerConfig, AiSettings } from '../../../shared/api/contracts/ai/types';
import type { AiAgentCapabilityScope, AiCapabilityPackId } from '../../../shared/api/contracts/ai/capabilityPacks';
import type { McpAccessContextSnapshot } from '../../../shared/api/contracts/ai/mcpAccess';
import type { AutonomyTier } from '../../../core/ai/agent/autonomyTier';
import { findChatSessionForUser } from '../../domain/ai/chatHistoryRepository';
import { HttpError } from '../../errors/HttpError';
import type { AuthRequestContext } from '../../middleware/auth.middleware';
import { resolveChatContextEntityBlock } from './chatContextEntity.service';
import { auditContextualChatLaunch } from './chatContextEntityLaunchAudit';
import { holdMcpServers } from './mcp/mcpToolAdapter';
import { resolveEnabledMcpServers } from './mcp/McpBridge';
import { resolveEffectiveMcpServers } from './mcp/packageMcpRegistry';
import {
  assertAgentRunWithinMcpAccess,
  intersectAgentRunCapabilityScope,
  mcpAccessService,
  resolveEffectiveMcpAccessForUser,
} from './mcpAccess.service';
import { changeSetService } from './changeSet.service';
import { resolveMessagesFiles, withFilesText } from './chatMessageMedia';
import { ASK_AGENT_CAPABILITY_SCOPE } from '../../../shared/api/contracts/ai/capabilityPacks';
import { engineeringPipelineService } from '../endo/engineeringPipeline.service';
import { isV1DirectWriteBlocked, V1_DIRECT_WRITE_BLOCKED_MESSAGE } from '../../../shared/lib/endo/endoCutover';
import { isPromotionApprovalBinding } from '../../../shared/lib/endo/engineeringPipelineApprovalUi';
import { ingestPerceivedLatencySample } from '../../../shared/lib/endo/chatPerceivedLatencyTelemetry';
import { semanticPlanApprovalService } from '../endo/semanticPlanApproval.service';
import { agentRuntime } from './AgentRuntime';
import { getUserRolesForRequest } from '../../domain/users/userRoleRepository';
import { refreshAgentOverrides } from './agentOverrides.service';
import { agentRegistry } from '../../../core/ai/agents/agentRegistry';
import { clampAutonomyTier, resolveAutonomyTierForRun } from '../../../core/ai/agent/autonomyTier';
import { resolveRecordedEvalCeilings } from '../../../core/ai/eval/recordedEvalCeilings';
import { resolveRunAutonomyCeiling } from '../../../shared/lib/endo/evalAutonomy';
import type { AiPageContext } from '../../../shared/api/contracts/ai/pageContext';
import { formatRunCultureBlock, resolveRunCultureContext } from '../../../core/ai/agent/runCultureContext';
import { getUserMemoryService } from './userMemory.service';
import {
  capabilityScopeForAudience,
  isProductAudience,
  type AssistantAudienceScope,
} from '../../../shared/api/contracts/ai/assistantAudience';

type ResolvedAgentRunContext = {
  settings: AiSettings;
  messages: AgentMessage[];
  cleanMessagesForIntent: { role: AgentMessage['role']; content: string }[];
  effectiveMcpServers: AiMcpServerConfig[];
  runCapabilityScope: AiAgentCapabilityScope;
  enabledMcpServers: AiMcpServerConfig[];
  mcpAccessContext?: McpAccessContextSnapshot;
  autonomyTier: AutonomyTier;
  persistedHistorySummary?: string;
  /** #31 decision 22 — this user's own assistant memory, for the system prompt. */
  userMemoryBlock?: string;
};

/** #31 decision 22 — the run's user's memories only; a read failure never stops the run. */
const loadUserMemoryBlock = async (actorUserId: number): Promise<string | undefined> => {
  try {
    return await getUserMemoryService().buildPromptBlock(actorUserId);
  } catch {
    return undefined;
  }
};

/**
 * p-102 — extracted from `AgentService.runStream` so a background job (`agentTaskJobExecutor.ts`)
 * can resolve tool access exactly the same way the synchronous chat path does, instead of the
 * shortcut it used to take (a bare `aiManager.processAgentRun` call with no capability-pack/MCP
 * resolution at all — confirmed during design that this left background runs with almost no
 * usable tools). Same discipline as the rest of p-98: one resolver, not a second divergent path.
 */
/** Whether the run's model takes images and documents as message parts. */
const modelSeesMedia = (modelId?: string): boolean => {
  try {
    return Boolean(aiManager.resolveModel(modelId).entry.capabilities.vision);
  } catch {
    return false;
  }
};

export const resolveAgentRunContext = async (
  request: AgentRunRequest,
  actorUserId: number,
  audience?: AssistantAudienceScope,
): Promise<ResolvedAgentRunContext> => {
  const settings = aiManager.getSettings();
  if (!settings?.enabled) {
    throw new HttpError(503, 'AI is disabled in platform settings.');
  }
  // #242 — also when a waiting run goes on: today's settings hold, not those of the day it stopped.
  await refreshAgentOverrides();

  // #31 — files go to the model as media parts (or text for text files), read from the File Store.
  const files = await resolveMessagesFiles(request.messages, actorUserId, { vision: modelSeesMedia(request.modelId) });
  const messages: AgentMessage[] = request.messages.map((message, index) => ({
    role: message.role,
    content: withFilesText(message.content, files[index] ?? null),
    ...(files[index]?.media.length ? { media: files[index]!.media } : {}),
    ...(message.attachments?.length ? { carriesAttachedFiles: true } : {}),
    toolCallId: message.toolCallId,
    name: message.name,
  }));

  // Intent/routing uses what the user wrote, never the files' text.
  const cleanMessagesForIntent = request.messages.map((message) => ({
    role: message.role,
    content: message.content,
  }));

  const effectiveMcpServers = resolveEffectiveMcpServers(settings.mcpServers);

  const mcpAccess = await resolveEffectiveMcpAccessForUser(actorUserId, {
    settingsMcpServers: settings.mcpServers,
    mcpSettings: settings.mcp,
  });

  let sessionScope = undefined;
  let persistedHistorySummary: string | undefined;

  if (request.sessionId) {
    const session = await findChatSessionForUser(request.sessionId, actorUserId);
    if (session) {
      if (request.mode !== 'ask') {
        sessionScope = session.agentCapabilityScope;
      }
      persistedHistorySummary = session.contextHistorySummary ?? undefined;
    }
  }

  // #31 decision 26 — a product portal keeps only the product packs and no external MCP server.
  const runCapabilityScope = capabilityScopeForAudience(request.mode === 'ask'
    ? ASK_AGENT_CAPABILITY_SCOPE
    : intersectAgentRunCapabilityScope(
      {
        enabledCapabilityPackIds: request.enabledCapabilityPackIds as AiCapabilityPackId[] | undefined,
        enabledMcpServerIds: request.enabledMcpServerIds,
      },
      sessionScope,
      mcpAccess,
    ), audience);

  if (request.mode !== 'ask') {
    assertAgentRunWithinMcpAccess(
      runCapabilityScope,
      {
        enabledCapabilityPackIds: request.enabledCapabilityPackIds as AiCapabilityPackId[] | undefined,
        enabledMcpServerIds: request.enabledMcpServerIds,
      },
      mcpAccess,
      { userId: actorUserId, sessionId: request.sessionId },
    );
  }

  const enabledMcpServers = request.mode === 'ask'
    ? []
    : resolveEnabledMcpServers(
      effectiveMcpServers,
      runCapabilityScope.mcpServerIds,
    );

  const mcpAccessContext = request.mode === 'ask'
    ? undefined
    : await mcpAccessService.buildMcpAccessContextSnapshotForScope(
      runCapabilityScope,
      settings.mcpServers,
    );

  // V5 Phase P11 § V5-17 — reuses the same real role lookup already used by
  // mcpAccess.service.ts/login.service.ts, not a new/duplicate role-resolution path.
  const actorRoles = await getUserRolesForRequest(actorUserId);
  // #31 decision 20 — capped again by the eval ceiling of the run's kind of work (from its page).
  const evalCeiling = resolveRunAutonomyCeiling(request.pageContext as AiPageContext | undefined, resolveRecordedEvalCeilings());
  const autonomyTier = clampAutonomyTier(
    resolveAutonomyTierForRun(actorRoles, request.autonomyTier, evalCeiling.maxTier),
    agentRegistry.forAudience(audience).autonomyMax,
  );

  return {
    settings,
    messages,
    cleanMessagesForIntent,
    effectiveMcpServers,
    runCapabilityScope,
    enabledMcpServers,
    mcpAccessContext,
    autonomyTier,
    persistedHistorySummary,
    userMemoryBlock: await loadUserMemoryBlock(actorUserId),
  };
};

/**
 * #31 — a resumed run's saved messages carry no file bytes: the user turns that had attached
 * files get them back from the request's messages, read again from the File Store.
 */
const withRestoredMedia = (saved: AgentMessage[], resolved: AgentMessage[]): AgentMessage[] => saved.map((message) => {
  if (message.role !== 'user' || !message.carriesAttachedFiles || message.media) return message;
  const source = resolved.find((candidate) => candidate.role === 'user' && candidate.media && candidate.content === message.content);
  return source?.media ? { ...message, media: source.media } : message;
});

export class AgentService {
  async runStream(
    body: unknown,
    actorUserId: number,
    onEvent: (event: AgentStreamEvent) => void,
    options?: {
      docAccessPrincipal?: FunctionDocAccessPrincipal;
      auth?: AuthRequestContext;
      resume?: AgentRunResume;
      /** #31 decision 26 — decided by the caller from the chat's portal; never read from `body`. */
      audience?: AssistantAudienceScope;
    },
  ) {
    let request;
    try {
      request = normalizeAgentRunRequest(body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        throw new HttpError(400, error.message);
      }
      throw error;
    }

    if (request.mode === 'plan' && isProductAudience(options?.audience)) {
      throw new HttpError(400, 'Plan mode is for Studio. In a product portal use Ask or Agent mode.');
    }

    if (
      (request.mode === 'ask' || request.mode === 'agent' || request.mode === 'plan')
      && !aiManager.isModelToolsCapable(request.modelId)
    ) {
      throw new HttpError(
        400,
        `${request.mode === 'ask' ? 'Ask' : request.mode === 'plan' ? 'Plan' : 'Agent'} mode requires a model with Tools capability.`,
      );
    }

    // CACL — load the attached record with the user's own access before any model work starts.
    const contextEntityBlock = await resolveChatContextEntityBlock(
      request.contextEntity,
      request.contextResources,
      options?.auth,
    );
    if (request.contextEntity && contextEntityBlock && !options?.resume) {
      const userTurns = request.messages.filter((message) => message.role === 'user').length;
      if (userTurns <= 1) {
        auditContextualChatLaunch({
          auth: options?.auth,
          contextEntity: request.contextEntity,
          channel: 'agent',
        });
      }
    }

    const {
      messages,
      cleanMessagesForIntent,
      effectiveMcpServers,
      runCapabilityScope,
      enabledMcpServers,
      mcpAccessContext,
      autonomyTier,
      persistedHistorySummary,
      userMemoryBlock,
    } = await resolveAgentRunContext(request, actorUserId, options?.audience);

    const releaseMcpServers = holdMcpServers(enabledMcpServers.map((server) => server.id));
    try {
      return await agentRuntime.runTrajectory({
        request,
        messages: options?.resume ? withRestoredMedia(options.resume.messages, messages) : messages,
        cleanMessagesForIntent,
        actorUserId,
        effectiveMcpServers,
        runCapabilityScope,
        mcpAccessContext,
        autonomyTier,
        persistedHistorySummary,
        docAccessPrincipal: options?.docAccessPrincipal,
        contextEntityBlock,
        runCultureBlock: formatRunCultureBlock(resolveRunCultureContext({
          cultureId: request.cultureId,
          timeZone: request.timeZone,
        })),
        userMemoryBlock,
        contextEntity: request.contextEntity,
        ...(options?.resume ? { resume: options.resume } : {}),
        ...(options?.audience ? { audience: options.audience } : {}),
        onEvent,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Agent run failed.';
      if (/does not support tool calling/i.test(message)) {
        throw new HttpError(400, message);
      }
      if (/not configured|disabled|not found/i.test(message)) {
        throw new HttpError(503, message);
      }
      throw error;
    } finally {
      await releaseMcpServers();
    }
  }

  async apply(body: unknown, actorUserId: number) {
    let request;
    try {
      request = normalizeAgentApplyRequest(body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        throw new HttpError(400, error.message);
      }
      throw error;
    }

    const settings = aiManager.getSettings();
    if (!settings?.enabled) {
      throw new HttpError(503, 'AI is disabled in platform settings.');
    }

    if (isV1DirectWriteBlocked()) {
      throw new HttpError(403, V1_DIRECT_WRITE_BLOCKED_MESSAGE);
    }

    const result = await changeSetService.apply(request, actorUserId, settings.agent);
    return { body: { success: true as const, ...result } };
  }

  async rollback(body: unknown, actorUserId: number) {
    let request;
    try {
      request = normalizeAgentRollbackRequest(body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        throw new HttpError(400, error.message);
      }
      throw error;
    }

    const result = await changeSetService.rollback(request, actorUserId);
    return { body: { success: true as const, ...result } };
  }

  async recordProposalFeedback(body: unknown, actorUserId?: number) {
    let request;
    try {
      request = normalizeAgentProposalFeedbackRequest(body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        throw new HttpError(400, error.message);
      }
      throw error;
    }

    const result = await changeSetService.recordDismissedProposal(request, actorUserId);
    return { body: { success: true as const, ...result } };
  }

  async recordChatPerceivedLatency(body: unknown) {
    let request;
    try {
      request = normalizeAgentChatLatencyRequest(body);
    } catch (error) {
      if (error instanceof AiValidationError) {
        throw new HttpError(400, error.message);
      }
      throw error;
    }

    const sample = ingestPerceivedLatencySample({
      latencyMs: request.latencyMs,
      activityKind: request.activityKind,
    });
    return {
      body: {
        success: true as const,
        latencyMs: sample.latencyMs,
        activityKind: sample.activityKind,
        recordedAt: sample.recordedAt,
      },
    };
  }

  async getLatestApplyId(sessionId: number | undefined, actorUserId: number) {
    const result = await changeSetService.getLatestApplyDetails(sessionId, actorUserId);
    return { body: { success: true as const, ...result } };
  }

  async approveSemanticPlan(body: unknown, actorUserId: number) {
    const bindingId = typeof (body as { bindingId?: unknown })?.bindingId === 'string'
      ? (body as { bindingId: string }).bindingId.trim()
      : '';
    const execute = (body as { execute?: unknown })?.execute === true;

    if (!bindingId) {
      throw new HttpError(400, 'bindingId is required.');
    }

    if (isPromotionApprovalBinding(bindingId)) {
      if (!execute) {
        throw new HttpError(400, 'execute must be true for promotion approval.');
      }

      const promotion = engineeringPipelineService.executeApprovedPromotion(bindingId);
      return {
        body: {
          success: true as const,
          approvalKind: 'promotion' as const,
          execution: {
            promotionRunId: promotion.promotionRunId,
            promotionState: promotion.promotionState,
            promotionPreflightOk: promotion.promotionPreflightOk,
            packageSnapshotId: promotion.packageSnapshotId,
            packageRoundtripValidated: promotion.packageRoundtripValidated,
            runtimeActivatedCount: promotion.runtimeActivatedCount,
            runtimeActivationFailedCount: promotion.runtimeActivationFailedCount,
          },
        },
      };
    }

    const approved = semanticPlanApprovalService.approve(bindingId, String(actorUserId));
    const execution = execute
      ? engineeringPipelineService.executeApprovedBinding(bindingId)
      : undefined;

    return {
      body: {
        success: true as const,
        approvalKind: 'semantic_plan' as const,
        binding: approved,
        execution: execution
          ? {
            workspaceId: execution.workspaceId,
            revisionId: execution.revisionId,
            executedNodeCount: execution.executedNodeCount,
            failedNodeCount: execution.failedNodeCount,
            reconciledNodeCount: execution.reconciledNodeCount,
            verificationRunId: execution.verificationRunId,
            deployable: execution.deployable,
            verificationPassCount: execution.verificationPassCount,
            verificationFailCount: execution.verificationFailCount,
            promotionRunId: execution.promotionRunId,
            promotionState: execution.promotionState,
            promotionPreflightOk: execution.promotionPreflightOk,
            packageSnapshotId: execution.packageSnapshotId,
            packageRoundtripValidated: execution.packageRoundtripValidated,
            runtimeActivatedCount: execution.runtimeActivatedCount,
            runtimeActivationFailedCount: execution.runtimeActivationFailedCount,
            checkpointId: execution.checkpointId,
            changeSetId: execution.changeSetId,
            revisionFingerprint: execution.revisionFingerprint,
            mutationPathCount: execution.mutationPathCount,
            mutationPathPreview: execution.mutationPathPreview,
            workspaceStorageKind: execution.workspaceStorageKind,
            verifiedNodeCount: execution.verifiedNodeCount,
            revisionNumber: execution.revisionNumber,
            parentRevisionId: execution.parentRevisionId,
            workspaceState: execution.workspaceState,
            revisionState: execution.revisionState,
            workspaceLineageLabel: execution.workspaceLineageLabel,
            failedRevisionId: execution.failedRevisionId,
            repairRevisionId: execution.repairRevisionId,
            repairRevisionNumber: execution.repairRevisionNumber,
            changeGraphVerifiedCount: execution.verifiedNodeCount,
            changeGraphFailedCount: execution.failedNodeCount > 0 ? execution.failedNodeCount : undefined,
            verificationGraderSummary: execution.verificationGraderSummary,
            designerHandoff: execution.designerHandoff,
          }
          : undefined,
      },
    };
  }

  async executeRepairRevision(body: unknown, actorUserId: number) {
    const bindingId = typeof (body as { bindingId?: unknown })?.bindingId === 'string'
      ? (body as { bindingId: string }).bindingId.trim()
      : '';
    const workspaceId = typeof (body as { workspaceId?: unknown })?.workspaceId === 'string'
      ? (body as { workspaceId: string }).workspaceId.trim()
      : '';
    const repairRevisionId = typeof (body as { repairRevisionId?: unknown })?.repairRevisionId === 'string'
      ? (body as { repairRevisionId: string }).repairRevisionId.trim()
      : '';

    if (!bindingId || !workspaceId || !repairRevisionId) {
      throw new HttpError(400, 'bindingId, workspaceId, and repairRevisionId are required.');
    }

    void actorUserId;

    const execution = engineeringPipelineService.executeRepairRevision({
      bindingId,
      workspaceId,
      repairRevisionId,
    });

    return {
      body: {
        success: true as const,
        execution: {
          workspaceId: execution.workspaceId,
          revisionId: execution.revisionId,
          executedNodeCount: execution.executedNodeCount,
          failedNodeCount: execution.failedNodeCount,
          reconciledNodeCount: execution.reconciledNodeCount,
          verificationRunId: execution.verificationRunId,
          deployable: execution.deployable,
          verificationPassCount: execution.verificationPassCount,
          verificationFailCount: execution.verificationFailCount,
          promotionRunId: execution.promotionRunId,
          promotionState: execution.promotionState,
          promotionPreflightOk: execution.promotionPreflightOk,
          packageSnapshotId: execution.packageSnapshotId,
          packageRoundtripValidated: execution.packageRoundtripValidated,
          runtimeActivatedCount: execution.runtimeActivatedCount,
          runtimeActivationFailedCount: execution.runtimeActivationFailedCount,
          checkpointId: execution.checkpointId,
          changeSetId: execution.changeSetId,
          revisionFingerprint: execution.revisionFingerprint,
          mutationPathCount: execution.mutationPathCount,
          mutationPathPreview: execution.mutationPathPreview,
          workspaceStorageKind: execution.workspaceStorageKind,
          verifiedNodeCount: execution.verifiedNodeCount,
          revisionNumber: execution.revisionNumber,
          parentRevisionId: execution.parentRevisionId,
          workspaceState: execution.workspaceState,
          revisionState: execution.revisionState,
          workspaceLineageLabel: execution.workspaceLineageLabel,
          failedRevisionId: execution.failedRevisionId,
          repairRevisionId: execution.repairRevisionId,
          repairRevisionNumber: execution.repairRevisionNumber,
          repairReExecuted: execution.repairReExecuted,
          changeGraphVerifiedCount: execution.verifiedNodeCount,
          changeGraphFailedCount: execution.failedNodeCount > 0 ? execution.failedNodeCount : undefined,
          verificationGraderSummary: execution.verificationGraderSummary,
        },
      },
    };
  }
}
