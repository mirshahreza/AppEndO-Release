import type { AiAutonomyTier } from './autonomyTiers';
import type { AiChatContextEntityRef } from './chatContextEntity';
import type { AiPageContext } from './pageContext';
import type { ProposalRejectReasonTag } from './proposalOutcomeTypes';
import type { AiChatContextResourceId } from './chatContextResources';
import type { AgentMessageAttachment } from './agentMessageAttachments';
import type { AiTaskProfile, AssistantRequestClass } from './endoGateway.types';
import type {
  ArtifactAuthority,
  PlanActionPolicy,
  PlanningBlocker,
  SemanticPlanStatus,
} from '../endo/semanticPlanAuthority.types';
import type { ApplicationScopeKind } from '../endo/applicationScope.types';
import type { OperationSource } from '../api-catalog/types';
import type { GrantProposal } from './delegatedGrant';

/** Interaction mode — maps to Cursor Ask / Agent / Plan. */
export type AgentMode = 'ask' | 'agent' | 'plan';

export type AgentChatRole = 'user' | 'assistant' | 'system' | 'tool';

export type AgentChatMessage = {
  role: AgentChatRole;
  content: string;
  attachments?: AgentMessageAttachment[];
  /** Populated when role is `tool` — links observation to the originating call. */
  toolCallId?: string;
  name?: string;
};

export type ToolCall = {
  id: string;
  name: string;
  args: Record<string, unknown>;
};

export type ArtifactRef = {
  kind: 'draft' | 'file' | 'snapshot';
  id: string;
  label?: string;
};

/**
 * #31 decision 17 — rows a data tool returns for the user: the chat shows them as a table under
 * the answer. Never sent to the model (it gets a summary in `data`, or the rows masked when it
 * asked for them).
 */
export type ToolResultTableAttachment = {
  kind: 'table';
  columns: string[];
  rows: Array<Record<string, unknown>>;
  /** Rows returned (equals `rows.length`). */
  rowCount: number;
  /** More rows exist than the tool's limit. */
  truncated: boolean;
};

export type ToolResult = {
  ok: boolean;
  summary: string;
  data?: unknown;
  artifacts?: ArtifactRef[];
  error?: string;
  /** #31 (decision 21) — the output came from outside this app; the model treats it as data only. */
  untrusted?: boolean;
  /** #31 decision 17 — for the chat UI only; the agent loop never shows it to the model. */
  uiAttachment?: ToolResultTableAttachment;
};

export type AgentPlanActMode = 'review' | 'implement';

export type AgentRunRequest = {
  sessionId?: number;
  mode: AgentMode;
  messages: AgentChatMessage[];
  modelId?: string;
  pageContext?: AiPageContext;
  contextResources?: AiChatContextResourceId[];
  enabledMcpServerIds?: string[];
  /** Built-in capability packs enabled for this run (e.g. appendo-files, appendo-git). */
  enabledCapabilityPackIds?: string[];
  /** Plan mode — number of the GitHub issue this session refines (the plan lives in the issue). */
  planIssueNumber?: number;
  /** Agent Plan/Act toggle — review disables draft_* tools (C.3). */
  agentPlanActMode?: AgentPlanActMode;
  /** CACL — the record the chat was launched with; the server loads it (only with the `entity` resource). */
  contextEntity?: AiChatContextEntityRef;
  /** #31 — autonomy chosen in the chat; the server caps it by the user's roles (default CO_PILOT). */
  autonomyTier?: AiAutonomyTier;
  /** #31 — culture the chat runs in (time zone, calendar, language); default culture when unset. */
  cultureId?: string;
  /** #31 — IANA time zone of the current page (a mount override); the culture's own when unset. */
  timeZone?: string;
};

export type ProposalViolationSeverity = 'error' | 'warning';

export type ProposalViolation = {
  id: string;
  severity: ProposalViolationSeverity;
  message: string;
  ruleId?: string;
  changeSetId?: string;
};

export type AgentPlanPayload = {
  intent: string;
  targetFiles: string[];
  steps: string[];
};

/** Pre-implementation task breakdown from analyst preprocessing (Agent mode). */
export type PromptTaskDecompositionPayload = {
  summary: string;
  workUnits: string[];
  assumptions?: string[];
  openQuestions?: string[];
};

