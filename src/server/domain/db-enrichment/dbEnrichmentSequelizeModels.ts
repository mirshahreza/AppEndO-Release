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
  status: string;
  jobId: string | null;
  modelId: string | null;
  tablesTotal: number;
  tablesProcessed: number;
  columnsResolved: number;
  columnsAmbiguous: number;
  questionsCreated: number;
  overallConfidence: number | null;
  progressLogJson: string | null;
  errorMessage: string | null;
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

export type DbEnrichmentKnowledgeAttributes = {
  id: string;
  dataSourceId: string;
  objectType: string;
  objectName: string;
  tablePurpose: string | null;
  tableConfidence: number | null;
  columnsJson: string;
  relationsJson: string;
  sourceOfTruth: string;
  lastEnrichedRunId: string | null;
  staleSince: Date | null;
  createdAt: Date | null;
  updatedAt: Date | null;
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
    status: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'pending' },
    jobId: { type: DataTypes.BIGINT, allowNull: true, field: 'job_id' },
    modelId: { type: DataTypes.STRING(1000), allowNull: true, field: 'model_id' },
    tablesTotal: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'tables_total' },
    tablesProcessed: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'tables_processed' },
    columnsResolved: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'columns_resolved' },
    columnsAmbiguous: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'columns_ambiguous' },
    questionsCreated: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'questions_created' },
    overallConfidence: { type: DataTypes.FLOAT, allowNull: true, field: 'overall_confidence' },
    progressLogJson: { type: DataTypes.TEXT, allowNull: true, field: 'progress_log_json' },
    errorMessage: { type: DataTypes.TEXT, allowNull: true, field: 'error_message' },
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

export const getDbEnrichmentKnowledgeModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<DbEnrichmentKnowledgeAttributes>> =>
  defineControlPlaneTableModel<Row<DbEnrichmentKnowledgeAttributes>>(
    sequelize,
    'DbEnrichmentKnowledge',
    'base_db_enrichment_knowledge',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
      dataSourceId: { type: DataTypes.STRING(1000), allowNull: false, field: 'data_source_id' },
      objectType: { type: DataTypes.STRING(1000), allowNull: false, field: 'object_type' },
      objectName: { type: DataTypes.STRING(1000), allowNull: false, field: 'object_name' },
      tablePurpose: { type: DataTypes.TEXT, allowNull: true, field: 'table_purpose' },
      tableConfidence: { type: DataTypes.FLOAT, allowNull: true, field: 'table_confidence' },
      columnsJson: { type: DataTypes.TEXT, allowNull: false, defaultValue: '[]', field: 'columns_json' },
      relationsJson: { type: DataTypes.TEXT, allowNull: false, defaultValue: '[]', field: 'relations_json' },
      sourceOfTruth: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'INFERRED', field: 'source_of_truth' },
      lastEnrichedRunId: { type: DataTypes.BIGINT, allowNull: true, field: 'last_enriched_run_id' },
      staleSince: { type: DataTypes.DATE, allowNull: true, field: 'stale_since' },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
    },
  );
