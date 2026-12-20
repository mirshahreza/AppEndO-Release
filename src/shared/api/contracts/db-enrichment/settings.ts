import { z } from 'zod';
import type { DbEnrichmentConfidenceBasis } from './knowledge';
import { DEFAULT_DB_ENRICHMENT_EMBEDDING_MODEL_ID, dbEnrichmentEmbeddingModelIdSchema } from './embeddings';

/**
 * #112 — DB Enrichment settings, one set per data source. Nothing the engine weighs or limits is
 * fixed in code: every number, list and switch here has a default and an admin can change it.
 */

export const dbEnrichmentKnowledgeLanguageSchema = z.enum(['en', 'fa', 'ar']);
export type DbEnrichmentKnowledgeLanguage = z.infer<typeof dbEnrichmentKnowledgeLanguageSchema>;

const unit = z.number().min(0).max(1);

const confidenceByBasisSchema = z.object({
  human_authored: unit,
  human_answered: unit,
  existing_comment: unit,
  fk_lookup_sampled: unit,
  value_sampled: unit,
  name_pattern_only: unit,
  template: unit,
  value_inclusion_probe: unit,
  definition_join: unit,
  definition_read: unit,
  query_log_join: unit,
  answer_propagated: unit,
  unresolved: unit,
}).strict() satisfies z.ZodType<Record<DbEnrichmentConfidenceBasis, number>>;

