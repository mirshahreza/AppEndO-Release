import type {
  AgentTaskJobEnvelope,
  DbEnrichmentJobEnvelope,
  EnqueueAgentTaskJobInput,
  EnqueueDbEnrichmentJobInput,
  EnqueueServerFunctionJobInput,
  JobRecord,
  JobStatus,
  ServerFunctionJobEnvelope,
} from './jobTypes';
import { resolveCronSlotEnqueueRace } from './cronSlotEnqueue';
import { Op, literal } from 'sequelize';
import { fromDbDate, fromDbId, fromDbIdOrNull, toDbBigint } from '../../db/controlPlaneDbValues';
import { getJobModel, type JobAttributes } from './jobSequelizeModel';
import { parseAssistantAudienceScope } from '../../../shared/api/contracts/ai/assistantAudience';
import { cancelRun as cancelEnrichmentRun } from '../db-enrichment/dbEnrichmentRepository';

export const buildServerFunctionJobPayload = (input: EnqueueServerFunctionJobInput): string => {
  const envelope: ServerFunctionJobEnvelope = {
    functionId: input.functionId,
    userPayload: input.payload ?? {},
    metadata: input.metadata ?? {},
    title: input.title ?? input.functionId,
  };
  return JSON.stringify(envelope);
};

export const parseServerFunctionJobPayload = (raw: string | null): ServerFunctionJobEnvelope | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ServerFunctionJobEnvelope>;
    if (!parsed || typeof parsed !== 'object' || !parsed.functionId) {
      return null;
    }
    return {
      functionId: String(parsed.functionId),
      userPayload: parsed.userPayload && typeof parsed.userPayload === 'object' && !Array.isArray(parsed.userPayload)
        ? parsed.userPayload as Record<string, unknown>
        : {},
      metadata: parsed.metadata && typeof parsed.metadata === 'object' && !Array.isArray(parsed.metadata)
        ? parsed.metadata as ServerFunctionJobEnvelope['metadata']
        : {},
      title: parsed.title ? String(parsed.title) : String(parsed.functionId),
    };
  } catch {
    return null;
  }
};

const toIsoString = (value: unknown): string | null => fromDbDate(value)?.toISOString() ?? null;

const mapJobRecord = (row: JobAttributes): JobRecord => ({
  id: fromDbId(row.id),
  job_type: row.jobType,
  status: row.status as JobStatus,
  progress: Number(row.progress),
  progress_message: row.progressMessage,
  payload_json: row.payloadJson,
  result_json: row.resultJson,
  error_message: row.errorMessage,
  cancel_requested: Number(row.cancelRequested),
  attempt_count: Number(row.attemptCount),
  max_attempts: Number(row.maxAttempts),
  queued_at: toIsoString(row.queuedAt),
  started_at: toIsoString(row.startedAt),
  finished_at: toIsoString(row.finishedAt),
  created_at: toIsoString(row.createdAt) ?? '',
  created_by: fromDbIdOrNull(row.createdBy),
  updated_at: toIsoString(row.updatedAt) ?? '',
  updated_by: fromDbIdOrNull(row.updatedBy),
});

const findJobRowById = async (jobId: number) => {
  const row = await getJobModel().findOne({ where: { id: toDbBigint(jobId) }, raw: true });
  return row ? mapJobRecord(row) : undefined;
};

export const enqueueServerFunctionJob = async (input: EnqueueServerFunctionJobInput): Promise<number> => {
  const payloadJson = buildServerFunctionJobPayload(input);
  const actor = input.createdBy !== undefined && input.createdBy !== null ? toDbBigint(input.createdBy) : null;

  const row = await getJobModel().create({
    jobType: 'edge_function',
    status: 'pending',
    progress: 0,
    payloadJson,
    createdBy: actor,
    updatedBy: actor,
    queuedAt: new Date(),
    attemptCount: 0,
    maxAttempts: 3,
  });

  const { wakeJobWorker } = await import('../../services/jobs/jobWorker.service');
  wakeJobWorker();
  return fromDbId(row.get('id'));
};

type EnqueueRetentionJobInput = {
  jobType: 'log_retention' | 'record_event_retention';
  dryRun: boolean;
  createdBy?: number | null;
};

