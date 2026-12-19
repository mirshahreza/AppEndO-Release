import { fn, col } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { updateOrCreateRow } from '../../db/controlPlaneTableModel';
import { fromDbDate, fromDbId, fromDbIdOrNull, toDbBigint, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import {
  getDbEnrichmentKnowledgeModel,
  getDbEnrichmentQuestionModel,
  getDbEnrichmentRunModel,
  type DbEnrichmentKnowledgeAttributes,
  type DbEnrichmentQuestionAttributes,
  type DbEnrichmentRunAttributes,
} from './dbEnrichmentSequelizeModels';
import type {
  DbEnrichmentColumnKnowledge,
  DbEnrichmentKnowledge,
  DbEnrichmentProgressLogEntry,
  DbEnrichmentQuestion,
  DbEnrichmentQuestionKind,
  DbEnrichmentQuestionStatus,
  DbEnrichmentRelationKnowledge,
  DbEnrichmentRun,
  DbEnrichmentRunStatus,
  DbEnrichmentScope,
  DbEnrichmentSourceOfTruth,
} from '../../../shared/api/contracts/db-enrichment';
import { DB_ENRICHMENT_CONFIDENCE_BY_BASIS } from '../../../shared/api/contracts/db-enrichment';

const toIsoString = (value: unknown): string | null => fromDbDate(value)?.toISOString() ?? null;

const parseJsonArray = <T>(raw: string | null | undefined): T[] => {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as T[] : [];
  } catch {
    return [];
  }
};

type RunRow = Omit<DbEnrichmentRunAttributes, 'scopeTablesJson' | 'createdBy' | 'updatedAt'>;

const MAX_PROGRESS_LOG_ENTRIES = 2000;

const RUN_LIST_ATTRIBUTES = [
  'id',
  'dataSourceId',
  'scope',
  'status',
  'jobId',
  'modelId',
  'tablesTotal',
  'tablesProcessed',
  'columnsResolved',
  'columnsAmbiguous',
  'questionsCreated',
  'overallConfidence',
  'errorMessage',
  'startedAt',
  'finishedAt',
  'createdAt',
] as const;

const mapRun = (row: RunRow): DbEnrichmentRun => ({
  id: fromDbId(row.id),
  dataSourceId: row.dataSourceId,
  scope: row.scope as DbEnrichmentScope,
  status: row.status as DbEnrichmentRunStatus,
  jobId: fromDbIdOrNull(row.jobId),
  modelId: row.modelId,
  tablesTotal: Number(row.tablesTotal),
  tablesProcessed: Number(row.tablesProcessed),
  columnsResolved: Number(row.columnsResolved),
  columnsAmbiguous: Number(row.columnsAmbiguous),
  questionsCreated: Number(row.questionsCreated),
  overallConfidence: row.overallConfidence == null ? null : Number(row.overallConfidence),
  progressLog: parseJsonArray<DbEnrichmentProgressLogEntry>(row.progressLogJson),
  errorMessage: row.errorMessage,
  startedAt: toIsoString(row.startedAt),
  finishedAt: toIsoString(row.finishedAt),
  createdAt: toIsoString(row.createdAt),
});

export const createRun = async (input: {
  dataSourceId: string;
  scope: DbEnrichmentScope;
  tables?: string[];
  modelId?: string;
  tablesTotal: number;
  createdBy?: number | null;
}): Promise<number> => {
  const row = await getDbEnrichmentRunModel().create({
    dataSourceId: input.dataSourceId,
    scope: input.scope,
    scopeTablesJson: input.tables ? JSON.stringify(input.tables) : null,
    status: 'pending',
    modelId: input.modelId ?? null,
    tablesTotal: input.tablesTotal,
    createdBy: toDbBigintOrNull(input.createdBy),
  });
  return fromDbId(row.get('id'));
};

const updateRun = async (runId: number, values: Partial<DbEnrichmentRunAttributes>): Promise<void> => {
  await getDbEnrichmentRunModel().update(values, { where: { id: toDbBigint(runId) } });
};

export const attachJobToRun = async (runId: number, jobId: number): Promise<void> => {
  await updateRun(runId, { jobId: toDbBigint(jobId) });
};

export const startRun = async (runId: number, modelId?: string): Promise<void> => {
  await updateRun(runId, {
    status: 'running',
    startedAt: new Date(),
    updatedAt: new Date(),
    ...(modelId ? { modelId } : {}),
  });
};