export const dbEnrichmentSettingsSchema = z.object({
  /** Language the engine writes knowledge in; other languages are translated at export. */
  knowledgeLanguage: dbEnrichmentKnowledgeLanguageSchema,
  /** Settings → AI model ids this data source may use; empty = every enabled chat model. */
  allowedModelIds: z.array(z.string().min(1).max(200)).max(50),
  /** Send sampled row values to models. Off: models see only names, types and definitions. */
  sendRowDataToModels: z.boolean(),
  profiling: z.object({
    enabled: z.boolean(),
    /** Rows read from each table for statistics (a bounded sample, never a full scan). */
    sampleRows: z.number().int().min(100).max(1_000_000),
    /** A column with at most this many distinct values keeps its frequent values (enums, codes). */
    maxDistinctValues: z.number().int().min(2).max(500),
    /** Share of sampled values that must match a pattern (email, mobile, …) for the column to get it. */
    patternMatchRatio: unit,
    includeViews: z.boolean(),
  }).strict(),
  harvest: z.object({
    /** Objects introspected at once. */
    concurrency: z.number().int().min(1).max(32),
    /** Case-insensitive regular expressions; a matching object name is out of scope. */
    outOfScopePatterns: z.array(z.string().min(1).max(200)).max(100),
  }).strict(),
  describe: z.object({
    llmConcurrency: z.number().int().min(1).max(16),
    columnBatchSize: z.number().int().min(1).max(100),
    selfConsistencyPasses: z.number().int().min(1).max(5),
    tieBreakConfidenceDiscount: unit,
    crossTableContextMinConfidence: unit,
    meaningAgreementThreshold: unit,
    /** Column name tokens that make a column self-describing (it gets a template description, no model call). */
    selfDescribingNameTokens: z.array(z.string().min(1).max(60)).max(500),
    /** Case-insensitive regular expression on the data type that makes a column self-describing. */
    selfDescribingTypePattern: z.string().max(200),
    /** Describe procedures, functions and triggers from their definitions. */
    describeRoutines: z.boolean(),
    /** Longest definition sent to a model; a longer one is cut and marked truncated. */
    maxDefinitionChars: z.number().int().min(1000).max(200_000),
    /** Confidence multiplier when a description names objects that do not exist. */
    groundingFailureDiscount: unit,
  }).strict(),
  /** #112 Phase 2 — relations the database does not declare. */
  relations: z.object({
    /** Match columns such as customer_id to the single-column key of a table named like customer(s). */
    inferFromNames: z.boolean(),
    /** Read equality joins from view, procedure, function and trigger definitions. */
    inferFromDefinitions: z.boolean(),
    /** Share of sampled values that must exist in the target key for an inferred relation to stand. */
    minInclusionRatio: unit,
    /** Distinct values of the source column checked by the probe. */
    probeDistinctValues: z.number().int().min(10).max(100_000),
    /** #112 Phase 6 — joins the query log saw become inferred relations (only when the log is read). */
    inferFromQueryLog: z.boolean(),
    /** Times a join must have run, over all queries that make it, to count. */
    minQueryLogExecutions: z.number().int().min(1).max(1_000_000),
  }).strict(),
  /** #112 Phase 2 — read-only probe queries: generated SELECTs only, never procedures or functions. */
  probes: z.object({
    enabled: z.boolean(),
    timeoutMs: z.number().int().min(1000).max(300_000),
    concurrency: z.number().int().min(1).max(16),
  }).strict(),
  /**
   * #112 Phase 2 — which model answers. `cheapest-first`: the allowed chat models ordered by their
   * Settings price, the cheapest first; an answer that fails a check goes once to the next model.
   * `single`: one model for the whole run (the chosen one, or the default).
   */
  /** #112 Phase 6 — the database's own query log (Query Store / plan cache, pg_stat_statements, performance_schema). Read only. */
  queryLog: z.object({
    enabled: z.boolean(),
    /** The most executed query shapes kept per run. */
    maxQueries: z.number().int().min(10).max(5000),
    /** Only queries run in the last this many days (where the log records when a query last ran). */
    windowDays: z.number().int().min(1).max(365),
    /** #112 Phase 6c — the most run SELECT shapes a model writes a question for, as verified-query suggestions; 0 = none. */
    suggestQuestions: z.number().int().min(0).max(200),
  }).strict(),
  routing: z.object({
    strategy: z.enum(['cheapest-first', 'single']),
    /** An answer that is not valid (no usable JSON, wrong shape) goes to the next model. */
    upgradeOnInvalid: z.boolean(),
    /** A description that names objects the database does not have goes to the next model. */
    upgradeOnUngrounded: z.boolean(),
    /** Columns the passes disagree on are settled by the next model. */
    upgradeOnDisagreement: z.boolean(),
    /** A definition at least this long starts on the next model. */
    heavyDefinitionChars: z.number().int().min(1000).max(200_000),
  }).strict(),
  /** #112 Phase 2 — the figures the estimate uses before a run has history to learn from. */
  estimate: z.object({
    promptTokensPerCall: z.number().int().min(0).max(100_000),
    inputTokensPerColumn: z.number().int().min(0).max(10_000),
    outputTokensPerColumn: z.number().int().min(0).max(10_000),
    charsPerToken: z.number().min(1).max(10),
    outputTokensPerDefinition: z.number().int().min(0).max(100_000),
    secondsPerModelCall: z.number().min(0.1).max(600),
    /** Columns assumed per table before the first harvest has counted them. */
    columnsPerUnharvestedTable: z.number().int().min(1).max(1000),
    /** Finished runs whose real usage is averaged in place of these figures. */
    historyRuns: z.number().int().min(0).max(50),
  }).strict(),
  /** #112 Phase 2 — default limits of a run; reaching one pauses the run. Empty = no limit. */
  limits: z.object({
    maxTokens: z.number().int().min(1).nullable(),
    maxCost: z.number().min(0).nullable(),
    maxMinutes: z.number().min(1).nullable(),
  }).strict(),
  confidenceByBasis: confidenceByBasisSchema,
  /** #112 Phase 3 — the human review loop. */
  review: z.object({
    /**
     * A column the engine cannot settle gets a question only when its object is at least this
     * important; below it the column is marked for review (low confidence) and nobody is asked.
     */
    questionMinImportance: unit,
    /** An answer about a column also describes the same column of the views and routines built on it. */
    propagateAnswers: z.boolean(),
    /** How many levels of objects built on objects an answer travels. */
    propagationDepth: z.number().int().min(1).max(10),
  }).strict(),
  /** #112 Phase 4 — business domains and the glossary, built at the end of every run that is not scoped to some objects. */
  domains: z.object({
    enabled: z.boolean(),
    /**
     * Name tokens that say what kind of object it is, not what it is about (tbl, vw, sp, …); they
     * are skipped when an object's domain is read from its name.
     */
    ignoredNameTokens: z.array(z.string().min(1).max(60)).max(200),
    /** A first name token shared by at least this share of the objects is a house prefix (base_, app_) and is skipped too. */
    housePrefixShare: unit,
    /** A name group smaller than this joins the domain its relations lead to. */
    minDomainSize: z.number().int().min(1).max(100),
    /** A domain larger than this splits by the next name token where the parts are big enough. */
    maxDomainSize: z.number().int().min(5).max(2000),
    /** Weight of a relation (declared or inferred) between two objects, times its confidence. */
    relationWeight: z.number().min(0).max(10),
    /** Weight of a view, procedure, function or trigger reading or writing an object. */
    dependencyWeight: z.number().min(0).max(10),
    /** A model names and describes each domain and may move objects that do not fit. */
    useModel: z.boolean(),
    /** Most objects of one domain shown to the model, the most important first. */
    objectsPerPrompt: z.number().int().min(5).max(500),
    /** Most glossary terms the model gives for one domain. */
    termsPerDomain: z.number().int().min(0).max(200),
    /** Confidence of a domain or term the engine made. */
    inferredConfidence: unit,
  }).strict(),
  /** #112 Phase 4 — Word, Markdown and HTML exports, and their translation into another language. */
  export: z.object({
    /** Texts sent to the model in one translation request. */
    translationBatchSize: z.number().int().min(1).max(200),
    /** Most characters of text in one translation request. */
    translationBatchChars: z.number().int().min(500).max(100000),
    /** The SQL definition of views, procedures, functions and triggers goes into the exports. */
    includeDefinitions: z.boolean(),
    /** Most tables drawn in one domain's Mermaid diagram, the most important first. */
    diagramMaxTables: z.number().int().min(1).max(500),
  }).strict(),
  /** #112 Phase 5 — the search index the SQL Console finds tables, columns and terms with. */
  index: z.object({
    /** Build the index at the end of every run; off, search falls back to words only. */
    enabled: z.boolean(),
    /** A local multilingual embedding model; changing it rebuilds the index. */
    modelId: dbEnrichmentEmbeddingModelIdSchema,
    /** Texts embedded in one go; bounds memory. */
    batchSize: z.number().int().min(1).max(64),
    /** Longest text embedded for one object, column or term; the rest is cut. */
    maxTextChars: z.number().int().min(100).max(4000),
    /** Weight of the word match in the combined score; the meaning match takes the rest. */
    lexicalWeight: unit,
    /** Hits scoring below this are left out. */
    minScore: unit,
    /** Most hits one search returns when the caller does not say. */
    defaultLimit: z.number().int().min(1).max(200),
  }).strict(),
  /** #112 Phase 5b — how the SQL Console's assistant uses this knowledge. */
  sqlConsole: z.object({
    /** Pick the tables a question is about from the search index (words and meaning) instead of names only. */
    useIndex: z.boolean(),
    /** Up to this many tables and views, every one is shown with its columns and nothing is picked. */
    rankingThreshold: z.number().int().min(10).max(5000),
    /** Above it, how many of the picked tables and views are shown with their columns. */
    objectsWithColumns: z.number().int().min(5).max(500),
    /** Knowledge below this confidence is not shown to the assistant. */
    knowledgeMinConfidence: unit,
    /** Glossary terms matching the question that are shown to the assistant. */
    termsInContext: z.number().int().min(0).max(50),
    /** The assistant may look things up (search, describe a table, sample values, check its SQL) before it answers. */
    tools: z.boolean(),
    /** Most lookups before the answer. */
    maxToolSteps: z.number().int().min(1).max(10),
    /** Most distinct values one sample returns. */
    sampleValuesLimit: z.number().int().min(1).max(200),
    /** Check every suggested statement (parse, names, EXPLAIN) before it reaches the operator. */
    validateSql: z.boolean(),
    /** Times the assistant may fix a statement that failed the check. */
    repairRounds: z.number().int().min(0).max(3),
    /** Verified queries of this data source (approved in the SQL Console) shown as examples, closest first. */
    verifiedExamples: z.number().int().min(0).max(10),
    /** Closeness in meaning (0–1) a verified question needs to count as an example when no word matches. */
    verifiedExampleMinSimilarity: unit,
    /** The assistant may turn a name it cannot read into a DB Enrichment review question. */
    reportAmbiguities: z.boolean(),
  }).strict(),
  importanceWeights: z.object({
    incomingReferences: unit,
    rowCount: unit,
    usage: unit,
    /** How often the query log saw the object used; left out of the sum when the log was not read. */
    queryExecutions: unit,
  }).strict(),
  readiness: z.object({
    usableCoverage: unit,
    usableConfidence: unit,
    completeCoverage: unit,
    completeConfidence: unit,
    /** Objects at or above this importance are critical: an open question on one blocks "complete". */
    criticalImportance: unit,
  }).strict(),
}).strict();
export type DbEnrichmentSettings = z.infer<typeof dbEnrichmentSettingsSchema>;