type AgentValidationResultPayload = {
  ok: boolean;
  violations: ProposalViolation[];
  proposalId?: string;
};

export type AgentApplyRequest = {
  sessionId?: number;
  proposalId: string;
  changeSets: ChangeSet[];
  /** Allow confirm when only warnings remain (e.g. full-file rewrite). */
  confirmOverrideWarnings?: boolean;
  /** When set to plan, validates that the proposal only drafts GitHub issues. */
  mode?: AgentMode;
};

/** GitHub issue created or updated by a Plan mode proposal. */
export type PlanIssuePayload = {
  number: number;
  url: string;
};

export type AppliedChangeItem = {
  changeSetId: string;
  label: string;
  kind: ChangeSetKind;
  rolledBack?: boolean;
  /** Remaining revertible zones for file_patch (C.2). */
  diffZones?: FileDiffZone[];
  /** Zones already reverted on disk (informational). */
  revertedZones?: FileDiffZone[];
};

export type AgentRollbackRequest = {
  sessionId?: number;
  applyId: number;
  changeSetIds?: string[];
  /** Partial file rollback — restore specific diff zones (C.2 / D.3). */
  diffZoneRollbacks?: {
    changeSetId: string;
    zones: FileDiffZone[];
  }[];
  /** Why the user rolled back (#331 P1/P4 telemetry). */
  reasonTag?: ProposalRejectReasonTag;
  note?: string;
};

export type DesignerHandoffPayload = {
  layoutId: string;
  name: string;
  /** Stable folder/name path for Designer deep links (`?path=folder/name`). */
  componentPath?: string;
};

export type PostApplyCheck = {
  id: string;
  ok: boolean;
  message: string;
  changeSetId?: string;
};

export type PostApplyVerificationResult = {
  ok: boolean;
  checks: PostApplyCheck[];
};

export type AgentApplyResult = {
  applyId: number;
  proposalId: string;
  appliedCount: number;
  summary: string;
  appliedChanges?: AppliedChangeItem[];
  planIssues?: PlanIssuePayload[];
  designerHandoff?: DesignerHandoffPayload[];
  verification?: PostApplyVerificationResult;
};

export type AgentRollbackResult = {
  applyId: number;
  rolledBackCount: number;
  summary: string;
  appliedChanges?: AppliedChangeItem[];
  allRolledBack?: boolean;
};

export type AgentProposalFeedbackRequest = {
  sessionId?: number;
  proposalId: string;
  changeSetCount: number;
  /** Why the user dismissed the proposal (#331 P1/P4 telemetry). */
  reasonTag?: ProposalRejectReasonTag;
  note?: string;
};

export type AgentProposalFeedbackResult = {
  proposalId: string;
  outcome: 'dismissed_pre_apply';
  recordedAt: string;
};

export type AgentChatLatencyActivityKind =
  | 'user_echo'
  | 'thinking'
  | 'tool_start'
  | 'turn_profile'
  | 'request_routing';

export type AgentChatLatencyRequest = {
  sessionId?: number;
  latencyMs: number;
  activityKind: AgentChatLatencyActivityKind;
};

type AgentChatLatencyResult = {
  latencyMs: number;
  activityKind: AgentChatLatencyActivityKind;
  recordedAt: string;
};

export type AgentLatestApplyResult = {
  applyId: number | null;
  appliedChanges?: AppliedChangeItem[];
};

type AgentRunDonePayload = {
  text: string;
  modelId: string;
  iterationCount: number;
  sessionId?: number;
  /** Approximate tokens consumed in this run (Phase 5). */
  tokensEstimate?: number;
  tokensBudget?: number;
};

/** ChangeSet sketch — apply logic ships in Phase 4 (M2e). */
export type ChangeSetKind =
  | 'component_layout_patch'
  | 'function_source_patch'
  | 'settings_block_patch'
  | 'file_patch'
  | 'git_operation'
  | 'github_issue';

export type GitOperationKind = 'commit' | 'checkout' | 'branch';

export type ChangeSetBase = {
  id: string;
  kind: ChangeSetKind;
  title: string;
  summary?: string;
};

export type ComponentLayoutPatchChangeSet = ChangeSetBase & {
  kind: 'component_layout_patch';
  layoutId: string;
  patch: unknown;
};