export const appendRunLog = async (runId: number, message: string): Promise<void> => {
  const row = await getDbEnrichmentRunModel().findOne({
    attributes: ['progressLogJson'],
    where: { id: toDbBigint(runId) },
    raw: true,
  });
  const log = parseJsonArray<DbEnrichmentProgressLogEntry>(row?.progressLogJson);
  log.push({ at: new Date().toISOString(), message });
  const trimmed = log.length > MAX_PROGRESS_LOG_ENTRIES ? log.slice(-MAX_PROGRESS_LOG_ENTRIES) : log;
  await updateRun(runId, { progressLogJson: JSON.stringify(trimmed), updatedAt: new Date() });
};

export const updateRunProgress = async (runId: number, patch: {
  tablesProcessed?: number;
  columnsResolved?: number;
  columnsAmbiguous?: number;
  questionsCreated?: number;
}): Promise<void> => {
  await updateRun(runId, { ...patch, updatedAt: new Date() });
};

export const completeRun = async (runId: number, overallConfidence: number | null): Promise<void> => {
  await updateRun(runId, {
    status: 'completed',
    overallConfidence,
    finishedAt: new Date(),
    updatedAt: new Date(),
  });
};

export const failRun = async (runId: number, errorMessage: string): Promise<void> => {
  await updateRun(runId, {
    status: 'failed',
    errorMessage: errorMessage.slice(0, 4000),
    finishedAt: new Date(),
    updatedAt: new Date(),
  });
};

const getRun = async (runId: number): Promise<DbEnrichmentRun | undefined> => {
  const row = await getDbEnrichmentRunModel().findOne({ where: { id: toDbBigint(runId) }, raw: true });
  return row ? mapRun(row) : undefined;
};

export const listRunsForDataSource = async (dataSourceId: string, limit = 20): Promise<DbEnrichmentRun[]> => {
  const runs = getDbEnrichmentRunModel();
  const rows = await runs.findAll({
    attributes: [...RUN_LIST_ATTRIBUTES],
    where: { dataSourceId },
    order: [['createdAt', 'DESC']],
    limit,
    raw: true,
  });
  const latest = rows[0];
  const includeLiveLog = Boolean(
    latest && (latest.status === 'pending' || latest.status === 'running'),
  );
  let liveLog: string | null = null;
  if (includeLiveLog && latest) {
    const logRow = await runs.findOne({
      attributes: ['progressLogJson'],
      where: { id: latest.id },
      raw: true,
    });
    liveLog = logRow?.progressLogJson ?? null;
  }
  return rows.map((row, index) => mapRun({
    ...row,
    progressLogJson: index === 0 && includeLiveLog ? liveLog : null,
  }));
};

const mapRunWithoutLog = (row: Omit<RunRow, 'progressLogJson'>): DbEnrichmentRun => (
  mapRun({ ...row, progressLogJson: null })
);

const getLatestCompletedRun = async (dataSourceId: string): Promise<DbEnrichmentRun | undefined> => {
  const row = await getDbEnrichmentRunModel().findOne({
    attributes: [...RUN_LIST_ATTRIBUTES],
    where: { dataSourceId, status: 'completed' },
    order: [['finishedAt', 'DESC']],
    raw: true,
  });
  return row ? mapRunWithoutLog(row) : undefined;
};

export const getLatestStatsRun = async (dataSourceId: string): Promise<DbEnrichmentRun | undefined> => {
  const completed = await getLatestCompletedRun(dataSourceId);
  if (completed) {
    return completed;
  }
  const latest = await getDbEnrichmentRunModel().findOne({
    attributes: [...RUN_LIST_ATTRIBUTES],
    where: { dataSourceId },
    order: [['createdAt', 'DESC']],
    raw: true,
  });
  return latest ? mapRunWithoutLog(latest) : undefined;
};

type DbEnrichmentKnowledgeStats = {
  tablesEnriched: number;
  avgTableConfidence: number | null;
  latestUpdatedAt: string | null;
};

