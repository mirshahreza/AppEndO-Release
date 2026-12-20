import { Op } from 'sequelize';
import { updateOrCreateRow } from '../../db/controlPlaneTableModel';
import { fromDbDate, fromDbId, fromDbIdOrNull, toDbBigint, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import {
  getDbEnrichmentQuestionModel,
  getDbEnrichmentRunModel,
  getDbEnrichmentSettingsModel,
  type DbEnrichmentQuestionAttributes,
  type DbEnrichmentRunAttributes,
} from './dbEnrichmentSequelizeModels';
import {
  resolveDbEnrichmentSettings,
  type DbEnrichmentModelUsage,
  type DbEnrichmentObjectType,
  type DbEnrichmentPauseReason,
  type DbEnrichmentRunLimits,
  type DbEnrichmentProgressLogEntry,
  type DbEnrichmentQuestion,
  type DbEnrichmentQuestionKind,
  type DbEnrichmentQuestionStatus,
  type DbEnrichmentResourceStatus,
  type DbEnrichmentRun,
  type DbEnrichmentRunMode,
  type DbEnrichmentRunStage,
  type DbEnrichmentRunStatus,
  type DbEnrichmentScope,
  type DbEnrichmentSettings,
} from '../../../shared/api/contracts/db-enrichment';
import { updateItemMeaning } from './dbEnrichmentItemRepository';

export { getKnowledgeForObject, listKnowledgeForDataSource } from './dbEnrichmentItemRepository';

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

/** #112 Phase 2 — what a run keeps in `options_json`. */
type RunOptions = {
  limits?: DbEnrichmentRunLimits | null;
  pauseReason?: DbEnrichmentPauseReason | null;
  resumedFromRunId?: number | null;
  /** Objects a paused run had finished (`TYPE:name`); a resume skips them. */
  doneObjects?: string[];
};

/** The key of an object in a paused run's finished list. */
export const runObjectKey = (objectType: string, objectName: string): string => `${objectType}:${objectName}`;

const parseRunOptions = (raw: string | null | undefined): RunOptions => {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as RunOptions : {};
  } catch {
    return {};
  }
};

/** The usage ledger key of a run: every model call the run makes carries it. */
export const dbEnrichmentRunKey = (runId: number): string => `db-enrichment:${runId}`;

const RUN_LIST_ATTRIBUTES = [
  'id',
  'dataSourceId',
  'scope',
  'mode',
  'status',
  'stage',
  'jobId',
  'modelId',
  'tablesTotal',
  'tablesProcessed',
  'columnsResolved',
  'columnsAmbiguous',
  'questionsCreated',
  'overallConfidence',
  'resourceStatusJson',
  'errorMessage',
  'optionsJson',
  'startedAt',
  'finishedAt',
  'createdAt',
] as const;

const mapRun = (row: RunRow): DbEnrichmentRun => {
  const options = parseRunOptions(row.optionsJson);
  return {
  id: fromDbId(row.id),
  dataSourceId: row.dataSourceId,
  scope: row.scope as DbEnrichmentScope,
  mode: (row.mode as DbEnrichmentRunMode | null) ?? 'incremental',
  status: row.status as DbEnrichmentRunStatus,
  stage: (row.stage as DbEnrichmentRunStage | null) ?? null,
  jobId: fromDbIdOrNull(row.jobId),
  modelId: row.modelId,
  tablesTotal: Number(row.tablesTotal),
  tablesProcessed: Number(row.tablesProcessed),
  columnsResolved: Number(row.columnsResolved),
  columnsAmbiguous: Number(row.columnsAmbiguous),
  questionsCreated: Number(row.questionsCreated),
  overallConfidence: row.overallConfidence == null ? null : Number(row.overallConfidence),
  resourceStatus: parseJsonArray<DbEnrichmentResourceStatus>(row.resourceStatusJson),
  progressLog: parseJsonArray<DbEnrichmentProgressLogEntry>(row.progressLogJson),
  errorMessage: row.errorMessage,
  limits: options.limits ?? null,
  pauseReason: options.pauseReason ?? null,
  resumedFromRunId: options.resumedFromRunId ?? null,
  resumedByRunId: null,
  usage: [],
  startedAt: toIsoString(row.startedAt),
  finishedAt: toIsoString(row.finishedAt),
  createdAt: toIsoString(row.createdAt),
  };
};

