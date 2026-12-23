import type { AgentMode, AgentPlanPayload, ChangeSet, ProposalViolation, ToolCall, ToolResult, PromptTaskDecompositionPayload } from '../../../shared/api/contracts/ai/agentTypes';
import type { ChatMessageMedia, ProviderTurnContent } from '../IAiProvider';
import type { TurnExecutionProfile } from './turnExecutionProfile';
import type { AiPageContext } from '../../../shared/api/contracts/ai/pageContext';
import type { AiChatContextResourceId } from '../../../shared/api/contracts/ai/chatContextResources';
import type { AiAgentSettings } from '../../../shared/api/contracts/ai/types';
import type { AiCapabilityPackId } from '../../../shared/api/contracts/ai/capabilityPacks';
import type { McpAccessContextSnapshot } from '../../../shared/api/contracts/ai/mcpAccess';
import type { FunctionDocAccessPrincipal } from '../../../shared/api/openapi/buildManagedFunctionOpenApi';
import type { PreloadedRetrieveState } from './retrieveBundle';
import type { AiChatContextEntityRef } from '../../../shared/api/contracts/ai/chatContextEntity';
import type { AssistantAudienceScope } from '../../../shared/api/contracts/ai/assistantAudience';

export type AgentMessageRole = 'user' | 'assistant' | 'system' | 'tool';

export type AgentMessage = {
  role: AgentMessageRole;
  content: string;
  /** #31 — user turns: image and file parts from the File Store (bytes, never base64 text). */
  media?: ChatMessageMedia[];
  /** #31 — the user attached files to this turn; what they hold is treated as untrusted content. */
  carriesAttachedFiles?: boolean;
  toolCallId?: string;
  name?: string;
  toolCalls?: ToolCall[];
  /** #31 — the provider's record of an assistant tool turn; sent back on the next request. */
  providerContent?: ProviderTurnContent;
  /**
   * #31 — ids of this turn's tool calls that waited for the user's approval. Such a call stays in
   * the turn without a result until it is decided, so its signed approval request can go back.
   */
  approvalCallIds?: string[];
};

export type OrchestrationAction = 'respond' | 'retrieve' | 'tool_call' | 'verify' | 'stop';

export type AgentRunConfig = {
  mode: AgentMode;
  agentSettings: AiAgentSettings;
  pageContext?: AiPageContext;
  contextResources?: AiChatContextResourceId[];
  maxTokensPerRun?: number;
  /** #31 A5 — most tools sent to the model per turn (the model profile's `maxToolsPerTurn`). */
  maxToolsPerTurn?: number;
  contextWorkingTurns?: number;
  /** Plan mode — GitHub issue this session refines (AGENTS.md rule 16: plans live in issues). */
  planIssueNumber?: number;
  /** Body of the plan issue, fetched server-side and injected as context. */
  planIssueBody?: string;
  docAccessPrincipal?: FunctionDocAccessPrincipal;
  mcpAccessContext?: McpAccessContextSnapshot;
  /** Built-in packs enabled for this run — filters LLM tool schema (TOK-14). */
  enabledCapabilityPackIds?: readonly AiCapabilityPackId[];
  /** Persisted segment H from session DB — avoids re-sending full history (TOK-16). */
  persistedHistorySummary?: string;
  /** Server-side page preload injected into system prompt (VC-3+). */
  pageContextPreload?: string;
  /** CACL — attached record loaded server-side with the user's access; always injected when set. */
  contextEntityBlock?: string;
  /** #31 — today's date, time zone, calendar and language of the user's culture. */
  runCultureBlock?: string;
  /** #31 decision 22 — the run's user's own assistant memory (that user's only). */
  userMemoryBlock?: string;
  /** CACL-Q14 — entity ref for native/MCP tool routing (type + id only). */
  contextEntity?: AiChatContextEntityRef;
  /** Server-side page preload — informational only; does NOT satisfy retrieve gate (GAP-9). */
  preloadedRetrieve?: PreloadedRetrieveState;
  /** Pre-implementation task breakdown — injected after analyst preprocessing. */
  taskDecomposition?: PromptTaskDecompositionPayload;
  /** Resolved before orchestration — gates harness, preload, and draft tools. */
  executionProfile?: TurnExecutionProfile;
  /** V3 engineering branch — v1 proposal/apply blocked after AE-22 cutover. */
  useEngineeringPipeline?: boolean;
  /** V5 P01 — stable task identity for runtime events/OperationalState. Generated if omitted. */
  taskId?: string;
  /** V5 P01 — identifies this specific run attempt within a task. Generated if omitted. */
  attemptId?: string;
  /** V5 P02 — pre-resolved TaskContract (e.g. from a real AssistantRequestRouting). Built from `mode` alone if omitted. Kept for `operationalPolicyEngine.select()`'s per-iteration recommendation (p-98). */
  taskContract?: import('./taskContract').TaskContract;
  /** V5 P03 § T7 — session/per-message governance depth dial. Defaults to 'AUTO'. */
  governanceDepth?: import('./operationalPolicyEngine').GovernanceDepth;
  /** #201 — the signed-in user who started the run (approval of risky actions). */
  actorUserId?: number;
  /** #201 phase 2 — task-ranked compact repo map, computed once per run (byte-stable prompt). */
  repoMapBlock?: string;
  /** #31 — continues a run that waited for the user's approval (`AgentRunResult.paused`). */
  resume?: AgentRunResume;
  /** #31 decision 26 — Studio or product portal; decided by the server from the chat's portal. */
  audience?: AssistantAudienceScope;
  /** #203 — asked once when the model wants to end: a reminder sends it on, null lets it end. */
  beforeFinish?: () => string | null;
};