export const enqueueRetentionJob = async (input: EnqueueRetentionJobInput): Promise<number> => {
  const actor = input.createdBy !== undefined && input.createdBy !== null ? toDbBigint(input.createdBy) : null;
  const row = await getJobModel().create({
    jobType: input.jobType,
    status: 'pending',
    progress: 0,
    payloadJson: JSON.stringify({ dryRun: Boolean(input.dryRun) }),
    createdBy: actor,
    updatedBy: actor,
    queuedAt: new Date(),
    attemptCount: 0,
    maxAttempts: 1,
  });
  const { wakeJobWorker } = await import('../../services/jobs/jobWorker.service');
  wakeJobWorker();
  return fromDbId(row.get('id'));
};

/** V5 Phase P11 § V5-21 — same envelope-build/parse pattern as `buildServerFunctionJobPayload`. */
export const buildAgentTaskJobPayload = (input: EnqueueAgentTaskJobInput & Pick<AgentTaskJobEnvelope, 'resumeRunId'>): string => {
  const envelope: AgentTaskJobEnvelope = {
    taskId: input.taskId,
    attemptId: input.attemptId,
    actorUserId: input.actorUserId,
    sessionId: input.sessionId,
    mode: input.mode,
    messages: input.messages,
    executionProfile: input.executionProfile,
    useEngineeringPipeline: input.useEngineeringPipeline,
    modelId: input.modelId,
    pageContext: input.pageContext,
    enabledCapabilityPackIds: input.enabledCapabilityPackIds,
    enabledMcpServerIds: input.enabledMcpServerIds,
    title: input.title ?? `Agent task ${input.taskId}`,
    ...(input.audience ? { audience: input.audience } : {}),
    ...(input.grantId ? { grantId: input.grantId } : {}),
    ...(input.scheduled ? { scheduled: input.scheduled } : {}),
    ...(input.workflowStep ? { workflowStep: input.workflowStep } : {}),
    ...(input.fromUntrustedChat ? { fromUntrustedChat: true } : {}),
    ...(input.resumeRunId ? { resumeRunId: input.resumeRunId } : {}),
  };
  return JSON.stringify(envelope);
};

export const parseAgentTaskJobPayload = (raw: string | null): AgentTaskJobEnvelope | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AgentTaskJobEnvelope>;
    if (!parsed || typeof parsed !== 'object' || !parsed.taskId || !parsed.attemptId || !Array.isArray(parsed.messages)) {
      return null;
    }
    return {
      taskId: String(parsed.taskId),
      attemptId: String(parsed.attemptId),
      actorUserId: Number(parsed.actorUserId) || 0,
      sessionId: parsed.sessionId !== undefined && parsed.sessionId !== null ? Number(parsed.sessionId) : undefined,
      mode: parsed.mode === 'ask' || parsed.mode === 'plan' ? parsed.mode : 'agent',
      messages: parsed.messages,
      executionProfile: String(parsed.executionProfile ?? 'agent_implement'),
      useEngineeringPipeline: Boolean(parsed.useEngineeringPipeline),
      modelId: parsed.modelId ? String(parsed.modelId) : undefined,
      pageContext: parsed.pageContext && typeof parsed.pageContext === 'object' ? parsed.pageContext : undefined,
      enabledCapabilityPackIds: Array.isArray(parsed.enabledCapabilityPackIds)
        ? parsed.enabledCapabilityPackIds.map(String)
        : undefined,
      enabledMcpServerIds: Array.isArray(parsed.enabledMcpServerIds)
        ? parsed.enabledMcpServerIds.map(String)
        : undefined,
      title: parsed.title ? String(parsed.title) : undefined,
      audience: parseAssistantAudienceScope(parsed.audience),
      ...(typeof parsed.grantId === 'string' && parsed.grantId ? { grantId: parsed.grantId } : {}),
      ...(parsed.scheduled && typeof parsed.scheduled.actionId === 'string' ? {
        scheduled: {
          actionId: parsed.scheduled.actionId,
          timeZone: String(parsed.scheduled.timeZone ?? 'UTC'),
          ...(parsed.scheduled.fromEvent ? { fromEvent: true } : {}),
        },
      } : {}),
      ...(parsed.workflowStep && typeof parsed.workflowStep.subjectId === 'string' ? {
        workflowStep: {
          subjectId: parsed.workflowStep.subjectId,
          ...(typeof parsed.workflowStep.timeZone === 'string' ? { timeZone: parsed.workflowStep.timeZone } : {}),
        },
      } : {}),
      ...(parsed.fromUntrustedChat ? { fromUntrustedChat: true } : {}),
      ...(typeof parsed.resumeRunId === 'string' && parsed.resumeRunId ? { resumeRunId: parsed.resumeRunId } : {}),
    };
  } catch {
    return null;
  }
};

