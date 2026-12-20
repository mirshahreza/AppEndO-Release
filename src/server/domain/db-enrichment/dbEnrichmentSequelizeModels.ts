import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';

/**
 * DB enrichment tables. Listed in CONTROL_PLANE_TABLE_MODELS (init creates missing tables); never synced.
 */

export type DbEnrichmentRunAttributes = {
  id: string;
  dataSourceId: string;
  scope: string;
  scopeTablesJson: string | null;
  mode: string;
  status: string;
  stage: string | null;
  jobId: string | null;
  modelId: string | null;
  tablesTotal: number;
  tablesProcessed: number;
  columnsResolved: number;
  columnsAmbiguous: number;
  questionsCreated: number;
  overallConfidence: number | null;
  resourceStatusJson: string | null;
  progressLogJson: string | null;
  errorMessage: string | null;
  /** #112 Phase 2 — limits, pause reason and the paused run this one continues (JSON). */
  optionsJson: string | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date | null;
  createdBy: string | null;
  updatedAt: Date | null;
};

export type DbEnrichmentQuestionAttributes = {
  id: string;
  dataSourceId: string;
  runId: string | null;
  objectType: string;
  objectName: string;
  columnName: string | null;
  kind: string;
  question: string;
  reasonJson: string;
  candidatesJson: string | null;
  status: string;
  answer: string | null;
  answeredBy: string | null;
  answeredAt: Date | null;
  createdAt: Date | null;
  updatedAt: Date | null;
};

/** #112 — one knowledge row: an object, or one of its columns, parameters or relations. */
export type DbEnrichmentItemAttributes = {
  id: string;
  dataSourceId: string;
  itemKind: string;
  objectType: string;
  objectName: string;
  itemName: string;
  description: string | null;
  detailsJson: string | null;
  evidenceJson: string | null;
  confidence: number | null;
  confidenceBasis: string | null;
  status: string;
  importance: number | null;
  definitionHash: string | null;
  staleSince: Date | null;
  lastRunId: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
  updatedBy: string | null;
};

/** #112 — DB Enrichment settings of one data source (JSON; defaults fill what is missing). */
export type DbEnrichmentSettingsAttributes = {
  id: string;
  dataSourceId: string;
  settingsJson: string;
  updatedAt: Date | null;
  updatedBy: string | null;
};

/** #112 Phase 4 — one business domain of a data source: its name, description and member objects. */
export type DbEnrichmentDomainAttributes = {
  id: string;
  dataSourceId: string;
  domainKey: string;
  name: string;
  description: string | null;
  membersJson: string;
  membersHash: string | null;
  cohesion: number | null;
  confidence: number | null;
  status: string;
  lastRunId: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
  updatedBy: string | null;
};

/** #112 Phase 4 — one glossary term of a data source: its meaning, other words for it and where it lives. */
export type DbEnrichmentTermAttributes = {
  id: string;
  dataSourceId: string;
  termKey: string;
  term: string;
  definition: string;
  synonymsJson: string | null;
  domainKeysJson: string | null;
  refsJson: string | null;
  confidence: number | null;
  status: string;
  lastRunId: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
  updatedBy: string | null;
};

/**
 * #112 Phase 4 — one stored translation of an export text: the same text in the same language is
 * translated once, whichever data source it comes from.
 */
export type DbEnrichmentTranslationAttributes = {
  id: string;
  language: string;
  sourceHash: string;
  sourceText: string;
  translatedText: string;
  modelId: string | null;
  createdAt: Date | null;
};

type Row<T extends object> = Model<T, Partial<T>> & T;

