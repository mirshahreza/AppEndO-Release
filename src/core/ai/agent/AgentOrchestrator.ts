import { DEFAULT_MAX_ITERATIONS_ASK, DEFAULT_MAX_TOKENS_PER_RUN } from './runTokenBudget';
import { createHash } from 'crypto';
import type {
  ChatWithToolsMessage,
  IAiProvider,
  ToolDefinition,
  ToolLoopApprovalRequest,
  ToolLoopApprovalResponse,
  ToolLoopRequest,
  ToolLoopTurn,
} from '../IAiProvider';
import { runStepwiseToolLoop } from './stepwiseToolLoop';
import { logger } from '../../logging/Logger';
import { HTTP_REQUEST_TOOL_NAME, redactHttpRequestArgsForTrace } from '../tools/httpRequestTool';
import {
  assembleAgentContext,
  buildExistingServerFunctionInspectReminder,
  estimateMessagesTokens,
  resolveExistingServerFunctionInspectState,
} from './contextAssembly';
import { resolveSegmentHistorySummary, shouldBuildSegmentHistorySummary } from './historySegmentSummary';
import { AgentContextMemory } from './contextMemory';
import type { OrchestrationPolicy } from './orchestrationPolicy';
import { defaultOrchestrationPolicy } from './orchestrationPolicy';
import type {
  AgentIterationTrace,
  AgentMessage,
  AgentPendingApproval,
  ApprovedToolArguments,
  AgentRunConfig,
  AgentRunPause,
  AgentRunResult,
  RecentToolInvocation,
  ToolCall,
  ToolResult,
} from './types';
import type { AgentStreamEvent, AgentPlanPayload } from '../../../shared/api/contracts/ai/agentTypes';
import { buildChangeSetsFromDrafts, createProposalId } from '../validation/changeSetBuilder';
import { validateProposal } from '../validation/proposalValidator';
import { applyEndoVerifyGate, computeEndoFileFingerprint } from '../validation/endoVerifyGate';
import { putProposalContext } from '../validation/proposalContextStore';
import type { ProposalValidationOptions } from '../validation/proposalValidator';
import { clearAgentDrafts, restoreAgentDrafts, runWithAgentDraftScope, snapshotAgentDrafts } from '../tools/native/agentDraftStore';
import { openEndoApprovalRecord, runApprovedToolCall, type EndoApprovalAsk } from '../tools/native/endoApprovalBroker';
import { currentRunAttribution } from './runAttribution';
import { isAiBudgetExceededError } from '../usage/aiUsageMeter';
import { forgetEndoVerifyState, hasUnverifiedFileDrafts, releaseEndoSandbox } from '../tools/native/endoSandbox';
import { clearAgentTodos } from '../tools/native/agentTodoStore';
import type { ToolRegistry } from '../tools/ToolRegistry';
import {
  compactToolObservation,
  serializeCompactToolObservation,
  SessionToolObservationStore,
} from './toolObservationCompact';
import { AgentImplementGate } from './agentImplementGate';
import { aiManager } from '../AiManager';
import {
  createCloudTextMask,
  createModelBoundToolResultGuard,
  isLocalAiModelId,
  resolveModelPrivacyPolicy,
  type ModelBoundToolResultGuard,
} from '../../../server/services/ai/privacy/cloudModelPrivacy';
import { listEdgeModels } from '../../../server/services/data-api/edgeModelStore';
import { serverText } from '../../culture/serverText';
import { replyLanguageOf } from './runCultureContext';
import { extractToolCallIntention, stripToolCallMetaArgs } from './toolCallMeta';
import { ASK_CLARIFYING_QUESTION_TOOL_NAME } from '../tools/native/askClarifyingQuestion';
import { UPDATE_TODO_LIST_TOOL_NAME } from '../tools/native/updateTodoList';
import {
  formatAgentActivityLabel,
  formatAgentPlanningStatus,
  formatAgentRepairLabel,
  formatContextCompressionActivity,
  formatAgentTurnSummaryMessage,
  formatDirectRetrieveNote,
  formatEmergencyCondenseDetail,
  formatIterationLimitMessage,
  formatProposalFinalizeMessage,
  formatUnresolvedValidationNotice,
  formatTokenPressureCompressionDetail,
  resolveUserDisplayLocale,
} from '../../../shared/lib/endo/agentActivityLabels';
import { resolveEffectiveUserIntent } from '../../../shared/lib/detectCodingIntent';
import { repairToolMessageSequence } from './toolMessageSequence';
import {
  formatTurnProfileLabel,
  resolveTurnExecutionProfile,
  type TurnExecutionProfile,
} from './turnExecutionProfile';
import { randomUUID } from 'crypto';
import { RuntimeEventSequencer, createRuntimeEvent, type AgentRuntimeEventType } from './runtimeEvents';
import { AgentEventStore, loadEventLog } from './AgentEventStore';
import {
  createInitialOperationalState,
  hashOperationalState,
  persistOperationalState,
  reduceOperationalState,
  replayOperationalState,
  type OperationalState,
} from './operationalState';
import { reconcileEventLogOnResume } from './crashRecovery';
import { resolveTaskContract } from './taskContract';
import {
  classifyToolCallActionClass,
  classifyMutationRisk,
  resolveGovernanceDepth,
  defaultOperationalPolicyEngine,
  type ActionValidation,
  type GovernanceDepth,
} from './operationalPolicyEngine';
import { resolveModelIdForTier } from './modelRouter';
import { capToolsForModel } from './toolCountCap';
import {
  EvidenceStore,
  deriveEvidenceFromToolResult,
  VERIFY_TOOL_NAMES,
} from './evidence';
import { HypothesisLedger, type Hypothesis } from './hypothesisLedger';
import { throwIfRunAborted } from './runAbort';
import { runErrorText } from './runErrorText';
import { ATTACHED_FILES_SOURCE, ATTACHED_RECORD_SOURCE, noteUntrustedContent, runWithUntrustedContentGuard, untrustedContentSources, UNTRUSTED_OUTPUT_NOTICE } from './untrustedContent';
import { PROPOSE_HYPOTHESIS_TOOL_NAME } from '../tools/native/proposeHypothesis';

/** C.4 — extra tool-observation prune when context nears the per-run token budget. */
const CONTEXT_TOKEN_PRESSURE_RATIO = 0.72;

const filterToolsForExecutionProfile = (
  tools: ToolDefinition[],
  profile: TurnExecutionProfile,
): ToolDefinition[] => {
  if (
    profile === 'agent_plan_review'
    || profile === 'agent_lookup'
    || profile === 'ask_lookup'
  ) {
    return tools.filter((tool) => !tool.name.startsWith('draft_'));
  }
  return tools;
};
import { shouldBlockV1ProposalForEngineering } from '../../../shared/lib/endo/endoCutover';

type AgentOrchestratorCallbacks = {
  onEvent?: (event: AgentStreamEvent) => void;
};

type AgentOrchestratorDeps = {
  provider: IAiProvider;
  modelId: string;
  toolRegistry: ToolRegistry;
  policy?: OrchestrationPolicy;
  /** #203 — models tried in order when a model call fails; the run stays on the one that answered. */
  fallbackModels?: ReadonlyArray<{ modelId: string; provider: IAiProvider }>;
  /**
   * #31 decisions 17 and 27 — runs on every tool result before the model sees it (the UI still
   * gets the full result). Default: personal values masked unless the model is local.
   */
  toolResultGuard?: ModelBoundToolResultGuard;
};

// p-63 A4 — 80k died mid-task on modern 200k-context models (F-6).

export const hashToolArgs = (args: Record<string, unknown>): string => (
  createHash('sha256').update(JSON.stringify(args)).digest('hex').slice(0, 16)
);

const chunkTextForStream = (text: string, chunkSize = 48): string[] => {
  if (!text) return [];
  const chunks: string[] = [];
  for (let index = 0; index < text.length; index += chunkSize) {
    chunks.push(text.slice(index, index + chunkSize));
  }
  return chunks;
};

const buildVibePlan = (
  messages: AgentMessage[],
  config: AgentRunConfig,
): AgentPlanPayload => {
  const lastUser = [...messages].reverse().find((message) => message.role === 'user');
  const intent = config.taskDecomposition?.summary
    ?? lastUser?.content?.trim().slice(0, 320)
    ?? 'Implement the requested change';
  const targetFiles: string[] = [];

  if (config.mode === 'plan') {
    targetFiles.push(config.planIssueNumber !== undefined ? `github-issue:${config.planIssueNumber}` : 'github-issue:new');
  } else if (config.pageContext?.layoutId) {
    targetFiles.push(config.pageContext.layoutId);
  } else if (config.pageContext?.path) {
    targetFiles.push(config.pageContext.path);
  } else {
    targetFiles.push('component-designer draft');
  }

  const defaultSteps = config.mode === 'plan'
    ? [
      'Review project standards and the active plan issue',
      'Read and search the code the plan touches',
      'Draft the plan as a GitHub issue with draft_github_issue (no auto-apply)',
      'Validate labels and scope (GitHub issues only) before user confirm',
    ]
    : [
      'Review project standards and current page context',
      'Search and read relevant code (glob → search → read_file verify)',
      'Draft proposed changes with draft_* tools',
      'Validate proposal against PROJECT_STANDARDS — the user accepts or rejects it',
    ];

  const steps = config.taskDecomposition?.workUnits?.length
    ? config.taskDecomposition.workUnits
    : defaultSteps;

  return { steps, targetFiles, intent };
};