/** #203 — how many background agent tasks of one user run at once; the user's others wait. */
export const MAX_RUNNING_AGENT_TASKS_PER_USER = 2;
/** p-102 — a background chat turn is cheap to request repeatedly; cap what one user has waiting and running. */
export const MAX_OPEN_AGENT_TASKS_PER_USER = 10;

const countActiveAgentTaskJobsForUser = async (actorUserId: number): Promise<number> => {
  return getJobModel().count({
    where: {
      jobType: 'agent_task',
      status: { [Op.in]: ['pending', 'running'] },
      createdBy: toDbBigint(actorUserId),
    },
  });
};

/** The job's `createdBy` is the user it runs as: their share and their turn are counted by it. */
const createAgentTaskJobRow = async (payloadJson: string, actorUserId: number): Promise<number> => {
  const actor = toDbBigint(actorUserId);
  const row = await getJobModel().create({
    jobType: 'agent_task',
    status: 'pending',
    progress: 0,
    payloadJson,
    createdBy: actor,
    updatedBy: actor,
    queuedAt: new Date(),
    attemptCount: 0,
    maxAttempts: 1, // V5-13's idempotency gate is target/tool-scoped, not job-retry-scoped — see agentTaskJobExecutor.ts doc comment.
  });
  const { wakeJobWorker } = await import('../../services/jobs/jobWorker.service');
  wakeJobWorker();
  return fromDbId(row.get('id'));
};

export const enqueueAgentTaskJob = async (input: EnqueueAgentTaskJobInput): Promise<number> => {
  const activeCount = await countActiveAgentTaskJobsForUser(input.actorUserId);
  if (activeCount >= MAX_OPEN_AGENT_TASKS_PER_USER) {
    throw new Error(
      `You already have ${activeCount} background agent task(s) in progress (limit ${MAX_OPEN_AGENT_TASKS_PER_USER}). Wait for one to finish before starting another.`,
    );
  }

  return createAgentTaskJobRow(buildAgentTaskJobPayload(input), input.actorUserId);
};

/**
 * #243 — the user decided what a background task waited for: a new job goes on with its run. Not
 * capped: the task was let in when it started, and a refusal here would lose the user's decision.
 */
export const enqueueAgentTaskResumeJob = async (
  envelope: AgentTaskJobEnvelope & { resumeRunId: string },
): Promise<number> => createAgentTaskJobRow(buildAgentTaskJobPayload(envelope), envelope.actorUserId);

/** #203 — which agent run a running background task has, so a task cut off by a restart is found. */
export const noteJobAgentRun = async (jobId: number, runId: string): Promise<void> => {
  await getJobModel().update({ resultJson: JSON.stringify({ runId }) }, { where: { id: toDbBigint(jobId), status: 'running' } });
};

/** #203 — background agent tasks marked running that started before `before`. */
export const listRunningAgentTaskJobs = async (before: Date): Promise<JobRecord[]> => (
  await getJobModel().findAll({
    where: { jobType: 'agent_task', status: 'running', startedAt: { [Op.lt]: before } }, order: [['id', 'ASC']], limit: 200, raw: true,
  })
).map(mapJobRecord);

/** #203 — the newest background agent tasks of one user, with what came of them. */
export const listAgentTaskJobsOfUser = async (userId: number, limit = 100): Promise<JobRecord[]> => (
  await getJobModel().findAll({
    where: { jobType: 'agent_task', createdBy: toDbBigint(userId) }, order: [['id', 'DESC']], limit, raw: true,
  })
).map(mapJobRecord);