export const getDbEnrichmentRunModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<DbEnrichmentRunAttributes>> =>
  defineControlPlaneTableModel<Row<DbEnrichmentRunAttributes>>(sequelize, 'DbEnrichmentRun', 'base_db_enrichment_runs', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    dataSourceId: { type: DataTypes.STRING(1000), allowNull: false, field: 'data_source_id' },
    scope: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'FULL' },
    scopeTablesJson: { type: DataTypes.TEXT, allowNull: true, field: 'scope_tables_json' },
    mode: { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'incremental' },
    status: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'pending' },
    stage: { type: DataTypes.STRING(32), allowNull: true },
    jobId: { type: DataTypes.BIGINT, allowNull: true, field: 'job_id' },
    modelId: { type: DataTypes.STRING(1000), allowNull: true, field: 'model_id' },
    tablesTotal: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'tables_total' },
    tablesProcessed: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'tables_processed' },
    columnsResolved: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'columns_resolved' },
    columnsAmbiguous: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'columns_ambiguous' },
    questionsCreated: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'questions_created' },
    overallConfidence: { type: DataTypes.FLOAT, allowNull: true, field: 'overall_confidence' },
    resourceStatusJson: { type: DataTypes.TEXT, allowNull: true, field: 'resource_status_json' },
    progressLogJson: { type: DataTypes.TEXT, allowNull: true, field: 'progress_log_json' },
    errorMessage: { type: DataTypes.TEXT, allowNull: true, field: 'error_message' },
    optionsJson: { type: DataTypes.TEXT, allowNull: true, field: 'options_json' },
    startedAt: { type: DataTypes.DATE, allowNull: true, field: 'started_at' },
    finishedAt: { type: DataTypes.DATE, allowNull: true, field: 'finished_at' },
    createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
    createdBy: { type: DataTypes.BIGINT, allowNull: true, field: 'created_by' },
    updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
  });

export const getDbEnrichmentQuestionModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<DbEnrichmentQuestionAttributes>> =>
  defineControlPlaneTableModel<Row<DbEnrichmentQuestionAttributes>>(
    sequelize,
    'DbEnrichmentQuestion',
    'base_db_enrichment_questions',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
      dataSourceId: { type: DataTypes.STRING(1000), allowNull: false, field: 'data_source_id' },
      runId: { type: DataTypes.BIGINT, allowNull: true, field: 'run_id' },
      objectType: { type: DataTypes.STRING(1000), allowNull: false, field: 'object_type' },
      objectName: { type: DataTypes.STRING(1000), allowNull: false, field: 'object_name' },
      columnName: { type: DataTypes.STRING(1000), allowNull: true, field: 'column_name' },
      kind: { type: DataTypes.STRING(1000), allowNull: false },
      question: { type: DataTypes.TEXT, allowNull: false },
      reasonJson: { type: DataTypes.TEXT, allowNull: false, field: 'reason_json' },
      candidatesJson: { type: DataTypes.TEXT, allowNull: true, field: 'candidates_json' },
      status: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'open' },
      answer: { type: DataTypes.TEXT, allowNull: true },
      answeredBy: { type: DataTypes.BIGINT, allowNull: true, field: 'answered_by' },
      answeredAt: { type: DataTypes.DATE, allowNull: true, field: 'answered_at' },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
    },
  );

export const getDbEnrichmentItemModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<DbEnrichmentItemAttributes>> =>
  defineControlPlaneTableModel<Row<DbEnrichmentItemAttributes>>(
    sequelize,
    'DbEnrichmentItem',
    'base_db_enrichment_items',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
      dataSourceId: { type: DataTypes.STRING(200), allowNull: false, field: 'data_source_id' },
      itemKind: { type: DataTypes.STRING(16), allowNull: false, field: 'item_kind' },
      objectType: { type: DataTypes.STRING(16), allowNull: false, field: 'object_type' },
      objectName: { type: DataTypes.STRING(256), allowNull: false, field: 'object_name' },
      itemName: { type: DataTypes.STRING(256), allowNull: false, defaultValue: '', field: 'item_name' },
      description: { type: DataTypes.TEXT, allowNull: true },
      detailsJson: { type: DataTypes.TEXT, allowNull: true, field: 'details_json' },
      evidenceJson: { type: DataTypes.TEXT, allowNull: true, field: 'evidence_json' },
      confidence: { type: DataTypes.FLOAT, allowNull: true },
      confidenceBasis: { type: DataTypes.STRING(32), allowNull: true, field: 'confidence_basis' },
      status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'pending' },
      importance: { type: DataTypes.FLOAT, allowNull: true },
      definitionHash: { type: DataTypes.STRING(64), allowNull: true, field: 'definition_hash' },
      staleSince: { type: DataTypes.DATE, allowNull: true, field: 'stale_since' },
      lastRunId: { type: DataTypes.BIGINT, allowNull: true, field: 'last_run_id' },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
      updatedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by' },
    },
  );

export const getDbEnrichmentSettingsModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<DbEnrichmentSettingsAttributes>> =>
  defineControlPlaneTableModel<Row<DbEnrichmentSettingsAttributes>>(
    sequelize,
    'DbEnrichmentSettings',
    'base_db_enrichment_settings',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
      dataSourceId: { type: DataTypes.STRING(200), allowNull: false, field: 'data_source_id' },
      settingsJson: { type: DataTypes.TEXT, allowNull: false, defaultValue: '{}', field: 'settings_json' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
      updatedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by' },
    },
  );

export const getDbEnrichmentDomainModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<DbEnrichmentDomainAttributes>> =>
  defineControlPlaneTableModel<Row<DbEnrichmentDomainAttributes>>(
    sequelize,
    'DbEnrichmentDomain',
    'base_db_enrichment_domains',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
      dataSourceId: { type: DataTypes.STRING(200), allowNull: false, field: 'data_source_id' },
      domainKey: { type: DataTypes.STRING(120), allowNull: false, field: 'domain_key' },
      name: { type: DataTypes.STRING(200), allowNull: false },
      description: { type: DataTypes.TEXT, allowNull: true },
      membersJson: { type: DataTypes.TEXT, allowNull: false, defaultValue: '[]', field: 'members_json' },
      membersHash: { type: DataTypes.STRING(64), allowNull: true, field: 'members_hash' },
      cohesion: { type: DataTypes.FLOAT, allowNull: true },
      confidence: { type: DataTypes.FLOAT, allowNull: true },
      status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'inferred' },
      lastRunId: { type: DataTypes.BIGINT, allowNull: true, field: 'last_run_id' },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
      updatedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by' },
    },
  );

export const getDbEnrichmentTermModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<DbEnrichmentTermAttributes>> =>
  defineControlPlaneTableModel<Row<DbEnrichmentTermAttributes>>(
    sequelize,
    'DbEnrichmentTerm',
    'base_db_enrichment_terms',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
      dataSourceId: { type: DataTypes.STRING(200), allowNull: false, field: 'data_source_id' },
      termKey: { type: DataTypes.STRING(200), allowNull: false, field: 'term_key' },
      term: { type: DataTypes.STRING(200), allowNull: false },
      definition: { type: DataTypes.TEXT, allowNull: false },
      synonymsJson: { type: DataTypes.TEXT, allowNull: true, field: 'synonyms_json' },
      domainKeysJson: { type: DataTypes.TEXT, allowNull: true, field: 'domain_keys_json' },
      refsJson: { type: DataTypes.TEXT, allowNull: true, field: 'refs_json' },
      confidence: { type: DataTypes.FLOAT, allowNull: true },
      status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'inferred' },
      lastRunId: { type: DataTypes.BIGINT, allowNull: true, field: 'last_run_id' },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
      updatedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by' },
    },
  );

export const getDbEnrichmentTranslationModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<DbEnrichmentTranslationAttributes>> =>
  defineControlPlaneTableModel<Row<DbEnrichmentTranslationAttributes>>(
    sequelize,
    'DbEnrichmentTranslation',
    'base_db_enrichment_translations',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
      language: { type: DataTypes.STRING(8), allowNull: false },
      sourceHash: { type: DataTypes.STRING(64), allowNull: false, field: 'source_hash' },
      sourceText: { type: DataTypes.TEXT, allowNull: false, field: 'source_text' },
      translatedText: { type: DataTypes.TEXT, allowNull: false, field: 'translated_text' },
      modelId: { type: DataTypes.STRING(200), allowNull: true, field: 'model_id' },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
    },
  );

/** #112 Phase 5 — one indexed text (object, column or glossary term) with its embedding from one local model. */
export type DbEnrichmentEmbeddingAttributes = {
  id: number | bigint;
  dataSourceId: string;
  modelId: string;
  docKey: string;
  docHash: string;
  kind: string;
  objectType: string | null;
  objectName: string | null;
  columnName: string | null;
  term: string | null;
  text: string;
  textHash: string;
  /** Float32 vector, little-endian, base64. */
  vector: string;
  updatedAt?: Date | null;
};

export const getDbEnrichmentEmbeddingModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<DbEnrichmentEmbeddingAttributes>> =>
  defineControlPlaneTableModel<Row<DbEnrichmentEmbeddingAttributes>>(
    sequelize,
    'DbEnrichmentEmbedding',
    'base_db_enrichment_embeddings',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
      dataSourceId: { type: DataTypes.STRING(200), allowNull: false, field: 'data_source_id' },
      modelId: { type: DataTypes.STRING(120), allowNull: false, field: 'model_id' },
      docKey: { type: DataTypes.STRING(1000), allowNull: false, field: 'doc_key' },
      docHash: { type: DataTypes.STRING(64), allowNull: false, field: 'doc_hash' },
      kind: { type: DataTypes.STRING(16), allowNull: false },
      objectType: { type: DataTypes.STRING(16), allowNull: true, field: 'object_type' },
      objectName: { type: DataTypes.STRING(400), allowNull: true, field: 'object_name' },
      columnName: { type: DataTypes.STRING(400), allowNull: true, field: 'column_name' },
      term: { type: DataTypes.STRING(200), allowNull: true },
      text: { type: DataTypes.TEXT, allowNull: false },
      textHash: { type: DataTypes.STRING(64), allowNull: false, field: 'text_hash' },
      vector: { type: DataTypes.TEXT, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
    },
  );

/**
 * #112 Phase 6 — one query shape from the data source's own query log, with every literal replaced by
 * `?`: how often and how long it ran, and the tables and joins it uses. Refilled by each run.
 */
export type DbEnrichmentQueryPatternAttributes = {
  id: number | bigint;
  dataSourceId: string;
  queryHash: string;
  queryText: string;
  statementKind: string;
  executions: number;
  avgDurationMs: number | null;
  lastExecutedAt: Date | null;
  /** JSON array of table names. */
  tablesJson: string;
  /** JSON array of `{ leftTable, leftColumn, rightTable, rightColumn }`. */
  joinsJson: string;
  logSource: string;
  runId: number | null;
  updatedAt?: Date | null;
};

export const getDbEnrichmentQueryPatternModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<DbEnrichmentQueryPatternAttributes>> =>
  defineControlPlaneTableModel<Row<DbEnrichmentQueryPatternAttributes>>(
    sequelize,
    'DbEnrichmentQueryPattern',
    'base_db_enrichment_query_patterns',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
      dataSourceId: { type: DataTypes.STRING(200), allowNull: false, field: 'data_source_id' },
      queryHash: { type: DataTypes.STRING(64), allowNull: false, field: 'query_hash' },
      queryText: { type: DataTypes.TEXT, allowNull: false, field: 'query_text' },
      statementKind: { type: DataTypes.STRING(16), allowNull: false, field: 'statement_kind' },
      executions: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
      avgDurationMs: { type: DataTypes.FLOAT, allowNull: true, field: 'avg_duration_ms' },
      lastExecutedAt: { type: DataTypes.DATE, allowNull: true, field: 'last_executed_at' },
      tablesJson: { type: DataTypes.TEXT, allowNull: false, field: 'tables_json' },
      joinsJson: { type: DataTypes.TEXT, allowNull: false, field: 'joins_json' },
      logSource: { type: DataTypes.STRING(32), allowNull: false, field: 'log_source' },
      runId: { type: DataTypes.BIGINT, allowNull: true, field: 'run_id' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
    },
  );

/**
 * #112 Phase 6c — a verified-query suggestion: a question a model wrote for a query shape from the
 * log. Kept after approval or rejection so the same shape is not suggested again.
 */
export type DbEnrichmentQuerySuggestionAttributes = {
  id: number | bigint;
  dataSourceId: string;
  queryHash: string;
  queryText: string;
  questionText: string;
  executions: number;
  status: string;
  verifiedQueryId: number | null;
  runId: number | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
  updatedBy?: number | null;
};

export const getDbEnrichmentQuerySuggestionModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<DbEnrichmentQuerySuggestionAttributes>> =>
  defineControlPlaneTableModel<Row<DbEnrichmentQuerySuggestionAttributes>>(
    sequelize,
    'DbEnrichmentQuerySuggestion',
    'base_db_enrichment_query_suggestions',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
      dataSourceId: { type: DataTypes.STRING(200), allowNull: false, field: 'data_source_id' },
      queryHash: { type: DataTypes.STRING(64), allowNull: false, field: 'query_hash' },
      queryText: { type: DataTypes.TEXT, allowNull: false, field: 'query_text' },
      questionText: { type: DataTypes.STRING(2000), allowNull: false, field: 'question_text' },
      executions: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
      status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'pending' },
      verifiedQueryId: { type: DataTypes.BIGINT, allowNull: true, field: 'verified_query_id' },
      runId: { type: DataTypes.BIGINT, allowNull: true, field: 'run_id' },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, field: 'updated_at' },
      updatedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by' },
    },
  );