const buildProposalValidationOptions = (config: AgentRunConfig): ProposalValidationOptions => ({
  mode: config.mode,
  agentSettings: config.agentSettings,
  pageContext: config.pageContext,
  userIntentPaths: config.mode === 'plan'
    ? undefined
    : config.pageContext?.path
      ? [config.pageContext.path]
      : undefined,
});

const formatRepairPrompt = (violations: NonNullable<AgentRunResult['validationViolations']>): string => {
  const lines = violations.map((violation) => `- [${violation.severity}] ${violation.message}`);
  return [
    'Proposal validation failed. Revise the draft_* output to fix these issues:',
    ...lines,
  ].join('\n');
};

const RETRIEVE_TOOL_NAMES = new Set([
  'read_file',
  'search_codebase',
  'glob_files',
  'list_dir',
  'get_feature_graph',
  'get_project_standards',
  'get_base_component_guide',
  'get_sandbox_reference',
  'get_server_function',
  'get_page_context',
]);

const isRetrieveToolName = (toolName: string): boolean => RETRIEVE_TOOL_NAMES.has(toolName);

/**
 * p-61 Phase B (B3) — the only harness→model channel. Reminders ride in a user-role message
 * (providers accept no mid-conversation system role) but are explicitly tagged so the model
 * can tell harness guidance from real user text. Replaces the old fake-user "nudge" messages
 * that polluted history with instructions the user never wrote.
 */
const wrapSystemReminder = (text: string): string => (
  `<system-reminder>\n${text}\n</system-reminder>`
);

const findOriginalUserIntent = (
  messages: AgentMessage[],
  pageContext?: AgentRunConfig['pageContext'],
): string => resolveEffectiveUserIntent(messages, pageContext);

const formatMaxIterationsStopMessage = (): string => (
  'Agent reached the iteration limit before creating a proposal. '
  + 'Try a more specific request, start a new chat, or raise maxIterationsVibe in Settings → AI.'
);

const ENGINEERING_PIPELINE_FINALIZE_MESSAGE =
  'V3 engineering cutover is active. This request uses the EndO engineering pipeline — '
  + 'v1 direct proposal apply is disabled. Complete Intent → Context → ASP → Change Graph → '
  + 'Workspace → Builders → Verification → Promotion.';

type IterationOutcome = {
  kind: 'tool_calls' | 'respond' | 'stop';
  text?: string;
  reason?: string;
};

/** What the next model call sends, once the step is prepared. */
type PreparedStep = { kind: 'ready'; systemContext: string; messages: AgentMessage[] };

/** Thrown inside the tool loop when preparing a step ended the run (a budget stop). */
const LOOP_ENDED = new Error('The agent loop ended before the next model call.');

/** #31 — thrown out of the loop when it stopped for the user's approval; `run` saves the pause. */
class AgentRunPausedSignal {
  constructor(readonly pause: AgentRunPause, readonly modelId: string) {}
}

const DENIED_RESULT: ToolResult = {
  ok: false,
  error: 'approval_denied',
  summary: 'The user did not approve this step. Nothing was changed.',
};

/** #201 — verify-before-finish loop. */
const MAX_VERIFY_REMINDERS = 3;
const VERIFY_BEFORE_FINISH_REMINDER = 'Before finishing: your file drafts changed since the last successful check. Run verify_typecheck (and run_tests with the related test files), fix every failure with draft_file_patch, and verify again. Then give the short final reply.';

export class AgentOrchestrator {
  private policy: OrchestrationPolicy;
  private readonly toolResultGuard: ModelBoundToolResultGuard;
  /** Every model of the run is local (no masking of its tool results). */
  private readonly runModelLocal: boolean;
  /** The model that answers now: the run's own, or the fallback it moved to. */
  private activeModelId: string;

  constructor(private readonly deps: AgentOrchestratorDeps) {
    this.policy = deps.policy ?? defaultOrchestrationPolicy;
    this.activeModelId = deps.modelId;
    // Results stay unmasked only when no model of the run, fallbacks included, is a cloud model.
    this.runModelLocal = [deps.modelId, ...(deps.fallbackModels ?? []).map((item) => item.modelId)]
      .every((modelId) => resolveModelPrivacyPolicy(aiManager.getSettings(), modelId).local);
    this.toolResultGuard = deps.toolResultGuard
      ?? createModelBoundToolResultGuard({ local: this.runModelLocal }, { listModels: listEdgeModels });
  }

  /**
   * #201 — each run gets its own draft store scope (keyed by the task id, so a resumed task
   * keeps its drafts). Concurrent runs never see or clear each other's drafts.
   */
  async run(
    messages: AgentMessage[],
    config: AgentRunConfig,
    callbacks?: AgentOrchestratorCallbacks,
  ): Promise<AgentRunResult> {
    const draftScopeId = config.taskId ?? randomUUID();
    try {
      // #31 (decision 21) — the run keeps its own record of untrusted content it has read.
      return await runWithAgentDraftScope(draftScopeId, () => runWithUntrustedContentGuard(async () => {
        // #31 — files the user attached (an image, a PDF, a text file) can hide instructions too.
        if (messages.some((message) => message.carriesAttachedFiles)) noteUntrustedContent(ATTACHED_FILES_SOURCE);
        if (config.contextEntityBlock?.trim()) noteUntrustedContent(ATTACHED_RECORD_SOURCE);
        // #31 — a resumed run gets back its drafts and what it knew about untrusted content.
        if (config.resume) {
          restoreAgentDrafts(config.resume.drafts);
          for (const source of config.resume.untrustedSources) noteUntrustedContent(source);
        }
        try {
          return await this.runInDraftScope(messages, config, callbacks);
        } catch (error) {
          if (!(error instanceof AgentRunPausedSignal)) throw error;
          return this.pauseForApproval(error, config, callbacks);
        }
      }));
    } finally {
      // #201 — the sandbox worktree only lives for the run.
      await releaseEndoSandbox(draftScopeId).catch(() => undefined);
      forgetEndoVerifyState(draftScopeId);
    }
  }

  /**
   * #31 — the run stopped for the user's approval: each request becomes an Inbox record and a card
   * in the chat, and the run returns what it needs to go on later (`AgentRunResult.paused`).
   */
  private async pauseForApproval(
    signal: AgentRunPausedSignal,
    config: AgentRunConfig,
    callbacks?: AgentOrchestratorCallbacks,
  ): Promise<AgentRunResult> {
    const attribution = currentRunAttribution();
    const approvals: AgentPendingApproval[] = [];
    for (const approval of signal.pause.approvals) {
      // eslint-disable-next-line no-await-in-loop
      const recordId = await openEndoApprovalRecord({
        approvalId: approval.approvalId,
        userId: config.actorUserId!,
        ask: approval.ask,
        ...(attribution?.runId ? { runId: attribution.runId } : {}),
        ...(attribution?.chatSessionId ? { chatSessionId: attribution.chatSessionId } : {}),
      });
      approvals.push({ ...approval, ...(recordId ? { recordId } : {}) });
      callbacks?.onEvent?.({
        type: 'approval_request',
        approvalId: approval.approvalId,
        kind: approval.ask.kind,
        subject: approval.ask.subject,
        ...(approval.ask.detail ? { detail: approval.ask.detail } : {}),
        ...(approval.ask.titleKey ? { titleKey: approval.ask.titleKey } : {}),
        ...(approval.ask.titleTexts ? { titleTexts: approval.ask.titleTexts } : {}),
        ...(approval.ask.form ? { form: approval.ask.form } : {}),
      });
    }
    return {
      text: '',
      modelId: signal.modelId,
      iterationCount: signal.pause.iteration,
      traces: [],
      paused: { ...signal.pause, approvals },
    };
  }