export const buildDbEnrichmentJobPayload = (input: EnqueueDbEnrichmentJobInput): string => {
  const envelope: DbEnrichmentJobEnvelope = {
    runId: input.runId,
    dataSourceId: input.dataSourceId,
    scope: input.scope,
    mode: input.mode,
    tables: input.tables,
    modelId: input.modelId,
    ...(input.modelRequested ? { modelRequested: true } : {}),
    ...(input.limits ? { limits: input.limits } : {}),
    ...(input.resumeOfRunIds && input.resumeOfRunIds.length > 0 ? { resumeOfRunIds: input.resumeOfRunIds } : {}),
    ...(input.language ? { language: input.language } : {}),
    title: input.title ?? `DB enrichment for ${input.dataSourceId}`,
  };
  return JSON.stringify(envelope);
};

export const parseDbEnrichmentJobPayload = (raw: string | null): DbEnrichmentJobEnvelope | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<DbEnrichmentJobEnvelope>;
    if (!parsed || typeof parsed !== 'object' || !parsed.runId || !parsed.dataSourceId) {
      return null;
    }
    return {
      runId: Number(parsed.runId),
      dataSourceId: String(parsed.dataSourceId),
      scope: parsed.scope === 'TABLES' || parsed.scope === 'ORGANIZE' || parsed.scope === 'TRANSLATE' || parsed.scope === 'INDEX' ? parsed.scope : 'FULL',
      mode: parsed.mode === 'full' ? 'full' : 'incremental',
      tables: Array.isArray(parsed.tables) ? parsed.tables.map(String) : undefined,
      modelId: parsed.modelId ? String(parsed.modelId) : undefined,
      ...(parsed.modelRequested === true ? { modelRequested: true } : {}),
      ...(parsed.limits && typeof parsed.limits === 'object' ? { limits: {
        maxTokens: typeof parsed.limits.maxTokens === 'number' ? parsed.limits.maxTokens : null,
        maxCost: typeof parsed.limits.maxCost === 'number' ? parsed.limits.maxCost : null,
        maxMinutes: typeof parsed.limits.maxMinutes === 'number' ? parsed.limits.maxMinutes : null,
      } } : {}),
      ...(Array.isArray(parsed.resumeOfRunIds) ? { resumeOfRunIds: parsed.resumeOfRunIds.map(Number).filter(Number.isFinite) } : {}),
      ...(parsed.language === 'en' || parsed.language === 'fa' || parsed.language === 'ar' ? { language: parsed.language } : {}),
      title: parsed.title ? String(parsed.title) : undefined,
    };
  } catch {
    return null;
  }
};

export const enqueueDbEnrichmentJob = async (input: EnqueueDbEnrichmentJobInput): Promise<number> => {
  const payloadJson = buildDbEnrichmentJobPayload(input);
  const actor = input.createdBy !== undefined && input.createdBy !== null ? toDbBigint(input.createdBy) : null;

  const row = await getJobModel().create({
    jobType: 'db_enrichment',
    status: 'pending',
    progress: 0,
    payloadJson,
    createdBy: actor,
    updatedBy: actor,
    queuedAt: new Date(),
    attemptCount: 0,
    maxAttempts: 1, // a half-finished enrichment isn't safely retryable without dedup logic — a fresh manual run is the retry path.
  });

  const { wakeJobWorker } = await import('../../services/jobs/jobWorker.service');
  wakeJobWorker();
  return fromDbId(row.get('id'));
};

export const findActiveJobByCronSlot = async (
  scheduledTaskId: string,
  cronSlot: string,
): Promise<JobRecord | undefined> => {
  const jobs = await listJobsForCronSlot(scheduledTaskId, cronSlot);
  return jobs.find((row) => row.status === 'pending' || row.status === 'running');
};

/** One metadata entry exactly as `JSON.stringify` wrote it; characters with a meaning in LIKE match any one character. */
const payloadMetadataPattern = (key: 'scheduledTaskId' | 'cronSlot', value: string) => (
  { [Op.like]: `%${JSON.stringify({ [key]: value }).slice(1, -1).replace(/[[\]\\%]/g, '_')}%` }
);

