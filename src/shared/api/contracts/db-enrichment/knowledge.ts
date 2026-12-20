import { z } from 'zod';

/** #112 — every database object DB Enrichment documents. */
export const dbEnrichmentObjectTypeSchema = z.enum(['TABLE', 'VIEW', 'PROCEDURE', 'FUNCTION', 'TRIGGER']);
export type DbEnrichmentObjectType = z.infer<typeof dbEnrichmentObjectTypeSchema>;

/** #112 — one row of the knowledge store: the object itself, or one of its columns, parameters or relations. */
export const dbEnrichmentItemKindSchema = z.enum(['OBJECT', 'COLUMN', 'PARAMETER', 'RELATION']);
export type DbEnrichmentItemKind = z.infer<typeof dbEnrichmentItemKindSchema>;

/**
 * #112 — where a piece of knowledge stands. `pending`: harvested, not described yet. `inferred`:
 * described by the engine. `needs-review`: the engine could not settle it. `verified`: a person
 * confirmed the engine's text. `human`: a person wrote it. `out-of-scope`: left out on purpose
 * (backup, temp and archive objects).
 */
export const dbEnrichmentItemStatusSchema = z.enum(['pending', 'inferred', 'needs-review', 'verified', 'human', 'out-of-scope']);
export type DbEnrichmentItemStatus = z.infer<typeof dbEnrichmentItemStatusSchema>;

/** What a description rests on; each basis has a confidence weight in the settings. */
export const dbEnrichmentConfidenceBasisSchema = z.enum([
  'human_authored',
  'human_answered',
  'existing_comment',
  'fk_lookup_sampled',
  'value_sampled',
  'name_pattern_only',
  'template',
  /** #112 Phase 2 — a relation whose sampled values all (or nearly all) exist in the target key. */
  'value_inclusion_probe',
  /** #112 Phase 2 — a relation read from a join in a view, procedure, function or trigger. */
  'definition_join',
  /** #112 Phase 2 — a view, procedure, function or trigger described from its own source text. */
  'definition_read',
  /** #112 Phase 6 — a relation read from joins that real queries in the database's query log make. */
  'query_log_join',
  /** #112 Phase 3 — a person's answer about a column, carried to the same column of objects built on it. */
  'answer_propagated',
  'unresolved',
]);
export type DbEnrichmentConfidenceBasis = z.infer<typeof dbEnrichmentConfidenceBasisSchema>;

/**
 * #112 Phase 2 — what one piece of knowledge rests on, for the Explorer: a basis (a confidence
 * basis, or a structural fact such as a declared foreign key) and an optional note.
 */
export const dbEnrichmentEvidenceSchema = z.object({
  basis: z.string().min(1),
  note: z.string().optional(),
}).strict();
export type DbEnrichmentEvidenceEntry = z.infer<typeof dbEnrichmentEvidenceSchema>;

export const dbEnrichmentValueGlossaryEntrySchema = z.object({
  value: z.string(),
  meaning: z.string(),
}).strict();

/** #112 — what profiling decided a column is, from its type, keys and sampled values. */
export const dbEnrichmentColumnCategorySchema = z.enum([
  'identifier',
  'foreign_key',
  'code',
  'enum',
  'free_text',
  'measure',
  'flag',
  'date',
  'date_text',
  'json',
  'binary',
  'unknown',
]);
export type DbEnrichmentColumnCategory = z.infer<typeof dbEnrichmentColumnCategorySchema>;

/** #112 — value shapes profiling recognizes in a column's sampled values. */
export const dbEnrichmentValuePatternSchema = z.enum([
  'email',
  'mobile',
  'national_id',
  'persian_date',
  'iso_date',
  'url',
  'guid',
  'json',
  'numeric_text',
]);
export type DbEnrichmentValuePattern = z.infer<typeof dbEnrichmentValuePatternSchema>;

export const dbEnrichmentTopValueSchema = z.object({
  value: z.string(),
  count: z.number(),
}).strict();

/** #112 — column statistics from a bounded sample of the table. Computed locally; nothing goes to a model. */
export const dbEnrichmentColumnProfileSchema = z.object({
  rowsSampled: z.number(),
  nullRatio: z.number().min(0).max(1).nullable(),
  distinctCount: z.number().nullable(),
  minLength: z.number().nullable(),
  maxLength: z.number().nullable(),
  category: dbEnrichmentColumnCategorySchema,
  patterns: z.array(dbEnrichmentValuePatternSchema).default([]),
  personal: z.boolean(),
  /** Most frequent values with their row counts; only for non-personal columns with few distinct values. */
  topValues: z.array(dbEnrichmentTopValueSchema).optional(),
  topValuesComplete: z.boolean().optional(),
}).strict();
export type DbEnrichmentColumnProfile = z.infer<typeof dbEnrichmentColumnProfileSchema>;

