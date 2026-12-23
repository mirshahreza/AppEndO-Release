import type { JsonValue, JsonSchemaRefOrInline, ExactActionRef } from '../awm/types';
import type { WorkflowActorType } from '../types';

/**
 * Action contract — sole authority per
 * docs/standards/workflow-engine-testing.md (doc 04)
 * sections 1, 2, 6, 11.
 */

export type ActionContributorType = 'CORE' | 'PLATFORM' | 'PACKAGE';

/**
 * `AGENTIC`: the Action hands its work to the platform's own agent (doc 02 section 10: "Workflow does
 * not build a second agent runtime"). One exists, `ai.agent-step` (#203). The two contracts it was
 * waiting for are now the platform's: every operation of a background run is checked again against
 * the user and their grant (docs/architecture/delegated-grant.md), and the only memory the run gets
 * is the user's own (`memoryPolicy: 'GOVERNED_EXTERNAL_RESOURCE'`). Which operations it may use is in the step's input and in the
 * user's grant, so `allowedToolActionRefs` stays empty.
 */
export type ActionExecutionMode = 'DETERMINISTIC' | 'AGENTIC';

export type AgenticActionConstraints = {
  allowedToolActionRefs: ExactActionRef[];
  allowedOutcomeKeys?: string[];
  maximumTurns: number;
  maximumToolCalls: number;
  memoryPolicy: 'NONE' | 'GOVERNED_EXTERNAL_RESOURCE';
};

export type ActionIdempotencyGuarantee = 'DEDUPLICATED' | 'SUPPORTED' | 'BEST_EFFORT' | 'NONE';

/** Doc 04 section 11 — the governed public contract for one Action key/version. */
export type ActionDefinition = {
  key: string;
  version: string;
  contributor: { type: ActionContributorType; id: string };
  configSchema: JsonSchemaRefOrInline;
  inputSchema: JsonSchemaRefOrInline;
  outputSchema: JsonSchemaRefOrInline;
  uiSchema?: JsonValue;
  executionTimeoutMs: number;
  idempotency: { guarantee: ActionIdempotencyGuarantee; deduplicationWindowMs?: number };
  cancellationSupport: 'SUPPORTED' | 'NONE';
  sideEffectClass: 'PURE' | 'READ_EXTERNAL' | 'WRITE_EXTERNAL';
  riskClass: 'LOW' | 'MEDIUM' | 'HIGH';
  requiredCapabilities: string[];
  requiredPermissions: string[];
  secretReferenceFields: string[];
  availability: 'AVAILABLE' | 'UNAVAILABLE';
  executionMode: ActionExecutionMode;
  agenticConstraints?: AgenticActionConstraints;
  registryPriority?: number;
  tags: string[];
};

/** Doc 04 section 8 — closed executor result union. Executor exceptions are never branching authority. */
export type ActionExecutionResult =
  /**
   * #203 — AGENTIC Actions only: the work goes on elsewhere. The node waits without a lease; whoever
   * does the work wakes it (`wakeWaitingActionNode`), and the executor is called again with the same
   * `logicalInvocationId` and answers with the result.
   */
  | { status: 'WAITING' }
  | { status: 'SUCCEEDED'; output: JsonValue }
  | { status: 'FAILED'; errorCode: string; errorClass: string; safeMessage: string; classifiedDetails?: JsonValue };

/**
 * Doc 04 section 2 — the executor invocation boundary. An executor never receives database models, direct
 * Workflow repositories or lease-heartbeat control, and cannot decide graph continuation. Full
 * wiring of a real context (governed secret resolver, correlated logger, service adapters) is a
 * Slice 5 (durable execution engine) concern; this is the contract shape Slice 3's registry and
 * built-in Actions are written against.
 */
export type ActionExecutorContext = {
  workflowInstanceId: string;
  nodeInstanceId: string;
  logicalInvocationId: string;
  idempotencyKey: string;
  effectiveIdentity: { type: WorkflowActorType; id: string | null };
  /** #203 — the caller can hold a `WAITING` result: an ACTION node, not a loop, compensation or simulation. */
  canWait?: boolean;
  cancellationSignal: AbortSignal;
  resolveSecret: (secretRef: string) => Promise<string>;
  logger: { info: (message: string, meta?: Record<string, unknown>) => void; warn: (message: string, meta?: Record<string, unknown>) => void; error: (message: string, meta?: Record<string, unknown>) => void };
  writeTraceMetadata: (event: { type: string; payload: JsonValue }) => void;
};

export type ActionExecutor = {
  execute: (context: ActionExecutorContext, config: JsonValue, input: JsonValue) => Promise<ActionExecutionResult>;
};

/** One registered implementation of an ActionDefinition (doc 04 section 7 — "provider"). */
export type ActionProviderRegistration = {
  actionKey: string;
  actionVersion: string;
  providerId: string;
  providerVersion: string;
  contributorType: ActionContributorType;
  providesCapabilities: string[];
  registryPriority: number;
  executor: ActionExecutor;
};
