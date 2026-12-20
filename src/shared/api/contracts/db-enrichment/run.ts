import { z } from 'zod';
import { dbEnrichmentObjectTypeSchema } from './knowledge';

/** #112 Phase 4 — `ORGANIZE`: only group the objects into domains and gather the glossary again. */
export const dbEnrichmentScopeSchema = z.enum(['FULL', 'TABLES', 'ORGANIZE', 'TRANSLATE', 'INDEX']);
export type DbEnrichmentScope = z.infer<typeof dbEnrichmentScopeSchema>;

/** #112 — `incremental` describes only objects whose definition changed or that are not described yet; `full` describes all again. */
export const dbEnrichmentRunModeSchema = z.enum(['incremental', 'full']);
export type DbEnrichmentRunMode = z.infer<typeof dbEnrichmentRunModeSchema>;

export const dbEnrichmentRunStatusSchema = z.enum(['pending', 'running', 'paused', 'completed', 'failed', 'cancelled']);
export type DbEnrichmentRunStatus = z.infer<typeof dbEnrichmentRunStatusSchema>;

/** #112 — pipeline stage a run is in. */
export const dbEnrichmentRunStageSchema = z.enum(['harvest', 'profile', 'relate', 'describe', 'organize', 'suggest', 'translate', 'index', 'finish']);
export type DbEnrichmentRunStage = z.infer<typeof dbEnrichmentRunStageSchema>;

/** #112 Phase 2 — limits of one run; reaching one pauses the run, which can be resumed. Null = no limit. */
export const dbEnrichmentRunLimitsSchema = z.object({
  maxTokens: z.number().int().min(1).nullable(),
  /** In the currency of the models' Settings prices. */
  maxCost: z.number().min(0).nullable(),
  maxMinutes: z.number().min(1).nullable(),
}).strict();
export type DbEnrichmentRunLimits = z.infer<typeof dbEnrichmentRunLimitsSchema>;

/** Which limit paused a run. */
export const dbEnrichmentPauseReasonSchema = z.enum(['tokens', 'cost', 'time']);
export type DbEnrichmentPauseReason = z.infer<typeof dbEnrichmentPauseReasonSchema>;

export const triggerDbEnrichmentInputSchema = z.object({
  dataSourceId: z.string().min(1),
  scope: z.enum(['FULL', 'TABLES']).default('FULL'),
  tables: z.array(z.string().min(1)).optional(),
  /** One model for the whole run; empty = routing from the settings (cheapest first). */
  modelId: z.string().min(1).optional(),
  mode: dbEnrichmentRunModeSchema.default('incremental'),
  /** Empty = the data source's default limits. */
  limits: dbEnrichmentRunLimitsSchema.optional(),
}).strict();
export type TriggerDbEnrichmentInput = z.input<typeof triggerDbEnrichmentInputSchema>;

/** #112 Phase 2 — what a run would cost before it starts. */
export const estimateDbEnrichmentInputSchema = triggerDbEnrichmentInputSchema.omit({ limits: true });
export type EstimateDbEnrichmentInput = z.input<typeof estimateDbEnrichmentInputSchema>;

export const dbEnrichmentEstimateSchema = z.object({
  /** Objects the run would describe (in scope, not yet described or changed; all in a full run). */
  objects: z.number(),
  tables: z.number(),
  definitions: z.number(),
  /** Columns sent to a model (self-describing columns get a template and are not counted). */
  columns: z.number(),
  modelCalls: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  /** The model the run starts on, and the dearest model an upgrade may use. */
  modelId: z.string().nullable(),
  upgradeModelId: z.string().nullable(),
  /** Cost if every call stays on the first model; null when it has no price in Settings. */
  cost: z.number().nullable(),
  /** Cost if every call went to the dearest allowed model: the upper bound. */
  costMax: z.number().nullable(),
  currency: z.string(),
  seconds: z.number(),
  /** `history`: averaged from this data source's earlier runs; `settings`: from the estimate figures. */
  basis: z.enum(['history', 'settings']),
  /** The source has not been harvested yet: counts come from the data source's tables alone. */
  harvested: z.boolean(),
}).strict();
export type DbEnrichmentEstimate = z.infer<typeof dbEnrichmentEstimateSchema>;

/** #112 Phase 2 — model use of one run, from the AI usage ledger. */
export const dbEnrichmentModelUsageSchema = z.object({
  modelId: z.string(),
  calls: z.number(),
  inputTokens: z.number(),
  outputTokens: z.number(),
  /** Null when the model has no price in Settings, so no cost was recorded. */
  cost: z.number().nullable(),
  currency: z.string(),
}).strict();
export type DbEnrichmentModelUsage = z.infer<typeof dbEnrichmentModelUsageSchema>;

/**
 * #112 — the optional sources a run reads, and whether it could: shown to the operator so a
 * skipped source is never silent.
 */