export const dbEnrichmentColumnKnowledgeSchema = z.object({
  columnName: z.string().min(1),
  dataType: z.string().optional(),
  isPrimaryKey: z.boolean().optional(),
  nullable: z.boolean().optional(),
  meaning: z.string(),
  confidence: z.number().min(0).max(1),
  confidenceBasis: dbEnrichmentConfidenceBasisSchema,
  status: dbEnrichmentItemStatusSchema.optional(),
  valueGlossary: z.array(dbEnrichmentValueGlossaryEntrySchema).optional(),
  sampledAt: z.string().optional(),
  profile: dbEnrichmentColumnProfileSchema.optional(),
  existingComment: z.string().optional(),
  evidence: z.array(dbEnrichmentEvidenceSchema).optional(),
}).strict();
export type DbEnrichmentColumnKnowledge = z.infer<typeof dbEnrichmentColumnKnowledgeSchema>;

export const dbEnrichmentParameterKnowledgeSchema = z.object({
  name: z.string().min(1),
  dataType: z.string(),
  meaning: z.string(),
  confidence: z.number().min(0).max(1),
  confidenceBasis: dbEnrichmentConfidenceBasisSchema.nullable().optional(),
  status: dbEnrichmentItemStatusSchema,
  evidence: z.array(dbEnrichmentEvidenceSchema).optional(),
}).strict();
export type DbEnrichmentParameterKnowledge = z.infer<typeof dbEnrichmentParameterKnowledgeSchema>;

export const dbEnrichmentRelationSourceSchema = z.enum(['declared', 'inferred']);

/**
 * #112 Phase 2 — how an inferred relation was found: by column and key names, from a join in a
 * definition, or (Phase 6) from joins in the database's query log.
 */
export const dbEnrichmentRelationMethodSchema = z.enum(['name', 'definition', 'query_log']);
export type DbEnrichmentRelationMethod = z.infer<typeof dbEnrichmentRelationMethodSchema>;

export const dbEnrichmentRelationKnowledgeSchema = z.object({
  fromColumn: z.string().min(1),
  toTable: z.string().min(1),
  toColumn: z.string().min(1),
  intent: z.string(),
  confidence: z.number().min(0).max(1),
  source: dbEnrichmentRelationSourceSchema.optional(),
  methods: z.array(dbEnrichmentRelationMethodSchema).optional(),
  /** Share of the sampled distinct values found in the target key; null when no probe ran. */
  inclusionRatio: z.number().min(0).max(1).nullable().optional(),
  status: dbEnrichmentItemStatusSchema.optional(),
  evidence: z.array(dbEnrichmentEvidenceSchema).optional(),
}).strict();
export type DbEnrichmentRelationKnowledge = z.infer<typeof dbEnrichmentRelationKnowledgeSchema>;

export const dbEnrichmentObjectRefSchema = z.object({
  objectType: dbEnrichmentObjectTypeSchema,
  objectName: z.string().min(1),
}).strict();
export type DbEnrichmentObjectRef = z.infer<typeof dbEnrichmentObjectRefSchema>;

/**
 * #112 Phase 2 — what was read from a view, procedure, function or trigger definition. `reads`
 * and `writes` are computed from the source text, not by a model (lineage of a view = its reads).
 * The rest is the model's description, kept only when every object it names exists (`grounded`).
 */
export const dbEnrichmentDefinitionInsightSchema = z.object({
  reads: z.array(z.string()).default([]),
  writes: z.array(z.string()).default([]),
  output: z.string().optional(),
  rules: z.array(z.string()).default([]),
  filters: z.array(z.string()).default([]),
  whenToUse: z.string().optional(),
  exampleCall: z.string().optional(),
  grounded: z.boolean(),
  /** Names the model used that are not objects of the database. */
  ungroundedNames: z.array(z.string()).default([]),
  /** The definition was longer than the configured limit and only its start went to the model. */
  truncated: z.boolean().optional(),
  /** A view: whether a one-row read-only probe query succeeded. */
  probe: z.enum(['ok', 'failed']).optional(),
}).strict();
export type DbEnrichmentDefinitionInsight = z.infer<typeof dbEnrichmentDefinitionInsightSchema>;