/** Any job for this scheduled task + cron slot, including completed or failed ones. */
export const listJobsForCronSlot = async (
  scheduledTaskId: string,
  cronSlot: string,
): Promise<JobRecord[]> => {
  const rows = await getJobModel().findAll({
    where: {
      jobType: 'edge_function',
      payloadJson: { [Op.and]: [payloadMetadataPattern('scheduledTaskId', scheduledTaskId), payloadMetadataPattern('cronSlot', cronSlot)] },
    },
    order: [['id', 'ASC']],
    limit: 500,
    raw: true,
  });

  return rows
    .map(mapJobRecord)
    .filter((row) => {
      const envelope = parseServerFunctionJobPayload(row.payload_json);
      return envelope?.metadata.scheduledTaskId === scheduledTaskId
        && envelope?.metadata.cronSlot === cronSlot;
    });
};

export const findJobByCronSlot = async (
  scheduledTaskId: string,
  cronSlot: string,
): Promise<JobRecord | undefined> => {
  const jobs = await listJobsForCronSlot(scheduledTaskId, cronSlot);
  return jobs[0];
};

/**
 * Enqueue a scheduled-task job for a cron slot exactly once.
 * If a job for the slot already exists (any status), its id is returned.
 * If two processes insert at the same time, the lowest id is kept and pending
 * duplicates are cancelled.
 */
export const enqueueScheduledCronJob = async (
  input: EnqueueServerFunctionJobInput & { scheduledTaskId: string; cronSlot: string },
): Promise<{ jobId: number; created: boolean }> => {
  const existing = await findJobByCronSlot(input.scheduledTaskId, input.cronSlot);
  if (existing) {
    return { jobId: existing.id, created: false };
  }

  const jobId = await enqueueServerFunctionJob(input);
  const jobs = await listJobsForCronSlot(input.scheduledTaskId, input.cronSlot);
  const resolution = resolveCronSlotEnqueueRace(
    jobId,
    jobs.map((job) => ({ id: job.id, status: job.status })),
  );
  for (const cancelId of resolution.cancelIds) {
    await markJobCancelled(cancelId, 'Duplicate scheduled slot');
  }
  return { jobId: resolution.keepId, created: resolution.created };
};

/** Marks one pending job running; undefined when another worker took it first. */
const claimPendingJob = async (id: string | number): Promise<JobRecord | undefined> => {
  const jobs = getJobModel();
  const [updatedCount] = await jobs.update(
    {
      status: 'running',
      startedAt: new Date(),
      updatedAt: new Date(),
      progress: 5,
      attemptCount: literal('attempt_count + 1') as unknown as number,
    },
    { where: { id: toDbBigint(id), status: 'pending' } },
  );
  if (updatedCount !== 1) return undefined;
  const row = await jobs.findOne({ where: { id: toDbBigint(id) }, raw: true });
  return row ? mapJobRecord(row) : undefined;
};

const AGENT_TURN_WINDOW_MS = 60 * 60_000;

/**
 * #203 — the next background agent task, in a fair turn: the user with the fewest running tasks
 * first, then the one served longest ago, then the oldest task. A user at their share is passed
 * over, and so are the `held` users (an emergency stop). Undefined when nothing waits, or
 * everything that waits belongs to such users.
 */
