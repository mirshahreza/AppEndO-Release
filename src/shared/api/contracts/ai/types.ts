import type { LocalEmbeddingsModelStatus } from './localEmbeddingsModel';
import type { WorkspaceEmbeddingsIndexStatus } from './workspaceEmbeddingsIndexStatus';
import type { McpWhoMayConnect } from './mcpClient';
import type { AiModelProfile } from './modelProfile';
import type { AiBudgetRule, AiModelPricing } from './aiCost';

export type AiProviderKind =
  | 'google-gemini'
  | 'openai'
  | 'azure-openai'
  | 'anthropic'
  | 'ollama'
  | 'openai-compatible'
  | 'openrouter';

export type AiModelCapabilities = {
  chat: boolean;
  streaming: boolean;
  vision: boolean;
  tools: boolean;
  embeddings: boolean;
  imageGeneration: boolean;
  speechToText: boolean;
  textToSpeech: boolean;
};

export type AiProviderConfig = {
  provider: AiProviderKind;
  providerLabel?: string;
  apiKey?: string;
  hasApiKey?: boolean;
  baseUrl?: string;
  organizationId?: string;
  note?: string;
};

export type AiModelEntry = {
  id: string;
  name: string;
  provider: AiProviderKind;
  providerLabel?: string;
  modelId: string;
  enabled: boolean;
  isDefault?: boolean;
  baseUrl?: string;
  apiVersion?: string;
  deploymentName?: string;
  capabilities: AiModelCapabilities;
  /** Context size of the model; also the context size of its profile (#31 A5). */
  contextWindowTokens?: number;
  /** #31 A5 — tools per turn, repair rounds, structured output and tier (see `modelProfile.ts`). */
  profile?: AiModelProfile;
  maxOutputTokens?: number;
  temperatureDefault?: number;
  timeoutMs?: number;
  /** Provider-specific API body overrides merged at request time. */
  requestParams?: Record<string, unknown>;
  /** #31 decision 28 — price per 1M tokens; empty = no price (cost 0). */
  pricing?: AiModelPricing;
  note?: string;
};

export type AiNativeToolGroup =
  | 'standards'
  | 'search'
  | 'read'
  | 'draft'
  | 'plugins'
  | 'data'
  | 'context'
  | 'git'
  | 'openapi'
  | 'jobs'
  | 'edge'
  | 'memory'
  | 'cache'
  | 'workflow'
  | 'delegate';

export type AiOrchestrationPolicy = 'react' | 'utility-guided';

/**
 * #331 T7 — how much governance EndO applies to its own edits. LEAN relaxes the repeated-failure
 * gate (never on high-risk targets, which always run THOROUGH); THOROUGH tightens it.
 */
export const AI_GOVERNANCE_DEPTHS = ['LEAN', 'AUTO', 'THOROUGH'] as const;
export type AiGovernanceDepth = (typeof AI_GOVERNANCE_DEPTHS)[number];

export type AiAgentSettings = {
  defaultMode: 'ask' | 'agent' | 'plan';
  maxIterations: number;
  maxIterationsVibe: number;
  /** Read-only Ask tool loop iteration cap. */
  maxIterationsAsk?: number;
  maxToolCallsPerTurn: number;
  maxTokensPerRun?: number;
  orchestrationPolicy?: AiOrchestrationPolicy;
  tokenBudgetHardStop?: boolean;
  allowedNativeToolGroups: AiNativeToolGroup[];
  writeRequiresConfirm: boolean;
  contextWorkingTurns?: number;
  contextSummarizeAfterTurns?: number;
  /** When true, segment H uses a cheap LLM call with heuristic fallback (TOK-15). */
  contextSummarizeWithLlm?: boolean;
  /** Max assistant tool turns whose observations stay in working memory (older turns pruned). */
  contextToolObservationMaxTurns?: number;
  traceRetentionDays?: number;
  vibeMaxFilesPerProposal?: number;
  vibeMaxLinesPerProposal?: number;
  /**
   * #201 phase 2 — model used for EndO coding runs (Agent mode, implement profile) when the
   * user did not pick a specific model. Empty = the normal agent model.
   */
  codingModelId?: string;
  /**
   * #203 — the model an agent run (chat, background or workflow) goes on with when its own model
   * fails. Empty: the run fails. A run on a local model never moves to a cloud model.
   */
  fallbackModelId?: string;
  /** #321 — master switch of the API catalog layer (find_operations / run_operation). Default on. */
  apiCatalogEnabled?: boolean;
  /** #331 T7 — governance depth dial. Default AUTO. */
  governanceDepth?: AiGovernanceDepth;
  /** #31 decision 15 — statement timeout of `query_readonly`, in seconds (1–300). */
  queryReadonlyTimeoutSeconds?: number;
  /** #31 decision 15 — most rows `query_readonly` returns; the limit is written into the SQL (1–5000). */
  queryReadonlyMaxRows?: number;
  /**
   * #31 decision 17 — send sample rows to cloud models when they only give the model context
   * (DB enrichment value samples, SQL Console reference rows). Default on. Personal columns are
   * masked either way; local models are not affected.
   */
  sendSampleDataToCloudModels?: boolean;
  /**
   * #31 A5 — hybrid routing: simple declarative draft tasks (`SIMPLE_DRAFT_TASKS`) whose model was
   * an automatic choice go to `simpleTaskLocalModelId`. Coding, agent runs and tool tasks stay on
   * the default model. Default off.
   */
  routeSimpleTasksToLocalModel?: boolean;
  /** #31 A5 — the local model that takes simple draft tasks while routing is on. */
  simpleTaskLocalModelId?: string;
  /**
   * #31 decision 27 — chats whose last activity is older than this many days are deleted, with
   * everything that holds their content, by a daily job. 0 keeps chats forever; else 1–3650.
   */
  chatRetentionDays?: number;
  /** #203 — how many background agent runs go on at once (1–30). */
  backgroundRunsAtOnce?: number;
  /** #203 — a background agent run is ended after this many minutes (1–240); waiting for the user does not count. */
  backgroundRunMaxMinutes?: number;
};