  private async runInDraftScope(
    messages: AgentMessage[],
    config: AgentRunConfig,
    callbacks?: AgentOrchestratorCallbacks,
  ): Promise<AgentRunResult> {
    const emit = (event: AgentStreamEvent) => {
      callbacks?.onEvent?.(event);
    };

    const maxIterations = config.mode === 'ask'
      ? (config.agentSettings.maxIterationsAsk ?? DEFAULT_MAX_ITERATIONS_ASK)
      : (config.mode === 'agent' || config.mode === 'plan')
        ? config.agentSettings.maxIterationsVibe
        : config.agentSettings.maxIterations;

    const maxTokensPerRun = config.maxTokensPerRun ?? DEFAULT_MAX_TOKENS_PER_RUN;
    const tokenBudgetHardStop = config.agentSettings.tokenBudgetHardStop !== false;
    const workingMessages: AgentMessage[] = [...messages];
    const observationStore = new SessionToolObservationStore();
    const contextMemory = new AgentContextMemory(workingMessages);
    const recentInvocations: RecentToolInvocation[] = [];
    const traces: AgentIterationTrace[] = [];
    const originalUserIntent = findOriginalUserIntent(messages, config.pageContext);
    // p-63 — user-facing activity/status text follows the user's language, never a hardcoded locale.
    const displayLocale = resolveUserDisplayLocale(originalUserIntent);
    const executionProfile = config.executionProfile
      ?? resolveTurnExecutionProfile(config.mode, originalUserIntent, config.pageContext);
    const runConfig: AgentRunConfig = { ...config, executionProfile };

    const harness = new AgentImplementGate(
      executionProfile,
      config.pageContext,
      originalUserIntent,
    );
    let iteration = config.resume?.iteration ?? 0;
    let tokensUsed = 0;
    let finalText = '';
    // Text already delivered to the client as live text_delta events by the most recent
    // LLM call — used to avoid re-emitting the final text a second time at finalize.
    let lastIterationStreamedText = '';
    /** The reply shown before a later step (a test reminder, a repair) started a new one. */
    let earlierStreamedText = '';
    type PendingHistorySummary = { done: boolean; text: string | undefined; promise: Promise<string | undefined> };
    let pendingHistorySummary: PendingHistorySummary | null = null;
    let proposalId: string | undefined;
    let changeSets: AgentRunResult['changeSets'];
    let validationOk: boolean | undefined;
    let validationViolations: AgentRunResult['validationViolations'];
    let contextHistorySummary = config.resume?.contextHistorySummary ?? config.persistedHistorySummary?.trim();
    let workflowNudgeCount = 0;
    let vibePlan: AgentRunResult['plan'];
    let serverFunctionTested = false;
    let serverFunctionLoaded = false;
    let projectStandardsRetrieveCount = 0;
    let inspectStandardsLoopNudgeSent = false;
    let retrievalOperationCount = 0;
    let draftToolCount = 0;
    let directRetrieveNoteEmitted = false;

    // V5 P01 — runtime event/state side-channel. Additive: never throws into the main chat flow
    // (persistence at the end is wrapped in try/catch), never changes existing traces/events/
    // AgentRunResult fields other than the new optional `runtimeState`.
    const runtimeTaskId = config.taskId ?? randomUUID();
    const runtimeAttemptId = config.attemptId ?? randomUUID();

    // V5 Phase P09 § V5-13 — crash-safe resume. Only meaningful when the caller explicitly
    // supplies a stable `taskId`/`attemptId` to continue (config.taskId/attemptId — P01 fields);
    // ad-hoc chat turns that don't set them get a fresh random pair every time (unchanged
    // behavior) and this block is a no-op for them. `loadEventLog` was, until this phase,
    // confirmed reachable only from tests — this is its first production call site.
    const priorEvents = (config.taskId && config.attemptId)
      ? loadEventLog(runtimeTaskId, runtimeAttemptId)
      : undefined;
    const priorMaxSequence = priorEvents?.length
      ? Math.max(...priorEvents.map((event) => event.sequence))
      : 0;

    const runtimeSequencer = new RuntimeEventSequencer(priorMaxSequence);
    const runtimeEventStore = new AgentEventStore(runtimeTaskId, runtimeAttemptId, priorEvents ?? []);
    let operationalState: OperationalState = priorEvents?.length
      ? replayOperationalState(runtimeTaskId, runtimeAttemptId, priorEvents)
      : createInitialOperationalState(runtimeTaskId, runtimeAttemptId);

    if (priorEvents?.length) {
      const { reconciliationEvent } = reconcileEventLogOnResume(
        runtimeTaskId,
        runtimeAttemptId,
        priorEvents,
        runtimeSequencer,
      );
      if (reconciliationEvent) {
        runtimeEventStore.append(reconciliationEvent);
        operationalState = reduceOperationalState(operationalState, reconciliationEvent);
      }
    }
    // V5 P11 (P10 § 33 follow-up) — captured once, after reconcile, for taskOutcomeTelemetry.
    const hadUnresolvedUnknownOutcomeAtStart = operationalState.pendingUnknownOutcomes.length > 0;
    let blockedRepeatedFailureRetry = false;

    const recordRuntimeEvent = <T>(type: AgentRuntimeEventType, payload: T): void => {
      const event = createRuntimeEvent({
        taskId: runtimeTaskId,
        attemptId: runtimeAttemptId,
        type,
        payload,
        sequencer: runtimeSequencer,
      });
      runtimeEventStore.append(event);
      operationalState = reduceOperationalState(operationalState, event);
    };
    const resolveActionTarget = (toolName: string, args: Record<string, unknown>): string => {
      const candidate = args.path ?? args.functionId ?? args.name ?? args.filePath;
      return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : 'default';
    };
    recordRuntimeEvent('TaskCreated', { mode: config.mode, executionProfile });

    // V5 P02 — TaskContract/Evidence/Hypothesis side-channel. Additive, same non-fatal-persistence
    // guarantee as P01's event/state channel. (p-98 — ClaimStore/required-claims finalization
    // removed: confirmed pure telemetry, fed only unread result fields. `taskContract` itself
    // stays — `defaultOperationalPolicyEngine.select()`'s per-iteration recommendation genuinely
    // needs it, and that recommendation's events (RecoveryStrategySelected/ProgressRecorded) are
    // real, asserted behavior, not dead code.)
    const taskContract = config.taskContract ?? resolveTaskContract({
      taskId: runtimeTaskId,
      rawUserRequest: originalUserIntent || (messages[messages.length - 1]?.content ?? ''),
      mode: config.mode,
    });
    recordRuntimeEvent('TaskContractResolved', { taskContractId: taskContract.taskContractId, taskClass: taskContract.taskClass });
    const requestedGovernanceDepth: GovernanceDepth = config.governanceDepth ?? 'AUTO';
    const evidenceStore = new EvidenceStore();
    const hypothesisLedger = new HypothesisLedger(runtimeTaskId);

    // p-98 — the compaction-invariant capture/validation machinery (captureCompactionInvariants/
    // validateCompaction) was removed: its own doc comment admitted it "should always report
    // ok:true today," and nothing ever consumed a validation failure. The ContextCompactionStarted
    // event itself is real, useful observability (prune actually happened) and stays.
    const recordCompactionIfPruned = (prunedCount: number) => {
      if (prunedCount <= 0) return;
      recordRuntimeEvent('ContextCompactionStarted', { prunedCount });
    };

    // V5 P01 § V5-2b — real ModelRouter integration point: summarization is a low-stakes
    // (fast-tier) purpose distinct from the main chat loop, and already had its own model
    // selection before this phase. `resolveModelIdForTier('fast')` now owns that selection
    // (same resolveFastClassifierModelId heuristic, no behavior change) so future tier policy
    // changes have one place to live instead of being duplicated per call site.
    // #31 decision 27 — the summarizer's own model decides masking: a cloud "fast" model gets the
    // working messages masked even when this run's model is local.
    const resolveSummaryTarget = (): { provider: IAiProvider; local: boolean } => {
      const runTarget = { provider: this.deps.provider, local: this.runModelLocal };
      try {
        const settings = aiManager.getSettings();
        if (!settings?.enabled) return runTarget;
        const fastModelId = resolveModelIdForTier('fast');
        return { provider: aiManager.resolveModel(fastModelId).provider, local: isLocalAiModelId(settings, fastModelId) };
      } catch {
        return runTarget;
      }
    };

    if (harness.isActive()) {
      clearAgentDrafts();
      clearAgentTodos();
    }

    emit({
      type: 'turn_profile',
      profile: executionProfile,
      label: formatTurnProfileLabel(executionProfile, displayLocale),
    });

    // p-61 Phase B — no pre-flight decomposition LLM call. Planning belongs to the model
    // inside the loop (update_todo_list tool); a caller-provided config.taskDecomposition is
    // still honored in the system prompt for backward compatibility.
    emit({ type: 'thinking', status: formatAgentPlanningStatus(displayLocale) });

    const inspectState = resolveExistingServerFunctionInspectState(
      config.pageContext,
      originalUserIntent,
    );
    const inspectTurnReminder = buildExistingServerFunctionInspectReminder(
      config.pageContext,
      originalUserIntent,
    );
    if (inspectTurnReminder) {
      workingMessages.push({ role: 'user', content: wrapSystemReminder(inspectTurnReminder) });
    }

    const inspectRetrieveAllowedBeforeLoad = new Set([
      'get_server_function',
      'list_server_functions',
      ASK_CLARIFYING_QUESTION_TOOL_NAME,
      UPDATE_TODO_LIST_TOOL_NAME,
    ]);

    if (inspectState.active && inspectState.functionId && !serverFunctionLoaded) {
      const prefetchId = `inspect-prefetch-${inspectState.functionId}`;
      const prefetchArgs = { functionId: inspectState.functionId };
      emit({
        type: 'tool_start',
        toolCallId: prefetchId,
        name: 'get_server_function',
        args: prefetchArgs,
        activityTitle: formatAgentActivityLabel('get_server_function', prefetchArgs, displayLocale).title,
        reasonCode: 'AUTO_ALLOWED',
      });
      const prefetchResult = await this.deps.toolRegistry.execute('get_server_function', prefetchArgs, {
        pageContext: config.pageContext,
        contextEntity: config.contextEntity,
        contextMemory: contextMemory.asHandle(),
        docAccessPrincipal: config.docAccessPrincipal,
        modelId: this.activeModelId,
        emit,
        actorUserId: config.actorUserId,
      });
      if (prefetchResult.ok) {
        serverFunctionLoaded = true;
        harness.recordToolResult('get_server_function', prefetchResult, prefetchArgs);
      }
      emit({ type: 'tool_result', toolCallId: prefetchId, result: prefetchResult });
      const compactObservation = compactToolObservation(
        'get_server_function',
        this.toolResultGuard('get_server_function', prefetchArgs, prefetchResult),
        observationStore,
        prefetchId,
      );
      workingMessages.push({
        role: 'tool',
        content: serializeCompactToolObservation(compactObservation),
        toolCallId: prefetchId,
        name: 'get_server_function',
      });
      workingMessages.push({
        role: 'user',
        content: wrapSystemReminder([
          `Loaded ${inspectState.functionId} via get_server_function.`,
          'Explain briefly, then call test_server_function with empty inputs if there are none.',
        ].join(' ')),
      });
    }

    // #31 A5 — the model profile caps the tool list (always-needed tools stay).
    const tools: ToolDefinition[] = capToolsForModel(filterToolsForExecutionProfile(
      this.deps.toolRegistry.listDefinitions({
        ...(config.enabledCapabilityPackIds?.length ? { activePackIds: config.enabledCapabilityPackIds } : {}),
        principal: config.docAccessPrincipal ?? null,
      }),
      executionProfile,
    ), config.maxToolsPerTurn);
    // The first one answers; a model that failed is dropped for the rest of the run.
    const runModels = [{ modelId: this.deps.modelId, provider: this.deps.provider }, ...(this.deps.fallbackModels ?? [])];
    // True token streaming: deltas reach the client as the model generates. Narration on
    // tool-call iterations streams too (VS Code-style live commentary); the `done` event's
    // text stays authoritative for the final message, so end state is unchanged.
    const onLlmTextDelta = (delta: string): void => {
      if (!delta) return;
      lastIterationStreamedText += delta;
      emit({ type: 'text_delta', text: delta });
    };

    const prepareIteration = async (): Promise<PreparedStep | IterationOutcome> => {
      // #31 — a stopped run makes no further model or tool calls.
      throwIfRunAborted();
      iteration += 1;

      // p-61 Phase C — one context assembly per iteration on the normal path (was 3–5).
      // Order: consume any ready background summary → prune stale tool observations →
      // assemble once → schedule background compaction under pressure → the rare
      // over-budget path condenses and reassembles.
      if (pendingHistorySummary?.done) {
        const readySummary = pendingHistorySummary.text;
        pendingHistorySummary = null;
        if (readySummary && readySummary !== contextHistorySummary?.trim()) {
          contextHistorySummary = readySummary;
        }
      }

      const maxObservationTurns = config.agentSettings.contextToolObservationMaxTurns ?? 12;
      // Token pressure is judged from the previous iteration's estimate — good enough to
      // decide whether to prune harder before this iteration's single assembly.
      const priorPressureRatio = maxTokensPerRun > 0 ? tokensUsed / maxTokensPerRun : 0;
      const pruneTurns = priorPressureRatio >= CONTEXT_TOKEN_PRESSURE_RATIO
        ? Math.max(1, maxObservationTurns - 1)
        : maxObservationTurns;
      const pruneResult = contextMemory.autoPruneToolObservations(pruneTurns);
      if ((pruneResult.prunedCount ?? 0) > 0) {
        const compressionLabel = formatContextCompressionActivity(pruneResult.prunedCount ?? 0, displayLocale);
        emit({
          type: 'activity_note',
          noteKind: 'context_compression',
          title: compressionLabel.title,
          detail: priorPressureRatio >= CONTEXT_TOKEN_PRESSURE_RATIO
            ? formatTokenPressureCompressionDetail(
              compressionLabel.intention,
              Math.round(priorPressureRatio * 100),
              displayLocale,
            )
            : compressionLabel.intention,
        });
        recordCompactionIfPruned(pruneResult.prunedCount ?? 0);
      }

      if (harness.shouldEmitPlan()) {
        const plan = buildVibePlan(messages, runConfig);
        vibePlan = plan;
        harness.markPlanEmitted();
        emit({ type: 'change_plan', plan });
      }

      let assembled = assembleAgentContext(workingMessages, runConfig, contextHistorySummary);
      let llmMessages = repairToolMessageSequence(assembled.workingMessages);
      tokensUsed = estimateMessagesTokens(llmMessages, assembled.systemPrompt, this.activeModelId);

      // Background history summarization (vscode-copilot-chat pattern): the summary LLM
      // round-trip runs concurrently with the main model call instead of blocking every
      // iteration once token pressure is reached. A ready summary is consumed at the next
      // iteration boundary; the hard-budget path below can still await an in-flight one.
      if (!pendingHistorySummary && shouldBuildSegmentHistorySummary(workingMessages, runConfig, {
        tokensEstimate: tokensUsed,
        tokensBudget: maxTokensPerRun,
      })) {
        const holder: PendingHistorySummary = { done: false, text: undefined, promise: Promise.resolve(undefined) };
        const snapshot = [...workingMessages];
        const summaryTarget = resolveSummaryTarget();
        const maskSource = createCloudTextMask(summaryTarget.local, listEdgeModels);
        holder.promise = resolveSegmentHistorySummary(snapshot, runConfig, {
          provider: summaryTarget.provider,
          force: true,
          ...(maskSource ? { maskSource } : {}),
        })
          .then((builtSummary) => {
            holder.text = builtSummary?.trim() || undefined;
            holder.done = true;
            return holder.text;
          })
          .catch(() => {
            holder.done = true;
            return undefined;
          });
        pendingHistorySummary = holder;
      }

      if (tokensUsed > maxTokensPerRun) {
        if (pendingHistorySummary) {
          // Hard budget breach with a summary in flight — blocking here is justified; prefer
          // the quality LLM summary over the char-sliced emergency fallback below.
          const awaitedSummary = await pendingHistorySummary.promise;
          pendingHistorySummary = null;
          if (awaitedSummary && awaitedSummary !== contextHistorySummary?.trim()) {
            contextHistorySummary = awaitedSummary;
          }
        }

        // p-63 A4 — condense once (aggressive prune + history summarization) and keep working;
        // a mid-task stop was the old behavior and it killed runs instead of shrinking context.
        const emergencyPrune = contextMemory.autoPruneToolObservations(2);
        const emergencySummary = contextMemory.summarizeHistory();
        const emergencyPrunedCount = (emergencyPrune.prunedCount ?? 0) + (emergencySummary.prunedCount ?? 0);
        if (emergencyPrunedCount > 0) {
          const compressionLabel = formatContextCompressionActivity(emergencyPrunedCount, displayLocale);
          emit({
            type: 'activity_note',
            noteKind: 'context_compression',
            title: compressionLabel.title,
            detail: formatEmergencyCondenseDetail(compressionLabel.intention, displayLocale),
          });
          recordCompactionIfPruned(emergencyPrunedCount);
        }

        assembled = assembleAgentContext(workingMessages, runConfig, contextHistorySummary);
        llmMessages = repairToolMessageSequence(assembled.workingMessages);
        tokensUsed = estimateMessagesTokens(llmMessages, assembled.systemPrompt, this.activeModelId);

        if (tokensUsed > maxTokensPerRun) {
          if (tokenBudgetHardStop) {
            traces.push({
              iteration,
              modelId: this.activeModelId,
              policyAction: 'stop',
              tokensEstimate: tokensUsed,
              summary: 'token_budget_hard_stop',
            });
            return {
              kind: 'stop',
              text: `Token budget reached (${tokensUsed.toLocaleString()} / ${maxTokensPerRun.toLocaleString()} estimated tokens). Stopping to avoid context overflow.`,
            };
          }

          logger.warn('AgentOrchestrator', 'Soft token budget exceeded', {
            tokensUsed,
            maxTokensPerRun,
            iteration,
          });
        }
      }

      emit({ type: 'thinking', status: formatAgentPlanningStatus(displayLocale) });
      recordRuntimeEvent('ModelInvocationStarted', { iteration, providerCount: runModels.length });
      return { kind: 'ready', systemContext: assembled.systemPrompt, messages: llmMessages };
    };

    // The assistant message of the latest tool turn; the provider's record of it arrives after.
    let lastAssistantToolMessage: AgentMessage | undefined;

    const toolContext = () => ({
      pageContext: config.pageContext,
      contextEntity: config.contextEntity,
      contextMemory: contextMemory.asHandle(),
      docAccessPrincipal: config.docAccessPrincipal,
      modelId: this.activeModelId,
      emit,
      actorUserId: config.actorUserId,
    });

    /** The tool message content of a result: compact, and marked when its output is untrusted. */
    const toolMessageContent = (call: ToolCall, result: Awaited<ReturnType<ToolRegistry['execute']>>): string => {
      // #31 decisions 17 and 27 — the model's copy: personal values masked for a cloud model, and
      // only that copy is kept in the observation store. `uiAttachment` never reaches the model.
      const forModel = this.toolResultGuard(call.name, stripToolCallMetaArgs(call.args ?? {}), result);
      const compactObservation = compactToolObservation(call.name, forModel, observationStore, call.id);
      // #31 (decision 21) — untrusted output carries the notice first, so the model reads it as data.
      return forModel.untrusted
        ? JSON.stringify({ untrusted: UNTRUSTED_OUTPUT_NOTICE, ...compactObservation })
        : serializeCompactToolObservation(compactObservation);
    };

    // #31 — what each tool call must ask the user, decided once per call before it runs. Without
    // a signed-in user nobody can approve: such calls run and their gate refuses them.
    const approvalAsks = new Map<string, Promise<EndoApprovalAsk | null>>();
    const approvalAskFor = (call: ToolCall): Promise<EndoApprovalAsk | null> => {
      let ask = approvalAsks.get(call.id);
      if (!ask) {
        ask = typeof config.actorUserId === 'number'
          ? this.deps.toolRegistry.approvalFor(call.name, stripToolCallMetaArgs(call.args ?? {}), toolContext())
          : Promise.resolve(null);
        approvalAsks.set(call.id, ask);
      }
      return ask;
    };
    // The calls of the latest turn that wait for approval.
    let pausedCalls: ToolCall[] = [];

    /** A result for a call of the paused turn goes right after that turn's other tool results. */
    const insertToolResult = (message: AgentMessage) => {
      let turnIndex = workingMessages.length - 1;
      while (turnIndex >= 0 && !(workingMessages[turnIndex]!.role === 'assistant'
        && workingMessages[turnIndex]!.toolCalls?.some((call) => call.id === message.toolCallId))) turnIndex -= 1;
      let index = turnIndex < 0 ? workingMessages.length : turnIndex + 1;
      while (index < workingMessages.length && workingMessages[index]!.role === 'tool') index += 1;
      workingMessages.splice(index, 0, message);
    };

    // #31 — a resumed run: denied calls get their refusal now; approved calls run as the first
    // thing of the loop, after the AI SDK checked their signatures (`runApprovedCall`).
    let pendingApprovedCalls: ToolLoopApprovalResponse[] = [];
    for (const approval of config.resume?.approvals ?? []) {
      if (config.resume?.decisions[approval.approvalId] === 'approved') {
        pendingApprovedCalls.push({ approvalId: approval.approvalId, call: approval.call });
        continue;
      }
      emit({ type: 'tool_result', toolCallId: approval.call.id, result: DENIED_RESULT });
      insertToolResult({ role: 'tool', content: JSON.stringify(DENIED_RESULT), toolCallId: approval.call.id, name: approval.call.name });
    }

    // #31 (decision 18) — arguments the user edited on an approval form, by tool call id.
    const approvedArgumentsByCall = new Map<string, ApprovedToolArguments>();
    for (const approval of config.resume?.approvals ?? []) {
      const edited = config.resume?.approvedArguments?.[approval.approvalId];
      if (edited && config.resume?.decisions[approval.approvalId] === 'approved') approvedArgumentsByCall.set(approval.call.id, edited);
    }

    const runApprovedCall = async (call: ToolCall): Promise<string> => {
      pendingApprovedCalls = pendingApprovedCalls.filter((response) => response.call.id !== call.id);
      throwIfRunAborted();
      const rawArgs = call.args ?? {};
      const edited = approvedArgumentsByCall.get(call.id);
      const execArgs = edited
        ? this.deps.toolRegistry.withApprovedArguments(call.name, stripToolCallMetaArgs(rawArgs), edited.arguments)
        : stripToolCallMetaArgs(rawArgs);
      const activity = formatAgentActivityLabel(call.name, execArgs, displayLocale, extractToolCallIntention(rawArgs));
      emit({ type: 'thinking', status: activity.title });
      emit({
        type: 'tool_start',
        toolCallId: call.id,
        name: call.name,
        args: call.name === HTTP_REQUEST_TOOL_NAME ? redactHttpRequestArgsForTrace(execArgs) : execArgs,
        activityTitle: activity.title,
        intention: activity.intention,
        reasonCode: 'AUTO_ALLOWED',
      });
      const startedAt = Date.now();
      const result = await runApprovedToolCall(call.id, () => this.deps.toolRegistry.execute(call.name, execArgs, toolContext()));
      harness.recordToolResult(call.name, result, execArgs);
      emit({ type: 'tool_result', toolCallId: call.id, result });
      traces.push({
        iteration,
        modelId: this.activeModelId,
        policyAction: 'tool_call',
        toolName: call.name,
        argsHash: hashToolArgs(execArgs),
        durationMs: Date.now() - startedAt,
        tokensEstimate: tokensUsed,
        ok: result.ok,
        error: result.error,
        summary: result.summary,
      });
      // The model sees that the user changed its arguments, and the ones used (secrets redacted).
      const content = edited
        ? JSON.stringify({ argumentsEditedByUser: true, argumentsUsed: edited.redacted, result: JSON.parse(toolMessageContent(call, result)) as unknown })
        : toolMessageContent(call, result);
      insertToolResult({ role: 'tool', content, toolCallId: call.id, name: call.name });
      return content;
    };

    /** The loop stopped for approval: save what the run needs to go on, and leave the loop. */
    const pauseFor = async (requests: ToolLoopApprovalRequest[]): Promise<void> => {
      const approvals: AgentPendingApproval[] = [];
      for (const request of requests) {
        const call = pausedCalls.find((candidate) => candidate.id === request.toolCallId);
        // eslint-disable-next-line no-await-in-loop
        const ask = call ? await approvalAskFor(call) : null;
        if (call && ask) approvals.push({ approvalId: request.approvalId, call, ask });
      }
      if (approvals.length === 0) return;
      throw new AgentRunPausedSignal({
        messages: workingMessages.map(({ media: _media, ...message }) => message),
        approvals,
        drafts: snapshotAgentDrafts(),
        untrustedSources: [...untrustedContentSources()],
        iteration,
        ...(contextHistorySummary ? { contextHistorySummary } : {}),
      }, this.activeModelId);
    };

    /** #31 — one model turn, after the model call ended: decide, then run its tool calls. */
    const handleModelTurn = async (llmResult: ToolLoopTurn): Promise<IterationOutcome & { toolResults?: Map<string, string> }> => {
      throwIfRunAborted();
      pausedCalls = [];
      const toolCalls = llmResult.toolCalls;
      recordRuntimeEvent('ModelInvocationCompleted', { iteration, toolCallCount: toolCalls.length });
      const decision = this.policy.decide({
        iteration,
        maxIterations,
        hasToolCalls: toolCalls.length > 0,
        recentInvocations,
      });

      if (decision.action === 'stop') {
        traces.push({
          iteration,
          modelId: this.activeModelId,
          policyAction: 'stop',
          tokensEstimate: tokensUsed,
          summary: decision.reason,
        });
        return {
          kind: 'stop',
          text: llmResult.text?.trim() || `Stopped: ${decision.reason ?? 'orchestration policy limit reached.'}`,
          reason: decision.reason,
        };
      }

      if (toolCalls.length === 0) {
        traces.push({
          iteration,
          modelId: this.activeModelId,
          policyAction: 'respond',
          tokensEstimate: tokensUsed,
          ok: true,
        });
        recordRuntimeEvent('ProgressRecorded', { iteration, tokensEstimate: tokensUsed });
        return { kind: 'respond', text: llmResult.text?.trim() || '' };
      }

      // p-61 Phase B — every model-issued call id gets a result. Calls over the per-turn cap
      // are not silently dropped (the model would assume they ran); they get an explicit
      // "not executed" tool result so it can re-issue them next iteration.
      const limitedCalls = toolCalls.slice(0, config.agentSettings.maxToolCallsPerTurn);
      const overflowCalls = toolCalls.slice(config.agentSettings.maxToolCallsPerTurn);
      const assistantToolMessage: AgentMessage = {
        role: 'assistant',
        content: llmResult.text?.trim() || '',
        toolCalls: toolCalls,
        ...(llmResult.awaitingApproval.size > 0 ? { approvalCallIds: [...llmResult.awaitingApproval] } : {}),
      };
      workingMessages.push(assistantToolMessage);
      lastAssistantToolMessage = assistantToolMessage;
      const toolBatchStart = workingMessages.length;

      // Speed: retrieve-class tools are read-only, independent of each other, and never
      // blocked by the implement gate (it only gates draft_*) nor narrowed by the policy
      // engine (EDIT-only). When the model batches several of them, start their I/O
      // concurrently here; the sequential loop below consumes the settled results in the
      // original call order, so every trace/event/message ordering stays byte-identical.
      const prefetchedRetrieves = new Map<number, { startedAt: number; promise: ReturnType<ToolRegistry['execute']> }>();
      const prefetchable = (candidate: ToolCall) => isRetrieveToolName(candidate.name) && !llmResult.awaitingApproval.has(candidate.id);
      if (limitedCalls.filter(prefetchable).length > 1) {
        limitedCalls.forEach((prefetchCall, prefetchIndex) => {
          if (!prefetchable(prefetchCall)) return;
          prefetchedRetrieves.set(prefetchIndex, {
            startedAt: Date.now(),
            promise: this.deps.toolRegistry.execute(prefetchCall.name, stripToolCallMetaArgs(prefetchCall.args ?? {}), {
              pageContext: config.pageContext,
              contextEntity: config.contextEntity,
              contextMemory: contextMemory.asHandle(),
              docAccessPrincipal: config.docAccessPrincipal,
              modelId: this.activeModelId,
            }),
          });
        });
      }

      for (const [callIndex, call] of limitedCalls.entries()) {
        // #31 — a call waiting for the user's approval does not run now; the run stops after this turn.
        if (llmResult.awaitingApproval.has(call.id)) {
          pausedCalls.push(call);
          continue;
        }
        const rawArgs = call.args ?? {};
        const modelIntention = extractToolCallIntention(rawArgs);
        const execArgs = stripToolCallMetaArgs(rawArgs);
        const gate = harness.checkPreToolUse(call.name);
        const argsHash = hashToolArgs(execArgs);
        recentInvocations.push({ tool: call.name, argsHash, iteration });

        // V5 P01 § 3.3 — OperationalPolicyEngine second gate. Only consulted when the harness
        // retrieve gate already allows the call — it never widens what the harness permits, only
        // narrows it further for EDIT-class actions with an unrecovered failure signature.
        const actionClass = classifyToolCallActionClass(call.name);
        const actionTarget = resolveActionTarget(call.name, execArgs);
        // V5 P03 § T7 — governance depth dial: LEAN auto-escalates to THOROUGH on a high-risk
        // target (schema/migration/auth/etc.); THOROUGH/AUTO are never loosened by this call.
        const effectiveGovernanceDepth: GovernanceDepth = actionClass === 'EDIT'
          ? resolveGovernanceDepth(requestedGovernanceDepth, classifyMutationRisk(actionTarget))
          : requestedGovernanceDepth;
        // V5 P09 § V5-14 — real operational-metadata signal attached to the durable trajectory
        // record for every proposed action (additive/observational only — does not participate
        // in the allow/deny decision, so this cannot introduce a new control-flow risk).
        // p-98 — mutation/riskClass/trustBoundary fields (toolOperationalMetadata.ts) removed:
        // confirmed write-only, no consumer ever read them back off the event.
        recordRuntimeEvent('ActionProposed', {
          toolName: call.name,
          actionClass,
          target: actionTarget,
          governanceDepth: effectiveGovernanceDepth,
        });
        // p-61 Phase B (B5) — the OperationalPolicyEngine no longer steers normal work: the
        // repeated-failure "stall" heuristic is telemetry only (blocking the model's own retry
        // taught it to abandon tasks — recovery is the model's job, the iteration budget is
        // the bound). The one deny kept is `unresolved_unknown_outcome`: a mutation whose
        // previous attempt crashed mid-flight must not be blindly re-applied (V5 P09
        // crash-resume safety) until the model verifies current state.
        const policyValidation: ActionValidation = gate.allowed
          ? defaultOperationalPolicyEngine.validateProposal({
            proposedAction: { toolName: call.name, actionClass, target: actionTarget },
            state: operationalState,
            governanceDepth: effectiveGovernanceDepth,
          })
          : { allowed: true };
        const policyDenied = !policyValidation.allowed
          && policyValidation.reasonCode === 'unresolved_unknown_outcome';
        let effectiveAllowed = gate.allowed && !policyDenied;

        const inspectToolBlocked = inspectState.active
          && !serverFunctionLoaded
          && !inspectRetrieveAllowedBeforeLoad.has(call.name)
          && call.name !== 'test_server_function';

        if (inspectToolBlocked) {
          effectiveAllowed = false;
        }

        if (effectiveAllowed) {
          recordRuntimeEvent('ActionAllowed', { toolName: call.name, actionClass });
          if (!policyValidation.allowed) {
            recordRuntimeEvent('StallDetected', { toolName: call.name, target: actionTarget, reasonCode: policyValidation.reasonCode });
            if (policyValidation.reasonCode === 'repeated_failure_without_recovery') {
              blockedRepeatedFailureRetry = true;
            }
          }
        } else if (inspectToolBlocked) {
          recordRuntimeEvent('ActionRejected', {
            toolName: call.name,
            reasonCode: 'named_function_inspect_first',
            reason: 'Tool blocked until get_server_function loads the named function.',
          });
        } else if (!gate.allowed) {
          recordRuntimeEvent('ActionRejected', { toolName: call.name, reasonCode: 'harness_gate_blocked', reason: gate.reason });
        } else {
          recordRuntimeEvent('ActionRejected', { toolName: call.name, reasonCode: 'unresolved_unknown_outcome', reason: (policyValidation as { reason: string }).reason });
          recordRuntimeEvent('StallDetected', { toolName: call.name, target: actionTarget, reasonCode: 'unresolved_unknown_outcome' });
          blockedRepeatedFailureRetry = true;
        }

        const activity = formatAgentActivityLabel(call.name, execArgs, displayLocale, modelIntention);
        emit({ type: 'thinking', status: activity.title });

        emit({
          type: 'tool_start',
          toolCallId: call.id,
          name: call.name,
          args: call.name === HTTP_REQUEST_TOOL_NAME
            ? redactHttpRequestArgsForTrace(execArgs)
            : execArgs,
          activityTitle: activity.title,
          intention: activity.intention,
          reasonCode: effectiveAllowed ? 'AUTO_ALLOWED' : 'HARNESS_BLOCKED',
        });

        throwIfRunAborted();
        const prefetched = prefetchedRetrieves.get(callIndex);
        const startedAt = prefetched?.startedAt ?? Date.now();
        if (effectiveAllowed) {
          recordRuntimeEvent('ToolExecutionStarted', { toolName: call.name, target: actionTarget });
        }
        const result = effectiveAllowed
          ? await (prefetched?.promise ?? this.deps.toolRegistry.execute(call.name, execArgs, toolContext()))
          : inspectToolBlocked
            ? {
              ok: false as const,
              error: 'named_function_inspect_first',
              summary: [
                `Call get_server_function({ functionId: "${inspectState.functionId}" }) first.`,
                'This turn is explain/test only — other tools are blocked until that function is loaded.',
              ].join(' '),
            }
            : {
              ok: false as const,
              error: !gate.allowed ? 'harness_gate_blocked' : 'unresolved_unknown_outcome',
              summary: !gate.allowed
                ? (gate.reason ?? 'Tool blocked by agent implement gate.')
                : (policyValidation as { reason: string }).reason,
            };
        const durationMs = Date.now() - startedAt;

        if (effectiveAllowed) {
          if (result.ok) {
            recordRuntimeEvent('ToolExecutionCompleted', {
              toolName: call.name,
              target: actionTarget,
              isRetrieve: isRetrieveToolName(call.name),
              isDraft: call.name.startsWith('draft_'),
            });
          } else {
            recordRuntimeEvent('ToolExecutionFailed', { toolName: call.name, target: actionTarget, error: result.error });
          }

          // V5 P02 — tool-result → Evidence adapters (doc § V5-4 "Tool adapters").
          const derivedEvidence = deriveEvidenceFromToolResult({
            taskId: runtimeTaskId,
            toolName: call.name,
            target: actionTarget,
            ok: result.ok,
            providerMode: 'mock', // EV-3 — no live model in this environment; see D-007.
          });
          if (derivedEvidence) {
            const evidence = evidenceStore.record({ taskId: runtimeTaskId, ...derivedEvidence });
            recordRuntimeEvent('EvidenceProduced', { evidenceId: evidence.evidenceId, type: evidence.type, result: evidence.result });

            // V5 P04 § 6.3 — ContextItem lifecycle. Only DISCOVERED/PRESENTED are wired: both are
            // mechanically true at this point (the tool ran and its result is about to be pushed
            // into `workingMessages` unconditionally below). SELECTED (a ranking decision) belongs
            // to Phase 05's real retrieval; UTILIZED (did the model's next response actually use
            // it) needs live-model judgment this environment cannot produce (EV-3) — both left
            // unimplemented rather than faked.
            if (derivedEvidence.type === 'SOURCE') {
              const contextItemId = hashToolArgs({ tool: call.name, target: actionTarget });
              recordRuntimeEvent('ContextItemDiscovered', { contextItemId, target: actionTarget });
              recordRuntimeEvent('ContextItemPresented', { contextItemId, iteration });
            }

            // A VERIFY-class outcome resolves the most recently active hypothesis, if any.
            if (VERIFY_TOOL_NAMES.has(call.name)) {
              const active = hypothesisLedger.mostRecentActive();
              if (active) {
                if (result.ok) {
                  hypothesisLedger.confirm(active.hypothesisId, evidence.evidenceId);
                  recordRuntimeEvent('HypothesisConfirmed', { hypothesisId: active.hypothesisId });
                } else {
                  hypothesisLedger.contradict(active.hypothesisId, evidence.evidenceId, evidenceStore.list().length);
                  recordRuntimeEvent('HypothesisContradicted', { hypothesisId: active.hypothesisId });
                  // Two contradictions with no confirmation in between → REJECTED (terminal).
                  // This is what makes the ledger's "cannot silently retry a REJECTED hypothesis
                  // without new evidence" rule reachable in a real run, not just unit-testable.
                  const afterContradict = hypothesisLedger.list().find((h) => h.hypothesisId === active.hypothesisId);
                  if ((afterContradict?.contradictingEvidenceIds.length ?? 0) >= 2) {
                    hypothesisLedger.reject(active.hypothesisId, evidenceStore.list().length);
                    recordRuntimeEvent('HypothesisRejected', { hypothesisId: active.hypothesisId });
                  }
                }
              }
            }
          }

          // V5 P02 — propose_hypothesis tool adapter. The ledger's reject-without-new-evidence
          // rule can veto an otherwise syntactically-valid call, mirroring the P01 policy-gate
          // override pattern (harness_gate_blocked / repeated_failure_without_recovery).
          if (call.name === PROPOSE_HYPOTHESIS_TOOL_NAME && result.ok) {
            const data = result.data as { claim?: string; type?: string } | undefined;
            if (data?.claim && data.type) {
              const proposal = hypothesisLedger.propose({
                claim: data.claim,
                type: data.type as Hypothesis['type'],
                currentEvidenceCount: evidenceStore.list().length,
              });
              recordRuntimeEvent('HypothesisProposed', {
                hypothesisId: proposal.hypothesis.hypothesisId,
                accepted: proposal.ok,
              });
              if (!proposal.ok) {
                (result as { ok: boolean; error?: string; summary?: string }).ok = false;
                (result as { ok: boolean; error?: string; summary?: string }).error = proposal.reason;
                (result as { ok: boolean; error?: string; summary?: string }).summary = `Hypothesis rejected earlier without new evidence since — cannot re-propose "${data.claim}" until new evidence exists.`;
              }
            }
          }
        }

        harness.recordToolResult(call.name, result, execArgs);

        if (gate.allowed && result.ok) {
          if (isRetrieveToolName(call.name)) {
            retrievalOperationCount += 1;
            if (
              runConfig.pageContextPreload?.trim()
              && !directRetrieveNoteEmitted
            ) {
              directRetrieveNoteEmitted = true;
              const directRetrieveNote = formatDirectRetrieveNote(displayLocale);
              emit({
                type: 'activity_note',
                noteKind: 'scaffold_seed',
                title: directRetrieveNote.title,
                detail: directRetrieveNote.detail,
              });
            }
          }
          if (call.name.startsWith('draft_')) {
            draftToolCount += 1;
          }
        }

        if (call.name === ASK_CLARIFYING_QUESTION_TOOL_NAME && result.ok) {
          const data = result.data as { question?: string; options?: string[]; reason?: string } | undefined;
          if (data?.question?.trim()) {
            emit({
              type: 'clarifying_question',
              question: data.question.trim(),
              options: data.options,
              reason: data.reason,
            });
            recordRuntimeEvent('ClarificationRequested', { question: data.question.trim() });
          }
        }

        if (call.name === UPDATE_TODO_LIST_TOOL_NAME && result.ok) {
          const data = result.data as { todos?: Array<{ id: string; title: string; status: string }> } | undefined;
          if (data?.todos?.length) {
            emit({
              type: 'todo_update',
              todos: data.todos.map((todo) => ({
                id: todo.id,
                title: todo.title,
                status: todo.status as 'pending' | 'in_progress' | 'completed' | 'cancelled',
              })),
            });
          }
        }

        if (call.name === 'get_server_function' && result.ok) {
          serverFunctionLoaded = true;
        }

        if (call.name === 'get_project_standards' && result.ok) {
          projectStandardsRetrieveCount += 1;
        }

        if (call.name === 'test_server_function' && result.ok) {
          serverFunctionTested = true;
        }

        emit({
          type: 'tool_result',
          toolCallId: call.id,
          result,
        });

        traces.push({
          iteration,
          modelId: this.activeModelId,
          policyAction: 'tool_call',
          toolName: call.name,
          argsHash,
          durationMs,
          tokensEstimate: tokensUsed,
          ok: result.ok,
          error: result.error,
          summary: result.summary,
        });
        recordRuntimeEvent('ProgressRecorded', { iteration, tokensEstimate: tokensUsed });

        workingMessages.push({
          role: 'tool',
          content: toolMessageContent(call, result),
          toolCallId: call.id,
          name: call.name,
        });
      }

      for (const overflowCall of overflowCalls) {
        workingMessages.push({
          role: 'tool',
          content: JSON.stringify({
            ok: false,
            error: 'per_turn_tool_budget_reached',
            summary: `Not executed — per-turn tool-call limit (${config.agentSettings.maxToolCallsPerTurn}) reached. Re-issue this call in your next step if still needed.`,
          }),
          toolCallId: overflowCall.id,
          name: overflowCall.name,
        });
      }

      if (
        !inspectStandardsLoopNudgeSent
        && projectStandardsRetrieveCount >= 3
        && !serverFunctionLoaded
      ) {
        const loopNudge = buildExistingServerFunctionInspectReminder(
          config.pageContext,
          originalUserIntent,
        );
        if (loopNudge) {
          inspectStandardsLoopNudgeSent = true;
          workingMessages.push({ role: 'user', content: wrapSystemReminder(loopNudge) });
        }
      }

      const toolResults = new Map<string, string>();
      for (const message of workingMessages.slice(toolBatchStart)) {
        if (message.role === 'tool' && message.toolCallId) toolResults.set(message.toolCallId, message.content);
      }
      return { kind: 'tool_calls', toolResults };
    };

    const recordPolicyRecommendation = () => {
      // p-61 Phase B (B3/B5) — the policy engine's per-iteration recommendation is telemetry,
      // never steering: no nudges, no forced continuation.
      const recommendation = defaultOperationalPolicyEngine.select({
        taskContract,
        state: operationalState,
        hasSourceEvidence: evidenceStore.byType('SOURCE').length > 0,
        workflowNudgeCount,
        governanceDepth: requestedGovernanceDepth,
      });
      if (recommendation === 'RECOVER') {
        recordRuntimeEvent('RecoveryStrategySelected', { iteration, reason: 'unrecovered_repeated_failure' });
      }
      return recommendation;
    };

    /**
     * #31 — up to `maxSteps` model steps on the provider's tool loop (the AI SDK runs the steps).
     * Each step is prepared here (compaction, budget), and each model turn is decided and its tool
     * calls run here before any result reaches the model. If a model call fails, the same step is
     * tried on the next fallback model, which then runs the rest of the run.
     */
    const runSteps = async (maxSteps: number, options: { recordPolicy?: boolean } = {}): Promise<IterationOutcome> => {
      let outcome: IterationOutcome = { kind: 'tool_calls' };
      let steps = 0;
      let prepared: PreparedStep | undefined;
      let ownError: unknown;
      const request: ToolLoopRequest = {
        tools,
        prepareStep: async () => {
          if (!prepared) {
            let next: PreparedStep | IterationOutcome;
            try {
              next = await prepareIteration();
            } catch (error) {
              ownError = error;
              throw error;
            }
            if (next.kind !== 'ready') {
              outcome = next;
              ownError = LOOP_ENDED;
              throw LOOP_ENDED;
            }
            prepared = next;
          }
          if (lastIterationStreamedText.trim()) earlierStreamedText = lastIterationStreamedText;
          // Reset per attempt so a fallback provider's re-generation starts a clean slate.
          lastIterationStreamedText = '';
          return {
            systemContext: prepared.systemContext,
            messages: prepared.messages as ChatWithToolsMessage[],
            ...(pendingApprovedCalls.length > 0 ? { approvalResponses: pendingApprovedCalls } : {}),
          };
        },
        needsApproval: async (call) => (await approvalAskFor(call)) !== null,
        runApprovedCall,
        handleTurn: async (turn) => {
          prepared = undefined;
          steps += 1;
          try {
            const handled = await handleModelTurn(turn);
            if (handled.kind !== 'tool_calls') {
              outcome = handled;
              return { toolResults: new Map(), continueLoop: false };
            }
            if (options.recordPolicy) recordPolicyRecommendation();
            return { toolResults: handled.toolResults ?? new Map(), continueLoop: steps < maxSteps && iteration < maxIterations };
          } catch (error) {
            ownError = error;
            throw error;
          }
        },
        storeTurnContent: (content) => {
          if (lastAssistantToolMessage) lastAssistantToolMessage.providerContent = content;
        },
        onTextDelta: onLlmTextDelta,
      };
      const failures: string[] = [];
      for (;;) {
        const { modelId, provider } = runModels[0]!;
        this.activeModelId = modelId;
        try {
          if (!provider.runToolLoop) {
            // A provider that is not a model signs nothing: the approved calls run before its first step.
            for (const response of [...pendingApprovedCalls]) {
              // eslint-disable-next-line no-await-in-loop
              await runApprovedCall(response.call);
            }
          }
          // eslint-disable-next-line no-await-in-loop
          const loop = await (provider.runToolLoop ? provider.runToolLoop(request) : runStepwiseToolLoop(provider, request));
          // eslint-disable-next-line no-await-in-loop
          if (loop.approvalRequests.length > 0) await pauseFor(loop.approvalRequests);
          return outcome;
        } catch (error) {
          if (error instanceof AgentRunPausedSignal) throw error;
          if (ownError === LOOP_ENDED) return outcome;
          if (ownError !== undefined) throw ownError;
          throwIfRunAborted();
          // #31 decision 28 — a spent budget is not a provider failure: no fallback model.
          if (isAiBudgetExceededError(error)) throw error;
          if (runModels.length === 1 && failures.length === 0) throw error;
          failures.push(`${provider.getProviderName()}: ${runErrorText(error)}`);
          if (runModels.length === 1) throw new Error(`All providers failed — ${failures.join(' | ')}`);
          runModels.shift();
          logger.warn('AgentOrchestrator', 'The model failed; the run goes on with the fallback model', {
            modelId, fallbackModelId: runModels[0]!.modelId, error: failures.at(-1),
          });
        }
      }
    };

    // How the loop ended, for the terminal runtime event (TaskCompleted / TaskBlocked / TaskFailed).
    let runEnd: { kind: 'respond' } | { kind: 'stop'; reason: string } | { kind: 'exhausted' } = { kind: 'exhausted' };
    let verifyReminderCount = 0;
    let finishChecked = false;
    while (iteration < maxIterations) {
      const outcome = await runSteps(Number.POSITIVE_INFINITY, { recordPolicy: true });
      if (outcome.kind === 'stop') {
        runEnd = { kind: 'stop', reason: outcome.reason ?? 'stopped' };
        if (
          outcome.reason === 'max_iterations_reached'
          && harness.isActive()
          && buildChangeSetsFromDrafts().length === 0
        ) {
          emit({
            type: 'iteration_limit',
            message: formatIterationLimitMessage(displayLocale, 'with_continue_hint'),
            canContinue: true,
            iterationCount: iteration,
          });
          finalText = formatIterationLimitMessage(displayLocale, 'final');
        } else {
          finalText = outcome.text ?? '';
        }
        break;
      }
      // A text response ends the loop — that is the model's decision to make (Claude Code/Codex
      // loop contract). Tool steps already recorded their recommendation in `runSteps`.
      if (outcome.kind === 'respond') {
        const policyRecommendation = recordPolicyRecommendation();
        // #201 — verify before finishing: code drafts must pass verify_typecheck or run_tests
        // in the sandbox after their last change. Two reminders at most, then the run ends.
        if (
          config.mode === 'agent'
          && verifyReminderCount < MAX_VERIFY_REMINDERS
          && iteration < maxIterations
          && hasUnverifiedFileDrafts()
        ) {
          verifyReminderCount += 1;
          workingMessages.push({ role: 'assistant', content: outcome.text ?? '' });
          workingMessages.push({ role: 'user', content: VERIFY_BEFORE_FINISH_REMINDER });
          continue;
        }
        const finishReminder = finishChecked || iteration >= maxIterations ? null : config.beforeFinish?.();
        finishChecked = true;
        if (finishReminder) {
          workingMessages.push({ role: 'assistant', content: outcome.text ?? '' });
          workingMessages.push({ role: 'user', content: wrapSystemReminder(finishReminder) });
          continue;
        }
        recordRuntimeEvent('ProgressRecorded', { iteration, tokensEstimate: tokensUsed, policyRecommendation });
        runEnd = { kind: 'respond' };
        finalText = outcome.text ?? '';
        break;
      }
    }

    if (!finalText && iteration >= maxIterations) {
      finalText = harness.isActive() && buildChangeSetsFromDrafts().length === 0
        ? formatMaxIterationsStopMessage()
        : 'Reached maximum agent iterations without a final answer.';
    }

    if (harness.isActive()) {
      if (shouldBlockV1ProposalForEngineering(Boolean(runConfig.useEngineeringPipeline))) {
        finalText = ENGINEERING_PIPELINE_FINALIZE_MESSAGE;
      } else {
      harness.enterFinalize();
      let builtChangeSets = buildChangeSetsFromDrafts();

      const hasServerFunctionDraft = builtChangeSets.some((changeSet) => changeSet.kind === 'function_source_patch');
      if (
        runConfig.executionProfile === 'agent_implement'
        && hasServerFunctionDraft
        && !serverFunctionTested
        && iteration < maxIterations
        && workflowNudgeCount < 1
      ) {
        workflowNudgeCount += 1;
        workingMessages.push({
          role: 'user',
          content: wrapSystemReminder([
            'A server function was drafted but test_server_function has not run yet.',
            'Call test_server_function for each drafted server function and confirm the handler returns the expected shape before finishing.',
          ].join(' ')),
        });
        const verifyOutcome = await runSteps(1);
        if (verifyOutcome.kind === 'respond' && verifyOutcome.text) {
          finalText = verifyOutcome.text;
        }
        builtChangeSets = buildChangeSetsFromDrafts();
      }

      if (builtChangeSets.length > 0) {
        let validation = validateProposal(builtChangeSets, buildProposalValidationOptions(config));

        while (!validation.ok && harness.canAttemptRepair() && iteration < maxIterations) {
          harness.recordRepairAttempt();
          const repairLabel = formatAgentRepairLabel(validation.violations, displayLocale);
          emit({
            type: 'agent_repair',
            activityTitle: repairLabel.title,
            intention: repairLabel.intention,
            detail: repairLabel.detail,
            violations: validation.violations,
          });
          workingMessages.push({
            role: 'user',
            content: wrapSystemReminder(formatRepairPrompt(validation.violations)),
          });

          const repairOutcome = await runSteps(1);
          if (repairOutcome.kind === 'stop') {
            finalText = repairOutcome.text ?? finalText;
            break;
          }
          if (repairOutcome.kind === 'respond' && repairOutcome.text) {
            finalText = repairOutcome.text;
          }

          builtChangeSets = buildChangeSetsFromDrafts();
          if (builtChangeSets.length === 0) {
            break;
          }
          validation = validateProposal(builtChangeSets, buildProposalValidationOptions(config));
        }

        if (builtChangeSets.length > 0) {
          // #201 phase 1 — verify is mandatory: unverified file drafts block Accept.
          if (config.mode === 'agent') {
            validation = applyEndoVerifyGate(validation, hasUnverifiedFileDrafts());
          }
          proposalId = createProposalId();
          changeSets = builtChangeSets;
          validationOk = validation.ok;
          validationViolations = validation.violations;

          // p-98 — capture the same pageContext/userIntentPaths used for this validation pass so
          // apply-time validation (changeSet.service.ts) can match it, instead of silently
          // validating with fewer scope checks than propose-time did.
          const proposalValidationOptions = buildProposalValidationOptions(config);
          // #201 — apply-time verify gate: remember exactly which code file patches were verified.
          const verifiedFileFingerprint = config.mode === 'agent' && !hasUnverifiedFileDrafts()
            ? computeEndoFileFingerprint(builtChangeSets)
            : undefined;
          putProposalContext(proposalId, {
            pageContext: proposalValidationOptions.pageContext,
            userIntentPaths: proposalValidationOptions.userIntentPaths,
            verifiedFileFingerprint,
          });

          emit({
            type: 'proposal',
            proposalId,
            changeSets: builtChangeSets,
          });
          emit({
            type: 'validation_result',
            proposalId,
            ok: validation.ok,
            violations: validation.violations,
          });

          if (!finalText) {
            const summary = formatAgentTurnSummaryMessage({
              retrievalOperationCount,
              draftToolCount,
              changeSetCount: builtChangeSets.length,
              changeSetTitles: builtChangeSets.map((changeSet) => changeSet.title),
              locale: displayLocale,
            });
            finalText = formatProposalFinalizeMessage(summary, validation.ok, displayLocale);
          } else if (!validation.ok) {
            // p-98 — never let an unresolved validation failure hide behind the model's own
            // (positively-worded) final reply; see formatUnresolvedValidationNotice.
            finalText = `${finalText}\n\n${formatUnresolvedValidationNotice(displayLocale)}`;
          }
          // The model may still report a draft as done; this line is always true and always shown.
          finalText = `${finalText}\n\n${await serverText('endo.agent.proposalPending', replyLanguageOf(originalUserIntent))}`;
        }
      }
      }
    }

    // Skip re-emitting text the last LLM call already streamed live; constructed texts
    // (proposal summaries, stop reasons, governance messages) still stream chunked here.
    // A line added after the streamed text is sent alone, so the reply does not show twice.
    if (finalText.trim() !== lastIterationStreamedText.trim()) {
      const shown = [lastIterationStreamedText, earlierStreamedText]
        .map((text) => text.trimEnd())
        .find((text) => text && finalText.startsWith(text)) ?? '';
      for (const chunk of chunkTextForStream(finalText.slice(shown.length))) {
        emit({ type: 'text_delta', text: chunk });
      }
    }

    // p-98 — the required-claims finalization + CompletionGate.evaluate() + cross-run KPI buffer
    // that used to run here were removed: full trace confirmed `taskOutcome`/`taskOutcomeReason`/
    // `unmetRequiredClaims`/`taskContract` were computed and returned but never read by anything
    // outside this file and its own tests (no admin UI, dashboard, or other module consumed
    // them) — pure telemetry that outlived its own consumer. The real gates this run already
    // enforced (crash-resume deny, agent_plan_review draft-block, hypothesis-reject-without-new-
    // evidence) are untouched; only this dead reporting layer is gone.
    // The terminal event closes the persisted event log, so a later reader (replayOperationalState)
    // sees the run as finished. It used to come from the CompletionGate layer removed in p-98.
    if (runEnd.kind === 'respond') {
      recordRuntimeEvent('TaskCompleted', { iterationCount: iteration });
    } else if (runEnd.kind === 'stop') {
      recordRuntimeEvent('TaskBlocked', { iterationCount: iteration, reason: runEnd.reason });
    } else {
      recordRuntimeEvent('TaskFailed', { iterationCount: iteration, reason: 'max_iterations_reached' });
    }

    try {
      runtimeEventStore.persist();
      persistOperationalState(operationalState);
    } catch (error) {
      logger.warn('AgentOrchestrator', 'V5 runtime event/state persistence failed (non-fatal)', {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    return {
      text: finalText,
      modelId: this.activeModelId,
      iterationCount: iteration,
      traces,
      ...(runEnd.kind === 'respond' ? {} : { unfinished: 'limit' as const }),
      tokensEstimate: tokensUsed,
      tokensBudget: maxTokensPerRun,
      proposalId,
      changeSets,
      validationOk,
      validationViolations,
      contextHistorySummary,
      plan: vibePlan,
      retrievalOperationCount,
      draftToolCount,
      runtimeState: {
        taskId: runtimeTaskId,
        attemptId: runtimeAttemptId,
        operationalStateHash: hashOperationalState(operationalState),
        eventCount: runtimeEventStore.list().length,
        pendingUnknownOutcomeCount: operationalState.pendingUnknownOutcomes.length,
      },
    };
  }
}