export const getKnowledgeStatsForDataSource = async (
  dataSourceId: string,
): Promise<DbEnrichmentKnowledgeStats> => {
  const [stats] = await getDbEnrichmentKnowledgeModel().findAll({
    attributes: [
      [fn('COUNT', col('id')), 'tablesEnriched'],
      [fn('AVG', col('table_confidence')), 'avgTableConfidence'],
      [fn('MAX', col('updated_at')), 'latestUpdatedAt'],
    ],
    where: { dataSourceId },
    raw: true,
  }) as unknown as Array<{ tablesEnriched: unknown; avgTableConfidence: unknown; latestUpdatedAt: unknown }>;
  const avg = stats?.avgTableConfidence;
  return {
    tablesEnriched: Number(stats?.tablesEnriched ?? 0),
    avgTableConfidence: avg == null ? null : Number(avg),
    latestUpdatedAt: toIsoString(stats?.latestUpdatedAt),
  };
};

const mapKnowledge = (row: DbEnrichmentKnowledgeAttributes): DbEnrichmentKnowledge => ({
  dataSourceId: row.dataSourceId,
  objectType: row.objectType as 'TABLE' | 'VIEW',
  objectName: row.objectName,
  tablePurpose: row.tablePurpose,
  tableConfidence: row.tableConfidence == null ? null : Number(row.tableConfidence),
  columns: parseJsonArray<DbEnrichmentColumnKnowledge>(row.columnsJson),
  relations: parseJsonArray<DbEnrichmentRelationKnowledge>(row.relationsJson),
  sourceOfTruth: row.sourceOfTruth as DbEnrichmentSourceOfTruth,
  lastEnrichedRunId: fromDbIdOrNull(row.lastEnrichedRunId),
  staleSince: toIsoString(row.staleSince),
  updatedAt: toIsoString(row.updatedAt),
});

export const upsertKnowledge = async (input: {
  dataSourceId: string;
  objectType: 'TABLE' | 'VIEW';
  objectName: string;
  tablePurpose?: string | null;
  tableConfidence?: number | null;
  columns: DbEnrichmentColumnKnowledge[];
  relations: DbEnrichmentRelationKnowledge[];
  sourceOfTruth: DbEnrichmentSourceOfTruth;
  lastEnrichedRunId?: number | null;
}): Promise<void> => {
  const key = {
    dataSourceId: input.dataSourceId,
    objectType: input.objectType,
    objectName: input.objectName,
  };
  const data = {
    tablePurpose: input.tablePurpose ?? null,
    tableConfidence: input.tableConfidence ?? null,
    columnsJson: JSON.stringify(input.columns),
    relationsJson: JSON.stringify(input.relations),
    sourceOfTruth: input.sourceOfTruth,
    lastEnrichedRunId: toDbBigintOrNull(input.lastEnrichedRunId),
    staleSince: null,
    updatedAt: new Date(),
  };
  await getControlPlaneSequelize().transaction(async (transaction) => {
    await updateOrCreateRow(getDbEnrichmentKnowledgeModel(), key, data, data, transaction);
  });
};

export const getKnowledgeForObject = async (
  dataSourceId: string,
  objectType: 'TABLE' | 'VIEW',
  objectName: string,
): Promise<DbEnrichmentKnowledge | undefined> => {
  const row = await getDbEnrichmentKnowledgeModel().findOne({
    where: { dataSourceId, objectType, objectName },
    raw: true,
  });
  return row ? mapKnowledge(row) : undefined;
};

export const listKnowledgeForDataSource = async (dataSourceId: string): Promise<DbEnrichmentKnowledge[]> => {
  const rows = await getDbEnrichmentKnowledgeModel().findAll({ where: { dataSourceId }, raw: true });
  return rows.map(mapKnowledge);
};

/** Patches one column's knowledge entry after a human answers a question, without waiting for the next full run. */
const patchColumnKnowledgeFromAnswer = async (input: {
  dataSourceId: string;
  objectType: 'TABLE' | 'VIEW';
  objectName: string;
  columnName: string | null;
  answer: string;
}): Promise<void> => {
  const existing = await getKnowledgeForObject(input.dataSourceId, input.objectType, input.objectName);
  const confidence = DB_ENRICHMENT_CONFIDENCE_BY_BASIS.human_answered;

  if (input.columnName === null) {
    await upsertKnowledge({
      dataSourceId: input.dataSourceId,
      objectType: input.objectType,
      objectName: input.objectName,
      tablePurpose: input.answer,
      tableConfidence: confidence,
      columns: existing?.columns ?? [],
      relations: existing?.relations ?? [],
      sourceOfTruth: existing?.sourceOfTruth === 'HUMAN' ? 'HUMAN' : 'MIXED',
    });
    return;
  }

  const columns = existing?.columns ? [...existing.columns] : [];
  const index = columns.findIndex((column) => column.columnName === input.columnName);
  const nextColumn: DbEnrichmentColumnKnowledge = {
    columnName: input.columnName,
    meaning: input.answer,
    confidence,
    confidenceBasis: 'human_answered',
  };
  if (index >= 0) {
    columns[index] = nextColumn;
  } else {
    columns.push(nextColumn);
  }

  await upsertKnowledge({
    dataSourceId: input.dataSourceId,
    objectType: input.objectType,
    objectName: input.objectName,
    tablePurpose: existing?.tablePurpose ?? null,
    tableConfidence: existing?.tableConfidence ?? null,
    columns,
    relations: existing?.relations ?? [],
    sourceOfTruth: existing?.sourceOfTruth === 'HUMAN' ? 'HUMAN' : 'MIXED',
  });
};