export const dbEnrichmentResourceSchema = z.enum([
  'catalog',
  'definitions',
  'triggers',
  'rowCounts',
  'existingComments',
  'profiling',
  'sampleData',
  'probeQueries',
  'llm',
  'embeddings',
  'queryLog',
]);
export type DbEnrichmentResource = z.infer<typeof dbEnrichmentResourceSchema>;

export const dbEnrichmentResourceStateSchema = z.enum(['used', 'partial', 'skipped', 'failed']);
export type DbEnrichmentResourceState = z.infer<typeof dbEnrichmentResourceStateSchema>;

/** Why a source was skipped or failed; the UI translates the code, `detail` carries the database's own message. */
export const dbEnrichmentResourceReasonSchema = z.enum([
  'disabled_in_settings',
  'disabled_in_ai_settings',
  'not_supported_for_dialect',
  'no_permission',
  'query_failed',
  'none_found',
  'no_model',
  /** The database has the feature but it is turned off or not installed (Query Store off, pg_stat_statements missing). */
  'not_enabled_on_server',
]);
export type DbEnrichmentResourceReason = z.infer<typeof dbEnrichmentResourceReasonSchema>;

export const dbEnrichmentResourceStatusSchema = z.object({
  resource: dbEnrichmentResourceSchema,
  state: dbEnrichmentResourceStateSchema,
  reason: dbEnrichmentResourceReasonSchema.optional(),
  detail: z.string().optional(),
  count: z.number().optional(),
}).strict();
export type DbEnrichmentResourceStatus = z.infer<typeof dbEnrichmentResourceStatusSchema>;

export const dbEnrichmentProgressLogEntrySchema = z.object({
  at: z.string(),
  message: z.string(),
}).strict();
export type DbEnrichmentProgressLogEntry = z.infer<typeof dbEnrichmentProgressLogEntrySchema>;

export const dbEnrichmentRunSchema = z.object({
  id: z.number(),
  dataSourceId: z.string(),
  scope: dbEnrichmentScopeSchema,
  mode: dbEnrichmentRunModeSchema,
  status: dbEnrichmentRunStatusSchema,
  stage: dbEnrichmentRunStageSchema.nullable(),
  jobId: z.number().nullable(),
  modelId: z.string().nullable(),
  tablesTotal: z.number(),
  tablesProcessed: z.number(),
  columnsResolved: z.number(),
  columnsAmbiguous: z.number(),
  questionsCreated: z.number(),
  overallConfidence: z.number().nullable(),
  resourceStatus: z.array(dbEnrichmentResourceStatusSchema).default([]),
  progressLog: z.array(dbEnrichmentProgressLogEntrySchema).default([]),
  errorMessage: z.string().nullable(),
  limits: dbEnrichmentRunLimitsSchema.nullable().default(null),
  pauseReason: dbEnrichmentPauseReasonSchema.nullable().default(null),
  /** The paused run this one continues. */
  resumedFromRunId: z.number().nullable().default(null),
  /** The run after this one that continued it. */
  resumedByRunId: z.number().nullable().default(null),
  usage: z.array(dbEnrichmentModelUsageSchema).default([]),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  createdAt: z.string().nullable(),
}).strict();
export type DbEnrichmentRun = z.infer<typeof dbEnrichmentRunSchema>;

/** #112 — overall state: `draft` until usable, `usable` past the usable thresholds, `complete` past the complete ones with no blocking question. */
export const dbEnrichmentReadinessSchema = z.enum(['empty', 'draft', 'usable', 'complete']);
export type DbEnrichmentReadiness = z.infer<typeof dbEnrichmentReadinessSchema>;

export const dbEnrichmentObjectTypeCountSchema = z.object({
  objectType: dbEnrichmentObjectTypeSchema,
  total: z.number(),
  described: z.number(),
  outOfScope: z.number(),
}).strict();

/**
 * #112 — three separate numbers. `coverage`: share of in-scope objects, columns and parameters
 * that have a description. `confidence`: importance-weighted confidence of those items.
 * `verified`: share a person confirmed or wrote.
 */
export const dbEnrichmentMetricsSchema = z.object({
  dataSourceId: z.string(),
  readiness: dbEnrichmentReadinessSchema,
  coverage: z.number(),
  confidence: z.number().nullable(),
  verified: z.number(),
  itemsTotal: z.number(),
  itemsDescribed: z.number(),
  itemsVerified: z.number(),
  itemsOutOfScope: z.number(),
  objectsTotal: z.number(),
  byObjectType: z.array(dbEnrichmentObjectTypeCountSchema),
  openQuestionCount: z.number(),
  blockingQuestionCount: z.number(),
  /** ISO timestamp of the last completed enrichment run (`finishedAt`). */
  enrichedAt: z.string().nullable(),
  lastRun: dbEnrichmentRunSchema.nullable(),
}).strict();
export type DbEnrichmentMetrics = z.infer<typeof dbEnrichmentMetricsSchema>;