/** #31 — a tool call the run stopped for, until the user approves or denies it. */
export type AgentPendingApproval = {
  /** The AI SDK's approval id; the Inbox record and the chat card use the same id. */
  approvalId: string;
  call: ToolCall;
  ask: import('../tools/native/endoApprovalBroker').EndoApprovalAsk;
  /** The Inbox record (Workflow Engine instance) of this approval. */
  recordId?: string;
};

/**
 * #31 — what a run that waits for approval saves, so it can go on later, in any process: its
 * messages (attached file bytes left out; they are read again on resume), the pending approvals,
 * its drafts, the untrusted content it read, and where its loop was.
 */
export type AgentRunPause = {
  messages: AgentMessage[];
  approvals: AgentPendingApproval[];
  drafts: import('../tools/native/agentDraftStore').AgentDraft[];
  untrustedSources: string[];
  iteration: number;
  contextHistorySummary?: string;
};

export type AgentRunResume = AgentRunPause & {
  /** The user's decision for every pending approval, by approval id. */
  decisions: Record<string, 'approved' | 'denied'>;
  /**
   * #31 (decision 18) — arguments the user edited on an approval form, by approval id: the
   * approved call runs with them instead of the model's.
   */
  approvedArguments?: Record<string, ApprovedToolArguments>;
};

/** #31 (decision 18) — what the user approved on a form: the arguments, and the same with secrets redacted. */
export type ApprovedToolArguments = {
  arguments: Record<string, unknown>;
  redacted: Record<string, unknown>;
};

import type { AgentContextMemoryHandle } from './contextMemory';

export type ToolExecutionContext = {
  mode: AgentMode;
  allowedGroups: AiAgentSettings['allowedNativeToolGroups'];
  pageContext?: AiPageContext;
  /** CACL-Q14 — record the chat was launched with, when the `entity` chip is attached. */
  contextEntity?: AiChatContextEntityRef;
  contextMemory?: AgentContextMemoryHandle;
  docAccessPrincipal?: FunctionDocAccessPrincipal;
  /** p-98 — the parent run's model id, so a tool that delegates to a nested orchestrator run (delegate_research) can match model quality instead of guessing. */
  modelId?: string;
  /** #201 — the run's event channel (approval cards); absent outside an interactive run. */
  emit?: (event: import('../../../shared/api/contracts/ai/agentTypes').AgentStreamEvent) => void;
  /** #201 — the signed-in user who started the run; only they can approve a risky action. */
  actorUserId?: number;
  /** #31 decision 26 — the run's audience (set by the tool registry); operations are filtered by it. */
  audience?: AssistantAudienceScope;
};

export type RecentToolInvocation = {
  tool: string;
  argsHash: string;
  iteration: number;
};

export type AgentIterationTrace = {
  iteration: number;
  modelId: string;
  policyAction: OrchestrationAction;
  toolName?: string;
  argsHash?: string;
  durationMs?: number;
  tokensEstimate?: number;
  ok?: boolean;
  error?: string;
  summary?: string;
};

export type AgentRunResult = {
  text: string;
  modelId: string;
  iterationCount: number;
  traces: AgentIterationTrace[];
  tokensEstimate?: number;
  tokensBudget?: number;
  proposalId?: string;
  plan?: AgentPlanPayload;
  changeSets?: ChangeSet[];
  validationOk?: boolean;
  validationViolations?: ProposalViolation[];
  /** Latest segment H summary to persist on the chat session (TOK-16). */
  contextHistorySummary?: string;
  /** #31 — set when the run stopped for the user's approval; it ends as `waiting_approval`. */
  paused?: AgentRunPause;
  /** #203 — the run was cut before the model ended it: at a limit of steps or tokens, or by a spent budget. `text` says so. */
  unfinished?: 'limit' | 'budget';
  retrievalOperationCount?: number;
  draftToolCount?: number;
  /** V5 P01 — set whenever runtime events/OperationalState were recorded for this run. */
  runtimeState?: {
    taskId: string;
    attemptId: string;
    operationalStateHash: string;
    eventCount: number;
    /** V5 P09 § V5-13 — unresolved orphaned tool executions carried into/out of this run. */
    pendingUnknownOutcomeCount: number;
  };
};

export type { ToolCall, ToolResult };