export const createRun = async (input: {
  dataSourceId: string;
  scope: DbEnrichmentScope;
  mode: DbEnrichmentRunMode;
  tables?: string[];
  modelId?: string;
  tablesTotal: number;
  createdBy?: number | null;
  limits?: DbEnrichmentRunLimits | null;
  resumedFromRunId?: number | null;
}): Promise<number> => {
  const options: RunOptions = {
    ...(input.limits ? { limits: input.limits } : {}),
    ...(input.resumedFromRunId ? { resumedFromRunId: input.resumedFromRunId } : {}),
  };
  const row = await getDbEnrichmentRunModel().create({
    dataSourceId: input.dataSourceId,
    scope: input.scope,
    mode: input.mode,
    scopeTablesJson: input.tables ? JSON.stringify(input.tables) : null,
    status: 'pending',
    modelId: input.modelId ?? null,
    tablesTotal: input.tablesTotal,
    optionsJson: Object.keys(options).length > 0 ? JSON.stringify(options) : null,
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

export const setRunStage = async (runId: number, stage: DbEnrichmentRunStage): Promise<void> => {
  await updateRun(runId, { stage, updatedAt: new Date() });
};

export const setRunResourceStatus = async (runId: number, statuses: DbEnrichmentResourceStatus[]): Promise<void> => {
  await updateRun(runId, { resourceStatusJson: JSON.stringify(statuses), updatedAt: new Date() });
};

export const updateRunProgress = async (runId: number, patch: {
  tablesTotal?: number;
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
    stage: 'finish',
    overallConfidence,
    finishedAt: new Date(),
    updatedAt: new Date(),
  });
};

/** #112 Phase 2 — a limit was reached: the run stops where it is and can be resumed. */
export const pauseRun = async (runId: number, input: {
  reason: DbEnrichmentPauseReason;
  overallConfidence: number | null;
  doneObjects: string[];
}): Promise<void> => {
  const { reason, overallConfidence } = input;
  const row = await getDbEnrichmentRunModel().findOne({ attributes: ['optionsJson'], where: { id: toDbBigint(runId) }, raw: true });
  const options: RunOptions = { ...parseRunOptions(row?.optionsJson), pauseReason: reason, doneObjects: input.doneObjects };
  await updateRun(runId, {
    status: 'paused',
    optionsJson: JSON.stringify(options),
    overallConfidence,
    finishedAt: new Date(),
    updatedAt: new Date(),
  });
};

/** #112 Phase 2 — what a resume needs from a paused run. */
export type ResumableRun = {
  id: number;
  dataSourceId: string;
  scope: DbEnrichmentScope;
  mode: DbEnrichmentRunMode;
  status: DbEnrichmentRunStatus;
  tables?: string[];
  modelId: string | null;
  limits: DbEnrichmentRunLimits | null;
  /** This run and the paused runs it continues, newest first. */
  chain: number[];
  /** A later run already continued this one. */
  resumedByRunId: number | null;
};

/** A run's status and the job that runs it: what stopping the run needs. */
export const getRunJob = async (runId: number): Promise<{ status: DbEnrichmentRunStatus; jobId: number | null } | undefined> => {
  const row = await getDbEnrichmentRunModel().findOne({ attributes: ['status', 'jobId'], where: { id: toDbBigint(runId) }, raw: true });
  if (!row) return undefined;
  return { status: row.status as DbEnrichmentRunStatus, jobId: fromDbIdOrNull(row.jobId) };
};

export const getResumableRun = async (runId: number): Promise<ResumableRun | undefined> => {
  const runs = getDbEnrichmentRunModel();
  const row = await runs.findOne({ where: { id: toDbBigint(runId) }, raw: true });
  if (!row) return undefined;
  const options = parseRunOptions(row.optionsJson);
  const chain = [fromDbId(row.id)];
  let previous = options.resumedFromRunId ?? null;
  while (previous && chain.length < 100 && !chain.includes(previous)) {
    chain.push(previous);
    // eslint-disable-next-line no-await-in-loop
    const earlier = await runs.findOne({ attributes: ['optionsJson'], where: { id: toDbBigint(previous) }, raw: true });
    previous = parseRunOptions(earlier?.optionsJson).resumedFromRunId ?? null;
  }
  const later = await runs.findAll({
    attributes: ['id', 'optionsJson'],
    where: { dataSourceId: row.dataSourceId },
    order: [['createdAt', 'DESC']],
    limit: 50,
    raw: true,
  });
  const resumedBy = later.find((candidate) => parseRunOptions(candidate.optionsJson).resumedFromRunId === chain[0]);
  const tables = parseJsonArray<string>(row.scopeTablesJson);
  return {
    id: chain[0],
    dataSourceId: row.dataSourceId,
    scope: row.scope as DbEnrichmentScope,
    mode: (row.mode as DbEnrichmentRunMode | null) ?? 'incremental',
    status: row.status as DbEnrichmentRunStatus,
    ...(row.scopeTablesJson ? { tables } : {}),
    modelId: row.modelId,
    limits: options.limits ?? null,
    chain,
    resumedByRunId: resumedBy ? fromDbId(resumedBy.id) : null,
  };
};

/** Objects the given paused runs had finished, as `TYPE:name` keys. */
export const listDoneObjects = async (runIds: number[]): Promise<Set<string>> => {
  const done = new Set<string>();
  if (runIds.length === 0) return done;
  const rows = await getDbEnrichmentRunModel().findAll({
    attributes: ['optionsJson'],
    where: { id: runIds.map((id) => toDbBigint(id)) },
    raw: true,
  });
  for (const row of rows) for (const key of parseRunOptions(row.optionsJson).doneObjects ?? []) done.add(key);
  return done;
};

/** The run's job was cancelled: it stops where it is; what it wrote before stays. */
export const cancelRun = async (runId: number): Promise<void> => {
  await updateRun(runId, {
    status: 'cancelled',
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

/** Model use per run, read from the AI usage ledger; injected so the domain does not reach into AI. */
export type RunUsageReader = (runKeys: string[]) => Promise<Map<string, DbEnrichmentModelUsage[]>>;

/** Links each run to the run that continued it, and adds its model use. */
export const decorateRuns = async (runs: DbEnrichmentRun[], readUsage?: RunUsageReader): Promise<DbEnrichmentRun[]> => {
  const resumedBy = new Map<number, number>();
  for (const run of runs) if (run.resumedFromRunId) resumedBy.set(run.resumedFromRunId, run.id);
  const usage = readUsage && runs.length > 0 ? await readUsage(runs.map((run) => dbEnrichmentRunKey(run.id))) : new Map<string, DbEnrichmentModelUsage[]>();
  return runs.map((run) => ({
    ...run,
    resumedByRunId: resumedBy.get(run.id) ?? null,
    usage: usage.get(dbEnrichmentRunKey(run.id)) ?? [],
  }));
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

const mapQuestion = (row: DbEnrichmentQuestionAttributes): DbEnrichmentQuestion => ({
  id: fromDbId(row.id),
  dataSourceId: row.dataSourceId,
  runId: fromDbIdOrNull(row.runId),
  objectType: row.objectType as DbEnrichmentObjectType,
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

/**
 * Opens a question, unless the same question (object, column, kind) is already open: then that one
 * is kept, so repeated runs do not pile up duplicates. Returns the id and whether it is new.
 */
export const createQuestion = async (input: {
  dataSourceId: string;
  runId?: number | null;
  objectType: DbEnrichmentObjectType;
  objectName: string;
  columnName?: string | null;
  kind: DbEnrichmentQuestionKind;
  question: string;
  reason: string[];
  candidates?: string[];
}): Promise<{ id: number; created: boolean }> => {
  const existing = await getDbEnrichmentQuestionModel().findOne({
    attributes: ['id'],
    where: {
      dataSourceId: input.dataSourceId,
      objectType: input.objectType,
      objectName: input.objectName,
      columnName: input.columnName ?? null,
      kind: input.kind,
      status: 'open',
    },
    raw: true,
  });
  if (existing) {
    return { id: fromDbId(existing.id), created: false };
  }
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
  return { id: fromDbId(row.get('id')), created: true };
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

  await applyAnswerToKnowledge(question, input.answer, input.answeredBy ?? null);

  return getQuestion(id);
};

/** Writes a human answer onto the knowledge row it is about (the object, or one column of it). */
const applyAnswerToKnowledge = async (
  question: Pick<DbEnrichmentQuestion, 'dataSourceId' | 'objectType' | 'objectName' | 'columnName'>,
  answer: string,
  answeredBy: number | null,
): Promise<void> => {
  await updateItemMeaning({
    dataSourceId: question.dataSourceId,
    itemKind: question.columnName ? 'COLUMN' : 'OBJECT',
    objectType: question.objectType,
    objectName: question.objectName,
    itemName: question.columnName ?? '',
    description: answer,
    confidence: 1,
    confidenceBasis: 'human_answered',
    status: 'human',
    evidence: [{ basis: 'human_answered' }],
    updatedBy: answeredBy,
  });
};

/**
 * Applies every answered question of a data source to its knowledge rows again: after a harvest
 * rebuilt rows (new object, changed definition), what people answered still holds.
 */
export const reapplyAnsweredQuestions = async (dataSourceId: string): Promise<number> => {
  const answered = await listQuestions(dataSourceId, 'answered');
  let applied = 0;
  for (const question of answered.reverse()) {
    if (!question.answer) continue;
    await applyAnswerToKnowledge(question, question.answer, question.answeredBy);
    applied += 1;
  }
  return applied;
};

export const dismissQuestion = async (id: number): Promise<void> => {
  await getDbEnrichmentQuestionModel().update(
    { status: 'dismissed', updatedAt: new Date() },
    { where: { id: toDbBigint(id) } },
  );
};

/** #112 Phase 2 — a person settled an object or column in the Explorer: its open questions are closed. */
export const dismissOpenQuestionsFor = async (input: {
  dataSourceId: string;
  objectType: DbEnrichmentObjectType;
  objectName: string;
  columnName: string | null;
}): Promise<number> => {
  const [count] = await getDbEnrichmentQuestionModel().update(
    { status: 'dismissed', updatedAt: new Date() },
    { where: { ...input, status: 'open' } },
  );
  return count;
};

/** #112 Phase 3 — an object went out of scope: every open question about it (object or column) is closed. */
export const dismissOpenQuestionsForObject = async (input: {
  dataSourceId: string;
  objectType: DbEnrichmentObjectType;
  objectName: string;
}): Promise<number> => {
  const [count] = await getDbEnrichmentQuestionModel().update(
    { status: 'dismissed', updatedAt: new Date() },
    { where: { ...input, status: 'open' } },
  );
  return count;
};

/** #112 Phase 3 — the questions with these ids, in no particular order; unknown ids are left out. */
export const getQuestions = async (ids: number[]): Promise<DbEnrichmentQuestion[]> => {
  if (ids.length === 0) return [];
  const rows = await getDbEnrichmentQuestionModel().findAll({ where: { id: { [Op.in]: ids.map(toDbBigint) } }, raw: true });
  return rows.map(mapQuestion);
};

export const countOpenQuestions = async (dataSourceId: string): Promise<number> => (
  getDbEnrichmentQuestionModel().count({ where: { dataSourceId, status: 'open' } })
);

/** #112 — the DB Enrichment settings of a data source; defaults fill whatever was never saved. */
export const getSettings = async (dataSourceId: string): Promise<DbEnrichmentSettings> => {
  const row = await getDbEnrichmentSettingsModel().findOne({ where: { dataSourceId }, raw: true });
  let stored: unknown = {};
  try {
    stored = row?.settingsJson ? JSON.parse(row.settingsJson) : {};
  } catch {
    stored = {};
  }
  return resolveDbEnrichmentSettings(stored);
};

export const saveSettings = async (
  dataSourceId: string,
  settings: DbEnrichmentSettings,
  updatedBy: number | null,
): Promise<void> => {
  const data = {
    settingsJson: JSON.stringify(settings),
    updatedAt: new Date(),
    updatedBy: toDbBigintOrNull(updatedBy),
  };
  await updateOrCreateRow(getDbEnrichmentSettingsModel(), { dataSourceId }, data, data);
};