import type { FunctionAccessControl } from '../server-functions/accessControl';

export type AiMcpServerTransport = 'stdio' | 'sse' | 'http';

export type AiMcpServerConfig = {
  id: string;
  label: string;
  enabled: boolean;
  transport: AiMcpServerTransport;
  command?: string;
  args?: string[];
  url?: string;
  env?: Record<string, string>;
  hasEnv?: boolean;
  allowedTools?: string[];
  note?: string;
  accessControl?: FunctionAccessControl;
};

/** #327 P4 — what an administrator approved of an external server. No `tools`: only its start. */
export type AiMcpServerReview = {
  fingerprint: string;
  /** Tool name to the hash of its definition. */
  tools?: Record<string, string>;
  /** Tools that only read: they run without asking the user first. */
  readOnlyTools?: string[];
};

export type AiMcpServerReviewState = {
  fingerprint: string;
  approved: boolean;
  /** The command line or the address. */
  launch: string;
};

export type AiMcpToolReviewItem = {
  name: string;
  description: string;
  state: 'new' | 'changed' | 'approved';
  readOnly: boolean;
};

export type AiMcpServerPublicConfig = Omit<AiMcpServerConfig, 'env'> & {
  review?: AiMcpServerReviewState;
  env?: Record<string, string>;
  hasEnv: boolean;
  sourcePluginId?: string;
  managedByPlugin?: boolean;
};

export type AiWebSearchProvider = 'disabled' | 'brave' | 'tavily' | 'serper';

export type AiWebSearchSettings = {
  provider: AiWebSearchProvider;
  apiKey?: string;
  hasApiKey?: boolean;
  maxResults?: number;
};

export type AiWebSearchPublicSettings = Omit<AiWebSearchSettings, 'apiKey'> & {
  apiKey?: string;
  hasApiKey: boolean;
};

export type AiHttpSettings = {
  allowedHostnames: string[];
};

export type AiMcpInboundHostSettings = {
  /** Outside programs may connect to `/api/mcp`, each with its own key (`base_ai_mcp_clients`). */
  enabled: boolean;
  whoMayConnect: McpWhoMayConnect;
};

export type AiMcpSettings = {
  stdioAllowlist: string[];
  defaultCapabilityPackIds?: string[];
  inboundHost?: AiMcpInboundHostSettings;
  /** Access control for built-in packs and package MCP servers keyed by resource id. */
  resourceAccessControl?: Record<string, FunctionAccessControl>;
  /** Approvals of external servers by server id (#327 P4). */
  serverReviews?: Record<string, AiMcpServerReview>;
};

import type { EuaAssistSettings } from './euaAssistSettings';

export type AiSettings = {
  enabled: boolean;
  defaultModelId: string;
  /**
   * Optional model entry id used for workspace code embeddings (vector search).
   * The entry's provider must expose an embeddings endpoint (OpenAI-compatible or
   * Ollama). Unset → vector search stays off and retrieval is lexical-only.
   */
  embeddingsModelId?: string;
  chatRateLimitPerMinute: number;
  /** Operator-authored workspace notes injected into AI system context when non-empty. */
  projectNotes?: string;
  /**
   * #467 — name the in-app agent shows to users (panel title, header button, approval text).
   * Internally the agent is always EndO; empty means the UI shows "EndO".
   */
  agentDisplayName?: string;
  providers: AiProviderConfig[];
  models: AiModelEntry[];
  agent: AiAgentSettings;
  mcp: AiMcpSettings;
  mcpServers: AiMcpServerConfig[];
  webSearch: AiWebSearchSettings;
  http: AiHttpSettings;
  /** End-user AI assist toggles and limits (EUA-14). */
  eua?: EuaAssistSettings;
  /** #31 decision 28 — spend limits per user or role (Settings → AI → Budgets). */
  budgets?: AiBudgetRule[];
};

export type AiGlobalSettings = Pick<AiSettings, 'enabled' | 'defaultModelId' | 'chatRateLimitPerMinute' | 'agentDisplayName'>;

export type AiProviderPublicConfig = Omit<AiProviderConfig, 'apiKey'> & {
  apiKey?: string;
  hasApiKey: boolean;
};

export type AiModelPublicEntry = AiModelEntry;

export type AiSettingsResponse = Omit<AiSettings, 'models' | 'providers' | 'mcpServers' | 'webSearch'> & {
  models: AiModelPublicEntry[];
  providers: AiProviderPublicConfig[];
  mcpServers: AiMcpServerPublicConfig[];
  webSearch: AiWebSearchPublicSettings;
  localEmbeddings?: LocalEmbeddingsModelStatus;
  workspaceEmbeddingsIndex?: WorkspaceEmbeddingsIndexStatus;
};

export type AiRemoteModelSummary = {
  id: string;
  name?: string;
  description?: string;
  contextLength?: number;
  pricingPrompt?: string;
  pricingCompletion?: string;
};

export type AiAvailableModel = {
  id: string;
  name: string;
  provider: AiProviderKind;
  providerLabel: string;
  modelId: string;
  isDefault: boolean;
  hasApiKey: boolean;
  capabilities: AiModelCapabilities;
  contextWindowTokens?: number;
};