export type FunctionSourcePatchChangeSet = ChangeSetBase & {
  kind: 'function_source_patch';
  functionId: string;
  patch: unknown;
};

export type SettingsBlockPatchChangeSet = ChangeSetBase & {
  kind: 'settings_block_patch';
  blockKey: string;
  patch: unknown;
};

export type FileDiffZone = {
  startLine: number;
  endLine: number;
};

export type FilePatchChangeSet = ChangeSetBase & {
  kind: 'file_patch';
  path: string;
  beforeHash?: string;
  /** Optional baseline text for proposal preview diff (not used during apply). */
  beforeContent?: string;
  /** Changed line ranges in the after file (D.3). */
  diffZones?: FileDiffZone[];
  content: string;
};

export type GitOperationChangeSet = ChangeSetBase & {
  kind: 'git_operation';
  operation: GitOperationKind;
  message?: string;
  stageAll?: boolean;
  paths?: string[];
  target?: string;
  branchName?: string;
  startPoint?: string;
  checkout?: boolean;
};

/**
 * Plan mode output — a plan is a GitHub issue (AGENTS.md rule 16), never a file.
 * Without issueNumber a new issue is created; with it, that issue's title and body are replaced.
 */
export type GithubIssueChangeSet = ChangeSetBase & {
  kind: 'github_issue';
  issueNumber?: number;
  issueTitle: string;
  body: string;
  labels?: string[];
  /** New issue only — attach it as a sub-issue of this epic. */
  parentIssueNumber?: number;
};

export type ChangeSet =
  | ComponentLayoutPatchChangeSet
  | FunctionSourcePatchChangeSet
  | SettingsBlockPatchChangeSet
  | FilePatchChangeSet
  | GitOperationChangeSet
  | GithubIssueChangeSet;

/**
 * SSE events for `POST /api/ai/agent/run`.
 * Ask mode keeps using `/api/ai/chat/stream` (`delta` / `done` / `error`).
 */
export type AgentStreamThinkingEvent = {
  type: 'thinking';
  status: string;
};

export type AgentStreamTurnProfileEvent = {
  type: 'turn_profile';
  profile: 'ask_lookup' | 'plan_authoring' | 'agent_lookup' | 'agent_plan_review' | 'agent_implement' | 'agent_implement_governed';
  label: string;
};

export type AgentStreamRequestRoutingEvent = {
  type: 'request_routing';
  requestClass: AssistantRequestClass;
  taskProfile: AiTaskProfile;
  routerVersion: string;
  routingReason: string;
  useEngineeringPipeline: boolean;
  applicationScopeKey?: string;
  applicationScopeKind?: ApplicationScopeKind;
  contextPackId?: string;
  contextPackTargetCount?: number;
  contextPackStandardsCount?: number;
  contextPackSelectionExplanations?: Array<{
    reasonCode: string;
    summary: string;
  }>;
};

export type EngineeringChangeGraphNodePreview = {
  nodeId: string;
  operationType: string;
  state: string;
};

export type EngineeringVerificationGraderPreview = {
  graderId: string;
  grade: 'PASS' | 'FAIL' | 'WARNING' | 'SKIPPED';
  layer: string;
};