export const DEFAULT_DB_ENRICHMENT_SETTINGS: DbEnrichmentSettings = {
  knowledgeLanguage: 'en',
  allowedModelIds: [],
  sendRowDataToModels: true,
  profiling: {
    enabled: true,
    sampleRows: 10_000,
    maxDistinctValues: 40,
    patternMatchRatio: 0.8,
    includeViews: false,
  },
  harvest: {
    concurrency: 4,
    outOfScopePatterns: ['^tmp_', '^temp_', '^bak_', '_bak$', '_backup', '_old$', '_archive$', '^zz_', '^test_'],
  },
  describe: {
    llmConcurrency: 3,
    columnBatchSize: 10,
    selfConsistencyPasses: 2,
    tieBreakConfidenceDiscount: 0.9,
    crossTableContextMinConfidence: 0.7,
    meaningAgreementThreshold: 0.3,
    selfDescribingNameTokens: [
      'id', 'name', 'title', 'label', 'description', 'desc', 'date', 'time', 'created', 'updated', 'deleted',
      'at', 'by', 'amount', 'price', 'cost', 'total', 'count', 'quantity', 'qty', 'url', 'link', 'email',
      'phone', 'address', 'active', 'enabled', 'disabled', 'order', 'sort', 'position', 'index',
      'kind', 'value', 'flag', 'is', 'has', 'can', 'should', 'year', 'month', 'day',
      'first', 'last', 'full', 'username', 'password', 'token', 'note', 'notes', 'comment', 'file', 'path',
      'image', 'photo', 'icon', 'color', 'size', 'width', 'height', 'latitude', 'longitude', 'lat', 'lng', 'lon',
    ],
    selfDescribingTypePattern: 'bool|date|time|timestamp',
    describeRoutines: true,
    maxDefinitionChars: 24_000,
    groundingFailureDiscount: 0.5,
  },
  relations: {
    inferFromNames: true,
    inferFromDefinitions: true,
    minInclusionRatio: 0.95,
    probeDistinctValues: 1000,
    inferFromQueryLog: true,
    minQueryLogExecutions: 3,
  },
  probes: {
    enabled: true,
    timeoutMs: 15_000,
    concurrency: 2,
  },
  queryLog: {
    enabled: false,
    maxQueries: 500,
    windowDays: 30,
    suggestQuestions: 20,
  },
  routing: {
    strategy: 'cheapest-first',
    upgradeOnInvalid: true,
    upgradeOnUngrounded: true,
    upgradeOnDisagreement: true,
    heavyDefinitionChars: 12_000,
  },
  estimate: {
    promptTokensPerCall: 900,
    inputTokensPerColumn: 120,
    outputTokensPerColumn: 60,
    charsPerToken: 4,
    outputTokensPerDefinition: 700,
    secondsPerModelCall: 8,
    columnsPerUnharvestedTable: 12,
    historyRuns: 5,
  },
  limits: {
    maxTokens: null,
    maxCost: null,
    maxMinutes: null,
  },
  confidenceByBasis: {
    human_authored: 1,
    human_answered: 1,
    existing_comment: 0.85,
    fk_lookup_sampled: 0.9,
    value_sampled: 0.7,
    name_pattern_only: 0.4,
    template: 0.5,
    value_inclusion_probe: 0.85,
    definition_join: 0.8,
    definition_read: 0.75,
    query_log_join: 0.8,
    answer_propagated: 0.8,
    unresolved: 0,
  },
  review: {
    questionMinImportance: 0.05,
    propagateAnswers: true,
    propagationDepth: 3,
  },
  domains: {
    enabled: true,
    ignoredNameTokens: [
      'tbl', 'tb', 't', 'vw', 'v', 'view', 'sp', 'usp', 'proc', 'fn', 'func', 'ufn', 'tr', 'trg', 'tg', 'dbo',
      'lk', 'lkp', 'lookup', 'ref', 'map', 'x', 'tmp',
      'get', 'set', 'add', 'ins', 'insert', 'upd', 'update', 'del', 'delete', 'sel', 'select', 'list', 'find',
      'search', 'save', 'load', 'sync', 'calc', 'calculate', 'check', 'create', 'do', 'run', 'by', 'all',
    ],
    housePrefixShare: 0.5,
    minDomainSize: 3,
    maxDomainSize: 60,
    relationWeight: 1,
    dependencyWeight: 0.5,
    useModel: true,
    objectsPerPrompt: 40,
    termsPerDomain: 20,
    inferredConfidence: 0.6,
  },
  export: {
    translationBatchSize: 40,
    translationBatchChars: 12000,
    includeDefinitions: true,
    diagramMaxTables: 40,
  },
  index: {
    enabled: true,
    modelId: DEFAULT_DB_ENRICHMENT_EMBEDDING_MODEL_ID,
    batchSize: 16,
    maxTextChars: 1000,
    lexicalWeight: 0.4,
    minScore: 0.15,
    defaultLimit: 20,
  },
  sqlConsole: {
    useIndex: true,
    rankingThreshold: 200,
    objectsWithColumns: 80,
    knowledgeMinConfidence: 0.7,
    termsInContext: 8,
    tools: true,
    maxToolSteps: 4,
    sampleValuesLimit: 20,
    validateSql: true,
    repairRounds: 1,
    verifiedExamples: 3,
    verifiedExampleMinSimilarity: 0.85,
    reportAmbiguities: true,
  },
  importanceWeights: {
    incomingReferences: 0.4,
    rowCount: 0.3,
    usage: 0.3,
    queryExecutions: 0.3,
  },
  readiness: {
    usableCoverage: 0.6,
    usableConfidence: 0.5,
    completeCoverage: 0.95,
    completeConfidence: 0.8,
    criticalImportance: 0.7,
  },
};