/**
 * Everything known about one object, assembled from its knowledge rows. `tablePurpose` and
 * `tableConfidence` describe the object whatever its type (the names predate procedures and
 * functions; SQL Console reads them).
 */
export const dbEnrichmentKnowledgeSchema = z.object({
  dataSourceId: z.string().min(1),
  objectType: dbEnrichmentObjectTypeSchema,
  objectName: z.string().min(1),
  tablePurpose: z.string().nullable().optional(),
  tableConfidence: z.number().min(0).max(1).nullable().optional(),
  /** #112 Phase 2 — what the object's description rests on. */
  objectConfidenceBasis: dbEnrichmentConfidenceBasisSchema.nullable().optional(),
  objectEvidence: z.array(dbEnrichmentEvidenceSchema).optional(),
  status: dbEnrichmentItemStatusSchema,
  importance: z.number().min(0).max(1).nullable(),
  rowCount: z.number().nullable(),
  /** #112 Phase 6 — how many times the query log saw the object used; null when the log was not read. */
  queryExecutions: z.number().nullable().optional(),
  /** View, procedure, function or trigger source text, when the login may read it. */
  definition: z.string().nullable(),
  /** For a trigger: the table it fires on. */
  parentObject: z.string().nullable(),
  existingComment: z.string().nullable(),
  dependsOn: z.array(dbEnrichmentObjectRefSchema).default([]),
  usedBy: z.array(dbEnrichmentObjectRefSchema).default([]),
  columns: z.array(dbEnrichmentColumnKnowledgeSchema).default([]),
  parameters: z.array(dbEnrichmentParameterKnowledgeSchema).default([]),
  relations: z.array(dbEnrichmentRelationKnowledgeSchema).default([]),
  definitionInsight: dbEnrichmentDefinitionInsightSchema.nullable().optional(),
  definitionHash: z.string().nullable(),
  lastEnrichedRunId: z.number().nullable().optional(),
  staleSince: z.string().nullable().optional(),
  updatedAt: z.string().nullable().optional(),
}).strict();
export type DbEnrichmentKnowledge = z.infer<typeof dbEnrichmentKnowledgeSchema>;

/** One object in the explorer list: no columns, no definition. */
export const dbEnrichmentObjectSummarySchema = z.object({
  objectType: dbEnrichmentObjectTypeSchema,
  objectName: z.string().min(1),
  tablePurpose: z.string().nullable(),
  tableConfidence: z.number().min(0).max(1).nullable(),
  status: dbEnrichmentItemStatusSchema,
  importance: z.number().min(0).max(1).nullable(),
  rowCount: z.number().nullable(),
  childCount: z.number(),
  childDescribedCount: z.number(),
}).strict();
export type DbEnrichmentObjectSummary = z.infer<typeof dbEnrichmentObjectSummarySchema>;

/**
 * #112 Phase 2 — a person's change to one piece of knowledge from the Explorer. `describe` replaces
 * the text (status `human`); `verify` confirms the engine's text as it is (status `verified`). Runs
 * never describe either again.
 */
export const editDbEnrichmentItemInputSchema = z.object({
  dataSourceId: z.string().trim().min(1),
  objectType: dbEnrichmentObjectTypeSchema,
  objectName: z.string().trim().min(1).max(512),
  itemKind: dbEnrichmentItemKindSchema,
  /** Column, parameter or relation name; empty for the object itself. */
  itemName: z.string().max(1024).default(''),
  action: z.enum(['describe', 'verify']),
  description: z.string().trim().max(4000).optional(),
}).strict().refine((input) => input.action !== 'describe' || Boolean(input.description), {
  message: 'A description is required.',
  path: ['description'],
}).refine((input) => (input.itemKind === 'OBJECT') === (input.itemName === ''), {
  message: 'itemName is empty for the object and required for a column, parameter or relation.',
  path: ['itemName'],
});
export type EditDbEnrichmentItemInput = z.input<typeof editDbEnrichmentItemInputSchema>;

/** #112 Phase 2 — describe one object again (a full run scoped to it; human and verified text stay). */
export const rerunDbEnrichmentObjectInputSchema = z.object({
  dataSourceId: z.string().trim().min(1),
  objectType: dbEnrichmentObjectTypeSchema,
  objectName: z.string().trim().min(1).max(512),
  modelId: z.string().trim().min(1).max(200).optional(),
}).strict();
export type RerunDbEnrichmentObjectInput = z.infer<typeof rerunDbEnrichmentObjectInputSchema>;