export type AgentStreamEngineeringPipelineEvent = {
  type: 'engineering_pipeline';
  planId: string;
  planRevision: number;
  planObjective: string;
  artifactCount: number;
  capabilityGapCount: number;
  changeGraphId: string;
  changeNodeCount: number;
  changeGraphReadyCount?: number;
  changeGraphVerifiedCount?: number;
  changeGraphFailedCount?: number;
  changeGraphNodePreview?: EngineeringChangeGraphNodePreview[];
  verificationGraderSummary?: EngineeringVerificationGraderPreview[];
  changeSetId?: string;
  contextPackRevision?: number;
  approvalBindingId?: string;
  approvalStatus?: 'pending' | 'approved' | 'stale' | 'revoked';
  workspaceId?: string;
  revisionId?: string;
  executedNodeCount: number;
  failedNodeCount: number;
  reconciledNodeCount?: number;
  verificationRunId?: string;
  deployable?: boolean;
  verificationPassCount?: number;
  verificationFailCount?: number;
  promotionRunId?: string;
  promotionState?: 'PENDING' | 'PREFLIGHT' | 'CHECKPOINT' | 'STAGING' | 'PROMOTING' | 'DEPLOYED' | 'FAILED' | 'ROLLED_BACK';
  promotionPreflightOk?: boolean;
  requiresApproval: boolean;
  requiresPromotionApproval?: boolean;
  promotionApprovalRequired?: boolean;
  promotionApprovalBindingId?: string;
  planStatus?: SemanticPlanStatus;
  planAuthority?: ArtifactAuthority;
  planActionPolicy?: PlanActionPolicy;
  planningBlockers?: PlanningBlocker[];
  packageSnapshotId?: string;
  packageRoundtripValidated?: boolean;
  runtimeActivatedCount?: number;
  runtimeActivationFailedCount?: number;
  checkpointId?: string;
  revisionFingerprint?: string;
  mutationPathCount?: number;
  mutationPathPreview?: string[];
  workspaceStorageKind?: 'git_worktree' | 'git_branch' | 'isolated_path';
  verifiedNodeCount?: number;
  revisionNumber?: number;
  parentRevisionId?: string;
  workspaceState?: 'OPEN' | 'FROZEN_FOR_VERIFICATION' | 'VERIFIED' | 'FAILED' | 'DISCARDED';
  revisionState?: 'OPEN' | 'FROZEN_FOR_VERIFICATION' | 'VERIFIED' | 'FAILED';
  workspaceLineageLabel?: string;
  failedRevisionId?: string;
  repairRevisionId?: string;
  repairRevisionNumber?: number;
  repairReExecuted?: boolean;
  changeGraphDriftOk?: boolean;
  changeGraphDriftStaleCount?: number;
  builderOrchestrationErrorCount?: number;
  builderOrchestrationErrors?: string[];
  designerHandoff?: DesignerHandoffPayload[];
};

type AgentToolConfirmReasonCode =
  | 'AUTO_ALLOWED'
  | 'HARNESS_BLOCKED';

export type AgentStreamToolStartEvent = {
  type: 'tool_start';
  toolCallId: string;
  name: string;
  args: Record<string, unknown>;
  /** Human-readable activity line (V4 UX-1). */
  activityTitle?: string;
  /** Short fa/en reason for this tool call (V4 F.2). */
  intention?: string;
  /** Why the tool was allowed or blocked (V4 F.2). */
  reasonCode?: AgentToolConfirmReasonCode;
};

export type AgentStreamToolResultEvent = {
  type: 'tool_result';
  toolCallId: string;
  result: ToolResult;
};

export type AgentStreamTextDeltaEvent = {
  type: 'text_delta';
  text: string;
};

export type AgentStreamChangePlanEvent = {
  type: 'change_plan';
  plan: AgentPlanPayload;
};

export type AgentStreamTaskDecompositionEvent = {
  type: 'task_decomposition';
  decomposition: PromptTaskDecompositionPayload;
};

export type AgentStreamProposalEvent = {
  type: 'proposal';
  proposalId: string;
  changeSets: ChangeSet[];
};

export type AgentStreamValidationResultEvent = {
  type: 'validation_result';
  proposalId: string;
  ok: boolean;
  violations: ProposalViolation[];
};

export type AgentStreamMcpWarningEvent = {
  type: 'mcp_warning';
  serverId: string;
  serverLabel: string;
  message: string;
};

export type AgentStreamIterationLimitEvent = {
  type: 'iteration_limit';
  message: string;
  canContinue: boolean;
  iterationCount: number;
};

/** #203 — the budget of the run's user is spent: the answer only says so, the work was not done. */
export type AgentStreamBudgetSpentEvent = { type: 'budget_spent' };

export type AgentStreamClarifyingQuestionEvent = {
  type: 'clarifying_question';
  question: string;
  options?: string[];
  reason?: string;
};

export type AgentStreamActivityNoteEvent = {
  type: 'activity_note';
  noteKind: 'scaffold_seed' | 'context_compression' | 'reverse_audit';
  title: string;
  detail?: string;
};

export type AgentStreamAgentRepairEvent = {
  type: 'agent_repair';
  activityTitle: string;
  intention?: string;
  detail?: string;
  violations: ProposalViolation[];
};

export type AgentTodoListItem = {
  id: string;
  title: string;
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled';
};