export const claimNextAgentTaskJob = async (held: readonly number[] = []): Promise<JobRecord | undefined> => {
  const jobs = getJobModel();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const waiting = await jobs.findAll({
      attributes: ['id', 'createdBy'],
      where: { jobType: 'agent_task', status: 'pending', ...(held.length > 0 ? { createdBy: { [Op.notIn]: held.map(toDbBigint) } } : {}) },
      order: [['queuedAt', 'ASC'], ['id', 'ASC']], limit: 1_000, raw: true,
    });
    if (waiting.length === 0) return undefined;
    const running = await jobs.findAll({
      attributes: ['createdBy'], where: { jobType: 'agent_task', status: 'running' }, raw: true,
    });
    const served = await jobs.findAll({
      attributes: ['createdBy', 'startedAt'],
      where: { jobType: 'agent_task', startedAt: { [Op.gte]: new Date(Date.now() - AGENT_TURN_WINDOW_MS) } },
      order: [['startedAt', 'DESC']],
      limit: 1_000,
      raw: true,
    });
    const runningOf = new Map<string, number>();
    for (const row of running) runningOf.set(String(row.createdBy), (runningOf.get(String(row.createdBy)) ?? 0) + 1);
    const servedAt = new Map<string, number>();
    for (const row of served) {
      const user = String(row.createdBy);
      if (!servedAt.has(user) && row.startedAt) servedAt.set(user, new Date(row.startedAt).getTime());
    }
    const seen = new Set<string>();
    const next = waiting
      // The oldest task of every user below their share.
      .filter((row) => {
        const user = String(row.createdBy);
        if (seen.has(user) || (runningOf.get(user) ?? 0) >= MAX_RUNNING_AGENT_TASKS_PER_USER) return false;
        seen.add(user);
        return true;
      })
      // Stable: equal users keep the order of the queue.
      .sort((a, b) => (runningOf.get(String(a.createdBy)) ?? 0) - (runningOf.get(String(b.createdBy)) ?? 0)
        || (servedAt.get(String(a.createdBy)) ?? 0) - (servedAt.get(String(b.createdBy)) ?? 0))[0];
    if (!next) return undefined;
    const job = await claimPendingJob(next.id);
    if (job) return job;
  }
  return undefined;
};

/** The next job of any kind but background agent tasks, which have their own places. */
export const claimNextPendingJob = async (): Promise<JobRecord | undefined> => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const jobs = getJobModel();
    const candidate = await jobs.findOne({
      attributes: ['id'],
      where: { status: 'pending', jobType: { [Op.ne]: 'agent_task' } },
      order: [
        ['queuedAt', 'ASC'],
        ['createdAt', 'ASC'],
      ],
      raw: true,
    });
    if (!candidate) return undefined;
    const job = await claimPendingJob(candidate.id);
    if (job) return job;
  }

  return undefined;
};

export const updateJobProgress = async (jobId: number, progress: number, message?: string): Promise<void> => {
  await getJobModel().update(
    {
      progress: Math.max(0, Math.min(100, Math.floor(progress))),
      ...(message !== undefined ? { progressMessage: message } : {}),
      updatedAt: new Date(),
    },
    { where: { id: toDbBigint(jobId) } },
  );
};

export const completeJob = async (
  jobId: number,
  result: unknown,
): Promise<void> => {
  await getJobModel().update(
    {
      status: 'completed',
      progress: 100,
      progressMessage: 'Completed',
      resultJson: JSON.stringify(result ?? null),
      finishedAt: new Date(),
      updatedAt: new Date(),
    },
    { where: { id: toDbBigint(jobId) } },
  );
};

export const failJob = async (jobId: number, errorMessage: string): Promise<void> => {
  await getJobModel().update(
    {
      status: 'failed',
      errorMessage: errorMessage.slice(0, 4000),
      finishedAt: new Date(),
      updatedAt: new Date(),
    },
    { where: { id: toDbBigint(jobId) } },
  );
};

/** Every column except `result_json`, which list payloads never carry. */
const JOB_LIST_ATTRIBUTES = [
  'id',
  'jobType',
  'status',
  'progress',
  'progressMessage',
  'payloadJson',
  'errorMessage',
  'cancelRequested',
  'attemptCount',
  'maxAttempts',
  'queuedAt',
  'startedAt',
  'finishedAt',
  'createdAt',
  'createdBy',
  'updatedAt',
  'updatedBy',
] as const;

/** Drop chat messages / result blobs from list payloads; keep title + functionId + metadata for the grid. */
export const slimJobListPayloadJson = (raw: string | null): string | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const slim: Record<string, unknown> = {};
    if (typeof parsed.functionId === 'string') slim.functionId = parsed.functionId;
    if (typeof parsed.title === 'string') slim.title = parsed.title;
    if (typeof parsed.taskId === 'string') slim.taskId = parsed.taskId;
    if (parsed.metadata && typeof parsed.metadata === 'object' && !Array.isArray(parsed.metadata)) {
      slim.metadata = parsed.metadata;
    }
    return Object.keys(slim).length > 0 ? JSON.stringify(slim) : null;
  } catch {
    return null;
  }
};

