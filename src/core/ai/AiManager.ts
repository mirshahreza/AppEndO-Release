import type { AgentMode, AgentStreamEvent } from '../../shared/api/contracts/ai/agentTypes';
import { resolveAgentModelId, resolveCodingModelId } from './agent/codingModelRoute';
import { resolveFallbackModelId } from './agent/fallbackModelRoute';
import type { AiAgentSettings, AiModelEntry, AiProviderKind, AiRemoteModelSummary, AiSettings } from '../../shared/api/contracts/ai/types';
import {
  DEFAULT_AI_CAPABILITIES,
  getAiProviderLabel,
  isAiModelChatCapable,
} from '../../shared/api/contracts/ai/constants';
import { resolveAiProviderConfig } from '../../shared/api/contracts/ai/validators';
import { LogLevel, LogMethod, logger } from '../logging/Logger';
import type { ChatMessage, IAiProvider } from './IAiProvider';
import { createProviderForModel, createProviderForSettingsModel } from './providers/providerFactory';
import { AgentOrchestrator } from './agent/AgentOrchestrator';
import { resolveRunTokenBudget } from './agent/runTokenBudget';
import { createOrchestrationPolicy } from './agent/orchestrationPolicy';
import type { AgentMessage, AgentRunConfig, AgentRunResult } from './agent/types';
import type { TurnExecutionProfile } from './agent/turnExecutionProfile';
import type { PreloadedRetrieveState } from './agent/retrieveBundle';
import type { AiChatContextEntityRef } from '../../shared/api/contracts/ai/chatContextEntity';
import { createPhase1ToolRegistry } from './tools/ToolRegistry';
import {
  createStudioLinkStreamGuard,
  isProductAudience,
  stripStudioLinks,
  stripStudioLinksDeep,
  type AssistantAudienceScope,
} from '../../shared/api/contracts/ai/assistantAudience';
import { registerNativeTools } from './tools/native/registerNativeTools';
import { agentRegistry } from './agents/agentRegistry';
import { capByAgent } from '../../shared/api/contracts/ai/agentDefinition';
import { DEFAULT_MAX_ITERATIONS_ASK } from './agent/runTokenBudget';
import type { ToolRegistry } from './tools/ToolRegistry';
import type { AiPageContext } from '../../shared/api/contracts/ai/pageContext';
import type { AiChatContextResourceId } from '../../shared/api/contracts/ai/chatContextResources';
import type { AiCapabilityPackId } from '../../shared/api/contracts/ai/capabilityPacks';
import type { McpAccessContextSnapshot } from '../../shared/api/contracts/ai/mcpAccess';
import type { FunctionDocAccessPrincipal } from '../../shared/api/openapi/buildManagedFunctionOpenApi';
import { isLocalAiModelId, maskPromptBlockForModel } from '../../server/services/ai/privacy/cloudModelPrivacy';
import { listEdgeModels } from '../../server/services/data-api/edgeModelStore';
import { resolveRuntimeModelProfile } from '../../server/services/ai/localModels/modelProfileRuntime';
import { resolveRunEvalBarKeys } from '../../shared/lib/endo/evalAutonomy';
import { currentRunAttribution } from './agent/runAttribution';
import { isAiBudgetExceededError, runWithAiUsageContext } from './usage/aiUsageMeter';
import { aiBudgetSpentReply } from './usage/aiBudgetReply';
import { resolveRunCultureContext } from './agent/runCultureContext';

type RegisteredModel = {
  entry: AiModelEntry;
  provider: IAiProvider;
};

export class AiManager {
  private static instance: AiManager;
  private models = new Map<string, RegisteredModel>();
  private settings: AiSettings | null = null;
  private defaultSystemContext = 'You are AppEnd OS Assistant, an elite software architect and AI orchestrator. Provide concise, highly technical responses.';

  private constructor() {}

  public static getInstance(): AiManager {
    if (!AiManager.instance) {
      AiManager.instance = new AiManager();
    }
    return AiManager.instance;
  }