const mapQuestion = (row: DbEnrichmentQuestionAttributes): DbEnrichmentQuestion => ({
  id: fromDbId(row.id),
  dataSourceId: row.dataSourceId,
  runId: fromDbIdOrNull(row.runId),
  objectType: row.objectType as 'TABLE' | 'VIEW',
  objectName: row.objectName,
  columnName: row.columnName,
  kind: row.kind as DbEnrichmentQuestionKind,
  question: row.question,
  reason: parseJsonArray<string>(row.reasonJson),
  candidates: parseJsonArray<string>(row.candidatesJson),
  status: row.status as DbEnrichmentQuestionStatus,
  answer: row.answer,
  answeredBy: fromDbIdOrNull(row.answeredBy),
  answeredAt: toIsoString(row.answeredAt),
  createdAt: toIsoString(row.createdAt),
});

export const createQuestion = async (input: {
  dataSourceId: string;
  runId?: number | null;
  objectType: 'TABLE' | 'VIEW';
  objectName: string;
  columnName?: string | null;
  kind: DbEnrichmentQuestionKind;
  question: string;
  reason: string[];
  candidates?: string[];
}): Promise<number> => {
  const row = await getDbEnrichmentQuestionModel().create({
    dataSourceId: input.dataSourceId,
    runId: toDbBigintOrNull(input.runId),
    objectType: input.objectType,
    objectName: input.objectName,
    columnName: input.columnName ?? null,
    kind: input.kind,
    question: input.question,
    reasonJson: JSON.stringify(input.reason),
    candidatesJson: input.candidates ? JSON.stringify(input.candidates) : null,
    status: 'open',
  });
  return fromDbId(row.get('id'));
};

export const listQuestions = async (
  dataSourceId?: string,
  status?: DbEnrichmentQuestionStatus,
): Promise<DbEnrichmentQuestion[]> => {
  const rows = await getDbEnrichmentQuestionModel().findAll({
    where: { ...(status ? { status } : {}), ...(dataSourceId ? { dataSourceId } : {}) },
    order: [['createdAt', 'DESC']],
    raw: true,
  });
  return rows.map(mapQuestion);
};

export const getQuestion = async (id: number): Promise<DbEnrichmentQuestion | undefined> => {
  const row = await getDbEnrichmentQuestionModel().findOne({ where: { id: toDbBigint(id) }, raw: true });
  return row ? mapQuestion(row) : undefined;
};

export const answerQuestion = async (
  id: number,
  input: { answer: string; answeredBy?: number | null },
): Promise<DbEnrichmentQuestion | undefined> => {
  const question = await getQuestion(id);
  if (!question) return undefined;

  await getDbEnrichmentQuestionModel().update(
    {
      status: 'answered',
      answer: input.answer,
      answeredBy: toDbBigintOrNull(input.answeredBy),
      answeredAt: new Date(),
      updatedAt: new Date(),
    },
    { where: { id: toDbBigint(id) } },
  );

  await patchColumnKnowledgeFromAnswer({
    dataSourceId: question.dataSourceId,
    objectType: question.objectType,
    objectName: question.objectName,
    columnName: question.columnName,
    answer: input.answer,
  });

  return getQuestion(id);
};

export const dismissQuestion = async (id: number): Promise<void> => {
  await getDbEnrichmentQuestionModel().update(
    { status: 'dismissed', updatedAt: new Date() },
    { where: { id: toDbBigint(id) } },
  );
};

export const countOpenQuestions = async (dataSourceId: string): Promise<number> => (
  getDbEnrichmentQuestionModel().count({ where: { dataSourceId, status: 'open' } })
);