const slimJobListRecord = (job: JobRecord): JobRecord => ({
  ...job,
  payload_json: slimJobListPayloadJson(job.payload_json),
  result_json: null,
});

export const listRecentJobs = async (limit = 100, statusFilter?: JobStatus[]): Promise<JobRecord[]> => {
  const rows = await getJobModel().findAll({
    attributes: [...JOB_LIST_ATTRIBUTES],
    ...(statusFilter && statusFilter.length > 0 ? { where: { status: { [Op.in]: statusFilter } } } : {}),
    order: [['createdAt', 'DESC']],
    limit,
    raw: true,
  });
  return rows.map((row) => slimJobListRecord(mapJobRecord({ ...row, resultJson: null })));
};

export const listActiveJobs = async (limit = 50): Promise<JobRecord[]> => (
  listRecentJobs(limit, ['pending', 'running'])
);

export const isJobCancelRequested = async (jobId: number): Promise<boolean> => {
  const row = await getJobModel().findOne({
    attributes: ['cancelRequested'],
    where: { id: toDbBigint(jobId) },
    raw: true,
  });
  return Number(row?.cancelRequested ?? 0) === 1;
};

export const markJobCancelled = async (jobId: number, message = 'Cancelled'): Promise<void> => {
  await getJobModel().update(
    {
      status: 'cancelled',
      cancelRequested: 1,
      progressMessage: message,
      finishedAt: new Date(),
      updatedAt: new Date(),
    },
    { where: { id: toDbBigint(jobId) } },
  );
};

export const requestJobCancel = async (jobId: number): Promise<JobRecord | undefined> => {
  const job = await findJobRowById(jobId);
  if (!job) return undefined;

  if (job.status === 'pending') {
    await markJobCancelled(jobId);
    // A DB enrichment run that never started is cancelled with its job.
    if (job.job_type === 'db_enrichment') {
      const envelope = parseDbEnrichmentJobPayload(job.payload_json);
      if (envelope) await cancelEnrichmentRun(envelope.runId);
    }
    return findJobRowById(jobId);
  }

  if (job.status === 'running') {
    await getJobModel().update(
      {
        cancelRequested: 1,
        progressMessage: job.progress_message ?? 'Cancel requested',
        updatedAt: new Date(),
      },
      { where: { id: toDbBigint(jobId) } },
    );
    return findJobRowById(jobId);
  }

  return undefined;
};

export const retryFailedJob = async (jobId: number, createdBy?: number | null): Promise<number> => {
  const job = await findJobRowById(jobId);
  if (!job) {
    throw new Error('Job not found.');
  }

  if (job.status !== 'failed' && job.status !== 'cancelled') {
    throw new Error(`Cannot retry job with status "${job.status}".`);
  }

  const envelope = parseServerFunctionJobPayload(job.payload_json);
  if (!envelope?.functionId) {
    throw new Error('Job payload is missing server function reference.');
  }

  return enqueueServerFunctionJob({
    functionId: envelope.functionId,
    title: envelope.title,
    payload: envelope.userPayload,
    metadata: {
      ...envelope.metadata,
      trigger: 'manual',
      retriedFromJobId: jobId,
    },
    createdBy: createdBy ?? null,
  });
};

export const getJobById = async (jobId: number): Promise<JobRecord | undefined> => (
  findJobRowById(jobId)
);

export const findLastJobForScheduledTask = async (scheduledTaskId: string): Promise<JobRecord | undefined> => {
  const rows = await getJobModel().findAll({
    where: { jobType: 'edge_function', payloadJson: payloadMetadataPattern('scheduledTaskId', scheduledTaskId) },
    order: [['id', 'DESC']],
    limit: 20,
    raw: true,
  });

  return rows
    .map(mapJobRecord)
    .find((row) => {
      const envelope = parseServerFunctionJobPayload(row.payload_json);
      return envelope?.metadata.scheduledTaskId === scheduledTaskId;
    });
};

export const countJobsByStatus = async (status: JobStatus): Promise<number> => (
  getJobModel().count({ where: { status } })
);