  @LogMethod({ id: 'AiManager.reloadFromSettings', minLevel: LogLevel.INFO })
  public reloadFromSettings(settings: AiSettings) {
    this.settings = settings;
    this.models.clear();

    settings.models.forEach((entry) => {
      if (!entry.enabled) return;

      const providerConfig = resolveAiProviderConfig(settings, entry.provider);
      if (entry.provider !== 'ollama' && !providerConfig?.apiKey?.trim()) return;

      try {
        const provider = createProviderForModel(entry, providerConfig);
        this.models.set(entry.id, { entry, provider });
        logger.info('AiManager', 'Registered AI model', {
          modelId: entry.id,
          provider: getAiProviderLabel(entry.provider, entry.providerLabel),
        });
      } catch (error) {
        logger.warn('AiManager', 'Skipped AI model registration', {
          modelId: entry.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    });
  }

  public getSettings(): AiSettings | null {
    return this.settings;
  }

  @LogMethod({ id: 'AiManager.resolveModel' })
  public resolveModel(modelId?: string): RegisteredModel {
    const settings = this.settings;
    if (!settings?.enabled) {
      throw new Error('AI is disabled in platform settings.');
    }

    const resolvedId = modelId?.trim() || settings.defaultModelId;
    const registered = this.models.get(resolvedId);
    if (!registered) {
      throw new Error(`AI model "${resolvedId}" is not configured or enabled.`);
    }
    return registered;
  }

  @LogMethod({ id: 'AiManager.processChat' })
  public async processChat(
    messages: ChatMessage[],
    modelId?: string,
    systemContext?: string,
  ): Promise<string> {
    const { entry, provider } = this.resolveModel(modelId);
    if (!isAiModelChatCapable(entry)) {
      throw new Error(
        `AI model "${entry.name}" (${entry.modelId}) does not support chat. Use a chat-capable model instead.`,
      );
    }
    return provider.chat(messages, systemContext ?? this.defaultSystemContext);
  }

  public canStreamModel(modelId?: string): boolean {
    try {
      const { entry, provider } = this.resolveModel(modelId);
      return Boolean(entry.capabilities.streaming && typeof provider.streamChat === 'function');
    } catch {
      return false;
    }
  }

  @LogMethod({ id: 'AiManager.processChatStream' })
  public async processChatStream(
    messages: ChatMessage[],
    modelId: string | undefined,
    onDelta: (delta: string) => void,
    systemContext?: string,
  ): Promise<{ text: string; modelId: string; streamed: boolean }> {
    const { entry, provider } = this.resolveModel(modelId);
    if (!isAiModelChatCapable(entry)) {
      throw new Error(
        `AI model "${entry.name}" (${entry.modelId}) does not support chat. Use a chat-capable model instead.`,
      );
    }

    const resolvedContext = systemContext ?? this.defaultSystemContext;
    if (entry.capabilities.streaming && typeof provider.streamChat === 'function') {
      const text = await provider.streamChat(messages, resolvedContext, onDelta);
      return { text, modelId: entry.id, streamed: true };
    }

    const text = await provider.chat(messages, resolvedContext);
    onDelta(text);
    return { text, modelId: entry.id, streamed: false };
  }

  @LogMethod({ id: 'AiManager.testModel' })
  public async testModel(modelId: string): Promise<string> {
    const settings = this.settings;
    const entry = settings?.models.find((model) => model.id === modelId);
    if (!entry || !settings) {
      throw new Error(`AI model "${modelId}" was not found.`);
    }

    const provider = createProviderForSettingsModel(settings, entry);
    if (provider.testConnection) {
      return provider.testConnection();
    }
    if (!isAiModelChatCapable(entry)) {
      return `Model "${entry.name}" is configured for ${entry.capabilities.imageGeneration ? 'image generation' : 'specialized use'} and does not support chat tests.`;
    }
    return provider.chat([{ role: 'user', content: 'ping' }]);
  }

  @LogMethod({ id: 'AiManager.testProvider' })
  public async testProvider(providerKind: AiModelEntry['provider']): Promise<string> {
    const settings = this.settings;
    if (!settings) {
      throw new Error('AI settings are not loaded.');
    }

    const candidate = settings.models.find((model) => model.provider === providerKind);
    if (!candidate) {
      throw new Error(`No model is configured for provider "${providerKind}".`);
    }

    return this.testModel(candidate.id);
  }

  @LogMethod({ id: 'AiManager.listRemoteModels' })
  public async listRemoteModels(providerKind: AiProviderKind): Promise<AiRemoteModelSummary[]> {
    const settings = this.settings;
    if (!settings) {
      throw new Error('AI settings are not loaded.');
    }

    const providerConfig = resolveAiProviderConfig(settings, providerKind);
    if (!providerConfig) {
      throw new Error(`Provider "${providerKind}" was not found.`);
    }

    const probeEntry: AiModelEntry = {
      id: `__remote-models-probe-${providerKind}`,
      name: 'Remote model probe',
      provider: providerKind,
      providerLabel: providerConfig.providerLabel,
      modelId: 'probe',
      enabled: false,
      capabilities: { ...DEFAULT_AI_CAPABILITIES },
    };

    const provider = createProviderForModel(probeEntry, providerConfig);
    if (!provider.listRemoteModels) {
      throw new Error(`Provider "${providerKind}" does not support listing remote models.`);
    }

    return provider.listRemoteModels();
  }

  public isModelToolsCapable(modelId?: string): boolean {
    try {
      const { entry, provider } = this.resolveModel(modelId);
      return Boolean(entry.capabilities.tools && typeof provider.chatWithTools === 'function');
    } catch {
      return false;
    }
  }

  @LogMethod({ id: 'AiManager.processAgentRun' })
  public async processAgentRun(input: {
    messages: AgentMessage[];
    mode: AgentMode;
    modelId?: string;
    pageContext?: AiPageContext;
    contextResources?: AiChatContextResourceId[];
    enabledMcpServerIds?: string[];
    enabledCapabilityPackIds?: readonly AiCapabilityPackId[];
    persistedHistorySummary?: string;
    planIssueNumber?: number;
    planIssueBody?: string;
    docAccessPrincipal?: FunctionDocAccessPrincipal;
    mcpAccessContext?: McpAccessContextSnapshot;
    pageContextPreload?: string;
    contextEntityBlock?: string;
    runCultureBlock?: string;
    /** #31 decision 22 — the run's user's own assistant memory. */
    userMemoryBlock?: string;
    contextEntity?: AiChatContextEntityRef;
    preloadedRetrieve?: PreloadedRetrieveState;
    executionProfile: TurnExecutionProfile;
    useEngineeringPipeline?: boolean;
    prepareRegistry?: (registry: ToolRegistry) => Promise<void>;
    onEvent?: (event: AgentStreamEvent) => void;
    beforeFinish?: AgentRunConfig['beforeFinish'];
    /**
     * V5 Phase P11 § V5-21 — a stable pair lets `AgentOrchestrator.run()` resume/reconcile a
     * prior attempt's event log (P09 § V5-13) instead of starting a fresh random one. Only the
     * background job executor (`agentTaskJobExecutor.ts`) passes these today; the ordinary
     * synchronous chat path (`AgentRuntime.ts`) still omits them, unchanged.
     */
    taskId?: string;
    attemptId?: string;
    /** #201 — the signed-in user (approval of risky EndO actions). */
    actorUserId?: number;
    /** #31 — continues a run that waited for the user's approval. */
    resume?: AgentRunConfig['resume'];
    /** #31 decision 26 — Studio or product portal (product: product tools only, no Studio links). */
    audience?: AssistantAudienceScope;
    /** #31 decision 28 — the run's culture, for the polite "budget spent" answer. */
    cultureId?: string;
  }): Promise<AgentRunResult> {
    const settings = this.settings;
    if (!settings?.enabled) {
      throw new Error('AI is disabled in platform settings.');
    }

    const agent = agentRegistry.forAudience(input.audience);
    // #201 phase 2 — coding runs use agent.codingModelId when the model was an automatic choice.
    const modelChoice = { defaultModelId: settings.defaultModelId, models: settings.models ?? [] };
    const effectiveModelId = resolveAgentModelId({
      ...modelChoice,
      requestedModelId: resolveCodingModelId({
        ...modelChoice,
        mode: input.mode,
        executionProfile: input.executionProfile,
        requestedModelId: input.modelId,
        codingModelId: settings.agent?.codingModelId,
      }),
      agentModelId: agent.modelId,
      needsTools: true,
    });
    const { entry, provider } = this.resolveModel(effectiveModelId);
    if (!isAiModelChatCapable(entry)) {
      throw new Error(
        `AI model "${entry.name}" (${entry.modelId}) does not support chat. Use a chat-capable model instead.`,
      );
    }
    if (!entry.capabilities.tools || typeof provider.chatWithTools !== 'function') {
      throw new Error(
        `AI model "${entry.name}" does not support tool calling. Enable a model with tools capability.`,
      );
    }

    const agentSettings: AiAgentSettings = {
      ...settings.agent,
      maxIterations: capByAgent(settings.agent.maxIterations, agent.limits?.maxIterations),
      maxIterationsVibe: capByAgent(settings.agent.maxIterationsVibe, agent.limits?.maxIterations),
      maxIterationsAsk: capByAgent(settings.agent.maxIterationsAsk ?? DEFAULT_MAX_ITERATIONS_ASK, agent.limits?.maxIterations),
      maxToolCallsPerTurn: capByAgent(settings.agent.maxToolCallsPerTurn, agent.limits?.maxToolCallsPerTurn),
    };
    const toolRegistry = createPhase1ToolRegistry(
      input.mode,
      agentSettings.allowedNativeToolGroups,
      input.executionProfile,
      input.audience,
    );
    const productAudience = isProductAudience(input.audience);
    registerNativeTools(toolRegistry);
    if (input.prepareRegistry) {
      await input.prepareRegistry(toolRegistry);
    }

    const modelProfile = resolveRuntimeModelProfile(settings, entry);
    const config: AgentRunConfig = {
      mode: input.mode,
      agentSettings,
      pageContext: input.pageContext,
      contextResources: input.contextResources,
      contextWorkingTurns: agentSettings.contextWorkingTurns,
      // #31 A5 — history is condensed to the model profile's context size, and the profile caps
      // how many tools one turn sends.
      maxTokensPerRun: capByAgent(
        resolveRunTokenBudget(agentSettings.maxTokensPerRun, modelProfile.contextWindowTokens),
        agent.limits?.maxTokensPerRun,
      ),
      maxToolsPerTurn: modelProfile.maxToolsPerTurn,
      planIssueNumber: input.planIssueNumber,
      planIssueBody: input.planIssueBody,
      docAccessPrincipal: input.docAccessPrincipal,
      mcpAccessContext: input.mcpAccessContext,
      enabledCapabilityPackIds: input.enabledCapabilityPackIds,
      persistedHistorySummary: input.persistedHistorySummary,
      pageContextPreload: input.pageContextPreload,
      // #31 decision 27 — an attached record's personal values (e.g. a Work Item's input JSON)
      // reach a cloud model masked.
      contextEntityBlock: maskPromptBlockForModel(input.contextEntityBlock, settings, entry.id, listEdgeModels),
      runCultureBlock: input.runCultureBlock,
      userMemoryBlock: input.userMemoryBlock,
      contextEntity: input.contextEntity,
      preloadedRetrieve: input.preloadedRetrieve,
      executionProfile: input.executionProfile,
      useEngineeringPipeline: input.useEngineeringPipeline,
      taskId: input.taskId,
      attemptId: input.attemptId,
      actorUserId: input.actorUserId,
      ...(input.resume ? { resume: input.resume } : {}),
      ...(input.beforeFinish ? { beforeFinish: input.beforeFinish } : {}),
      ...(input.audience ? { audience: input.audience } : {}),
      governanceDepth: agentSettings.governanceDepth ?? 'AUTO',
      repoMapBlock: !productAudience && input.mode === 'agent' && input.executionProfile === 'agent_implement'
        ? await buildTaskRepoMapBlockSafe(lastUserText(input.messages))
        : undefined,
    };

    const fallbackModelId = resolveFallbackModelId({
      modelId: entry.id,
      fallbackModelId: settings.agent.fallbackModelId,
      models: settings.models ?? [],
      isLocal: (id) => isLocalAiModelId(settings, id),
      hasMedia: input.messages.some((message) => message.media?.length),
    });
    const fallback = fallbackModelId ? this.models.get(fallbackModelId) : undefined;
    const orchestrator = new AgentOrchestrator({
      provider,
      modelId: entry.id,
      ...(fallback ? { fallbackModels: [{ modelId: fallback.entry.id, provider: fallback.provider }] } : {}),
      toolRegistry,
      policy: createOrchestrationPolicy(agentSettings.orchestrationPolicy ?? 'react'),
    });

    // #31 decision 28 — every model call of the run is metered for its user and kind of work (Ask
    // is `chat`; other modes use the eval kind of the page), and a spent budget ends the run with
    // a polite answer instead of an error.
    const attribution = currentRunAttribution();
    try {
      return await runWithAiUsageContext({
        userId: input.actorUserId,
        kind: input.mode === 'ask' ? 'chat' : resolveRunEvalBarKeys(input.pageContext)[0],
        audience: input.audience?.audience,
        runKey: attribution?.runId,
        chatSessionId: attribution?.chatSessionId,
      }, () => this.runOrchestrator(orchestrator, input, config, productAudience));
    } catch (error) {
      if (!isAiBudgetExceededError(error)) throw error;
      const text = await aiBudgetSpentReply(resolveRunCultureContext({ cultureId: input.cultureId }).language);
      input.onEvent?.({ type: 'budget_spent' });
      input.onEvent?.({ type: 'text_delta', text });
      return { text, modelId: entry.id, iterationCount: 0, traces: [], unfinished: 'budget' };
    }
  }

  private async runOrchestrator(
    orchestrator: AgentOrchestrator,
    input: Parameters<AiManager['processAgentRun']>[0],
    config: AgentRunConfig,
    productAudience: boolean,
  ): Promise<AgentRunResult> {
    // #31 decision 26 — in a product portal every event and the final text lose their Studio links.
    if (!productAudience) {
      return orchestrator.run(input.messages, config, { onEvent: input.onEvent });
    }
    const streamGuard = createStudioLinkStreamGuard(input.audience);
    const flushHeld = (): void => {
      const rest = streamGuard.flush();
      if (rest) input.onEvent?.({ type: 'text_delta', text: rest });
    };
    try {
      const result = await orchestrator.run(input.messages, config, {
        onEvent: (event) => {
          if (event.type === 'text_delta') {
            const text = streamGuard.push(event.text);
            if (text) input.onEvent?.({ ...event, text });
            return;
          }
          flushHeld();
          input.onEvent?.(stripStudioLinksDeep(event, input.audience));
        },
      });
      return { ...result, text: stripStudioLinks(result.text, input.audience) };
    } finally {
      flushHeld();
    }
  }
}

const lastUserText = (messages: AgentMessage[]): string => (
  [...messages].reverse().find((message) => message.role === 'user')?.content?.trim() ?? ''
);

/** #201 phase 2 — the task-ranked repo map never blocks or fails a run (4 s cap). */
const buildTaskRepoMapBlockSafe = async (query: string): Promise<string | undefined> => {
  if (!query) return undefined;
  try {
    // Dynamic import: the repo map pulls in the search indexes, which import this module.
    const { buildTaskRepoMapBlock } = await import('./tools/native/repoMap');
    return await Promise.race([
      buildTaskRepoMapBlock(query),
      new Promise<undefined>((resolve) => { setTimeout(() => resolve(undefined), 4_000); }),
    ]);
  } catch {
    return undefined;
  }
};

export const aiManager = AiManager.getInstance();
