import type { AssistantAudienceScope } from '../../../shared/api/contracts/ai/assistantAudience';

export type JobStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';

export type JobType = 'edge_function' | string;

export type JobRecord = {
  id: number;
  job_type: JobType;
  status: JobStatus;
  progress: number;
  progress_message: string | null;
  payload_json: string | null;
  result_json: string | null;
  error_message: string | null;
  cancel_requested: number;
  attempt_count: number;
  max_attempts: number;
  queued_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  created_by: number | null;
  updated_at: string;
  updated_by: number | null;
};

export type JobMetadata = {
  source?: 'scheduled' | 'manual';
  scheduledTaskId?: string;
  cron?: string;
  cronSlot?: string;
  triggeredAt?: string;
  trigger?: 'cron' | 'manual' | 'catch_up';
  retriedFromJobId?: number;
};

export type ServerFunctionJobEnvelope = {
  functionId: string;
  userPayload: Record<string, unknown>;
  metadata: JobMetadata;
  title?: string;
};

export type EnqueueServerFunctionJobInput = {
  functionId: string;
  title?: string;
  payload?: Record<string, unknown>;
  metadata?: JobMetadata;
  createdBy?: number | null;
};

/**
 * V5 Phase P11 section V5-21 async/background execution — lets a chat turn run as a background job instead
 * of blocking the HTTP request. `taskId`/`attemptId` are the SAME P01/P09 identifiers
 * `AgentOrchestrator.run()` already understands — this is what makes the job resumable/
 * reconstructable from `AgentEventStore` per the phase doc's literal DoD, not a new mechanism.
 */
export type AgentTaskJobEnvelope = {
  taskId: string;
  attemptId: string;
  actorUserId: number;
  /** p-102 — originating chat session, so the result can be written back on completion. */
  sessionId?: number;
  mode: 'ask' | 'agent' | 'plan';
  messages: { role: 'user' | 'assistant' | 'tool' | 'system'; content: string; toolCallId?: string; name?: string }[];
  executionProfile: string;
  useEngineeringPipeline?: boolean;
  modelId?: string;
  pageContext?: Record<string, unknown>;
  /** p-102 — captured at enqueue time, re-resolved against current grants at execute time. */
  enabledCapabilityPackIds?: string[];
  enabledMcpServerIds?: string[];
  title?: string;
  /** #31 decision 26 — the audience the task was started in; it runs in the same one. */
  audience?: AssistantAudienceScope;
  /** #243 — the user's grant the task acts under; without one its operations are refused. */
  grantId?: string;
  /** #203 — a run of the user's scheduled action; `taskId` is then the id of that run. */
  scheduled?: { actionId: string; timeZone: string; fromEvent?: boolean };
  /** #203 — an agent step of a workflow; `taskId` is then the id of that step and `subjectId` what its grant is for. */
  workflowStep?: { subjectId: string; timeZone?: string };
  /** #327 P3 — its instructions come from a chat that had read content from outside, so it starts untrusted. */
  fromUntrustedChat?: boolean;
  /** #243 — goes on with this run, which waited for the user's approval, instead of starting one. */
  resumeRunId?: string;
};

export type EnqueueAgentTaskJobInput = {
  taskId: string;
  attemptId: string;
  actorUserId: number;
  sessionId?: number;
  mode: AgentTaskJobEnvelope['mode'];
  messages: AgentTaskJobEnvelope['messages'];
  executionProfile: string;
  useEngineeringPipeline?: boolean;
  modelId?: string;
  pageContext?: Record<string, unknown>;
  enabledCapabilityPackIds?: string[];
  enabledMcpServerIds?: string[];
  title?: string;
  createdBy?: number | null;
  audience?: AssistantAudienceScope;
  grantId?: string;
  scheduled?: AgentTaskJobEnvelope['scheduled'];
  workflowStep?: AgentTaskJobEnvelope['workflowStep'];
  fromUntrustedChat?: boolean;
};

/** DB Enricher — one job per DbEnrichmentRun row. */
export type DbEnrichmentJobEnvelope = {
  runId: number;
  dataSourceId: string;
  /**
   * #112 Phase 4 — ORGANIZE: only group into domains and gather the glossary again. TRANSLATE:
   * only translate the documentation's texts into `language` for the exports.
   */
  scope: 'FULL' | 'TABLES' | 'ORGANIZE' | 'TRANSLATE' | 'INDEX';
  /** #112 Phase 4 — the language a TRANSLATE run translates into. */
  language?: 'en' | 'fa' | 'ar';
  /** #112 — `incremental` describes only new or changed items; `full` describes the engine's own answers again. */
  mode: 'incremental' | 'full';
  tables?: string[];
  modelId?: string;
  /** #112 Phase 2 — the operator chose `modelId`: no routing between models. */
  modelRequested?: boolean;
  /** #112 Phase 2 — reaching a limit pauses the run. */
  limits?: { maxTokens: number | null; maxCost: number | null; maxMinutes: number | null };
  /** #112 Phase 2 — the paused runs this run continues: objects they described are skipped. */
  resumeOfRunIds?: number[];
  title?: string;
};

export type EnqueueDbEnrichmentJobInput = Omit<DbEnrichmentJobEnvelope, 'runId'> & {
  runId: number;
  createdBy?: number | null;
};