export type AgentStreamTodoUpdateEvent = {
  type: 'todo_update';
  todos: AgentTodoListItem[];
};

/** #201 — what waits for approval: a command, an API call, or (#31) a tool step after untrusted content. */
export type EndoApprovalKind = 'command' | 'api' | 'tool';

/** #31 (decision 18) — one input field of an operation, shown in the approval form. */
export type EndoApprovalFormField = {
  name: string;
  type: 'string' | 'integer' | 'number' | 'boolean';
  description: string;
  required: boolean;
  enum?: Array<string | number>;
  /** A secret field: its value never goes to the client; left empty, the run keeps its own value. */
  secret?: boolean;
};

/**
 * #31 (decision 18) — the operation's input as a form, pre-filled with the model's arguments
 * (secret values left out). `missing`: required fields the model left out; the user fills them in.
 */
export type EndoApprovalForm = {
  fields: EndoApprovalFormField[];
  values: Record<string, unknown>;
  missing?: string[];
};

/**
 * #201 — a risky EndO action waits for the user's decision (approval card in the panel). #31 — the
 * run waits on its record (`waiting_approval`) with no time limit; the same request is in the
 * user's Personal Inbox.
 */
export type AgentStreamApprovalRequestEvent = {
  type: 'approval_request';
  approvalId: string;
  kind: EndoApprovalKind;
  subject: string;
  detail?: string;
  titleKey?: string;
  /** #31 (decision 13) — a runtime API's own title by culture id (`us`/`ir`/`iq`); used instead of `titleKey`. */
  titleTexts?: Record<string, string>;
  /** #31 (decision 18) — an API call's arguments as an editable form. */
  form?: EndoApprovalForm;
};

/**
 * #31 (decision 18) — an operation the user asked for has a form on a published page. The chat
 * offers to open it pre-filled (`values`: the model's arguments for the operation's input, secrets
 * left out) or to go on in chat. `endpoint` is the operation route the page's CRUD Set form calls.
 */
export type EndoFormOffer = {
  operationId: string;
  titleKey?: string;
  /** #31 (decision 13) — a runtime API's own title by culture id; used instead of `titleKey`. */
  titleTexts?: Record<string, string>;
  source: OperationSource;
  endpoint: { method: string; path: string };
  values: Record<string, unknown>;
};

export type AgentStreamFormOfferEvent = { type: 'form_offer' } & EndoFormOffer;

/** #243 — the assistant proposes a background task; the user starts it from the card. */
export type AgentStreamGrantProposalEvent = { type: 'grant_proposal' } & GrantProposal;

/** #31 — first event of a run: the id the Stop button sends to POST /api/ai/agent/stop. */
export type AgentStreamRunStartedEvent = {
  type: 'run_started';
  runId: string;
};

export type AgentStreamDoneEvent = {
  type: 'done';
  text: string;
  modelId: string;
  iterationCount: number;
  sessionId?: number;
  tokensEstimate?: number;
  tokensBudget?: number;
  retrievalOperationCount?: number;
  draftToolCount?: number;
};

export type AgentStreamErrorEvent = {
  type: 'error';
  error: string;
};

export type AgentStreamEvent =
  | AgentStreamThinkingEvent
  | AgentStreamTurnProfileEvent
  | AgentStreamRequestRoutingEvent
  | AgentStreamEngineeringPipelineEvent
  | AgentStreamToolStartEvent
  | AgentStreamToolResultEvent
  | AgentStreamTextDeltaEvent
  | AgentStreamTaskDecompositionEvent
  | AgentStreamChangePlanEvent
  | AgentStreamProposalEvent
  | AgentStreamValidationResultEvent
  | AgentStreamMcpWarningEvent
  | AgentStreamIterationLimitEvent
  | AgentStreamBudgetSpentEvent
  | AgentStreamClarifyingQuestionEvent
  | AgentStreamActivityNoteEvent
  | AgentStreamAgentRepairEvent
  | AgentStreamTodoUpdateEvent
  | AgentStreamApprovalRequestEvent
  | AgentStreamFormOfferEvent
  | AgentStreamGrantProposalEvent
  | AgentStreamRunStartedEvent
  | AgentStreamDoneEvent
  | AgentStreamErrorEvent;