/** Fills what a stored (possibly older, partial) settings object leaves out with the defaults, then validates. */
export const resolveDbEnrichmentSettings = (stored: unknown): DbEnrichmentSettings => {
  const source = stored && typeof stored === 'object' ? stored as Record<string, unknown> : {};
  const section = <K extends keyof DbEnrichmentSettings>(key: K): DbEnrichmentSettings[K] => {
    const defaults = DEFAULT_DB_ENRICHMENT_SETTINGS[key];
    const value = source[key];
    if (defaults && typeof defaults === 'object' && !Array.isArray(defaults)) {
      return { ...defaults, ...(value && typeof value === 'object' && !Array.isArray(value) ? value : {}) } as DbEnrichmentSettings[K];
    }
    return (value === undefined ? defaults : value) as DbEnrichmentSettings[K];
  };
  const merged = {
    knowledgeLanguage: section('knowledgeLanguage'),
    allowedModelIds: section('allowedModelIds'),
    sendRowDataToModels: section('sendRowDataToModels'),
    profiling: section('profiling'),
    harvest: section('harvest'),
    describe: section('describe'),
    relations: section('relations'),
    probes: section('probes'),
    routing: section('routing'),
    estimate: section('estimate'),
    limits: section('limits'),
    confidenceByBasis: section('confidenceByBasis'),
    review: section('review'),
    domains: section('domains'),
    export: section('export'),
    index: section('index'),
    sqlConsole: section('sqlConsole'),
    queryLog: section('queryLog'),
    importanceWeights: section('importanceWeights'),
    readiness: section('readiness'),
  };
  const parsed = dbEnrichmentSettingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : DEFAULT_DB_ENRICHMENT_SETTINGS;
};
