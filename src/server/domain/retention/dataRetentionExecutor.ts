import { mkdir, open } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { col, fn, Op, type Sequelize, type WhereOptions } from 'sequelize';
import { parseDataRetentionSettings, type DataRetentionSettings } from '../../../shared/api/contracts/settings/dataRetention';
import { resolveSharedRetentionOffload, type LogRetentionSettings } from '../../../shared/api/contracts/settings/retention';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { deleteRows } from '../../db/controlPlaneTableModel';
import { getCachedFlatSettings } from '../../services/settings/appSettingsCache';
import { getWorkflowAgentStepModel } from '../ai/workflowAgentStepSequelizeModels';
import { getApiCatalogModels, type ApiCallLogAttributes } from '../api-catalog/apiCatalogSequelizeModels';
import { getJobModel } from '../jobs/jobSequelizeModel';
import { deletePersonalInboxItemRows, listItemKeysInUserFolders } from '../personal-inbox/personalInboxItemRows';
import { getUserNotificationModel } from '../users/userSequelizeModels';
import { deleteWorkflowInstancesCascade } from '../workflow/workflowCascadeDelete';
import {
  getWorkflowBranchTokenModel, getWorkflowDeadLetterModel, getWorkflowExecutionAttemptModel, getWorkflowInstanceModel, getWorkflowJoinArrivalModel,
  getWorkflowNodeInstanceModel, getWorkflowTraceModel, getWorkflowWaitModel, getWorkItemAttachmentModel, getWorkItemCommentModel,
  getWorkItemEscalationModel, getWorkItemModel, getWorkItemTransitionModel,
} from '../workflow/workflowSequelizeModels';
import { getArchiveDataModel } from './archiveSequelizeModels';
import { insertMissingArchiveRows, requireDestination } from './retentionExecutor';
import { loadLogRetentionSettings } from './retentionSettings';

/**
 * #326 — removes finished jobs, notifications, API call log rows and workflow runs after their retention period, in
 * small batches. API calls and workflow runs are first copied to the archive destination of the logs. What a run may
 * delete is limited, so the first run on an old database is spread over several days.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH_SIZE = 500;
const WORKFLOW_BATCH_SIZE = 10;
const MAX_ROWS_PER_RUN = 200_000;
const MAX_WORKFLOWS_PER_RUN = 5_000;

type FamilyResult = { deleted: number; /** The limit of the run was reached; the next run goes on. */ limited: boolean };
type DataRetentionResult = Record<'jobs' | 'notifications' | 'apiCalls' | 'workflows', FamilyResult>;

type DataRetentionDeps = {
  now?: Date;
  settings?: DataRetentionSettings;
  logSettings?: LogRetentionSettings;
  archiveSequelize?: Sequelize;
  jsonDirectory?: string;
  maxRows?: number;
  maxWorkflows?: number;
};

type ArchiveItem = { id: string; data: unknown };
type Archive = (family: 'apiCalls' | 'workflows', items: ArchiveItem[]) => Promise<void>;

const ids = (rows: ReadonlyArray<{ id: string | number }>): string[] => rows.map((row) => String(row.id));

/** Returns once the rows are safely stored: they are deleted right after. */
const openArchive = async (jobId: number, now: Date, deps: DataRetentionDeps): Promise<Archive> => {
  const offload = resolveSharedRetentionOffload(deps.logSettings ?? loadLogRetentionSettings());
  const { archiveSequelize, jsonDirectory } = await requireDestination({ action: 'offload', offload }, deps);
  if (archiveSequelize) {
    const model = getArchiveDataModel(archiveSequelize);
    return (family, items) => insertMissingArchiveRows(model, items.map((item) => ({
      id: `${family}:${item.id}`, payloadJson: JSON.stringify(item.data), archivedAt: now, archiveJobId: jobId,
    })));
  }
  await mkdir(jsonDirectory!, { recursive: true });
  return async (family, items) => {
    // Each batch is a complete gzip member, so the file is readable after a crash too.
    const body = await promisify(gzip)(`${items.map((item) => JSON.stringify(item.data)).join('\n')}\n`);
    const file = await open(path.join(jsonDirectory!, `${family}-${jobId}.jsonl.gz`), 'a');
    try {
      await file.appendFile(body);
      await file.datasync();
    } finally {
      await file.close();
    }
  };
};

/** Conditions on age, one for each pair whose period is not "forever". */
const olderThan = (now: Date, pairs: ReadonlyArray<[days: number, where: (cutoff: Date) => WhereOptions]>): WhereOptions | null => {
  const active = pairs.filter(([days]) => days > 0).map(([days, where]) => where(new Date(now.getTime() - days * DAY_MS)));
  return active.length > 0 ? { [Op.or]: active } : null;
};

const cleanJobs = async (settings: DataRetentionSettings, now: Date, maxRows: number): Promise<FamilyResult> => {
  const Job = getJobModel();
  const result: FamilyResult = { deleted: 0, limited: false };
  const finished = (statuses: string[]) => (cutoff: Date): WhereOptions => ({
    status: { [Op.in]: statuses },
    [Op.or]: [{ finishedAt: { [Op.lt]: cutoff } }, { finishedAt: null, updatedAt: { [Op.lt]: cutoff } }],
  });
  const where = olderThan(now, [[settings.jobsDoneDays, finished(['completed', 'cancelled'])], [settings.jobsFailedDays, finished(['failed'])]]);
  if (!where) return result;
  for (let afterId = '0'; ;) {
    if (result.deleted >= maxRows) return { ...result, limited: true };
    const rows = await Job.findAll({
      attributes: ['id', 'scheduledTaskId'], where: { [Op.and]: [where, { id: { [Op.gt]: afterId } }] }, order: [['id', 'ASC']], limit: BATCH_SIZE, raw: true,
    });
    if (rows.length === 0) return result;
    afterId = String(rows.at(-1)!.id);
    // The last job of a scheduled task is its "last run" on the scheduler page.
    const taskIds = [...new Set(rows.flatMap((row) => row.scheduledTaskId ?? []))];
    const newest = taskIds.length === 0 ? [] : await Job.findAll({
      attributes: ['scheduledTaskId', [fn('MAX', col('id')), 'id']], where: { scheduledTaskId: { [Op.in]: taskIds } }, group: ['scheduled_task_id'], raw: true,
    });
    const kept = new Set(ids(newest));
    const { count } = await deleteRows(Job, { id: { [Op.in]: ids(rows).filter((id) => !kept.has(id)) }, status: { [Op.in]: ['completed', 'cancelled', 'failed'] } });
    result.deleted += count;
  }
};

const cleanNotifications = async (settings: DataRetentionSettings, now: Date, maxRows: number): Promise<FamilyResult> => {
  const Notification = getUserNotificationModel();
  const result: FamilyResult = { deleted: 0, limited: false };
  const where = olderThan(now, [
    [settings.notificationsReadDays, (cutoff) => ({ readAt: { [Op.ne]: null }, createdAt: { [Op.lt]: cutoff } })],
    [settings.notificationsUnreadDays, (cutoff) => ({ readAt: null, createdAt: { [Op.lt]: cutoff } })],
  ]);
  if (!where) return result;
  for (let afterId = '0'; ;) {
    if (result.deleted >= maxRows) return { ...result, limited: true };
    const rows = await Notification.findAll({
      attributes: ['id'], where: { [Op.and]: [where, { id: { [Op.gt]: afterId } }] }, order: [['id', 'ASC']], limit: BATCH_SIZE, raw: true,
    });
    if (rows.length === 0) return result;
    afterId = String(rows.at(-1)!.id);
    // A user who put a notification into a folder of their own wants to keep it.
    const filed = await listItemKeysInUserFolders(ids(rows).map((id) => `alert:${id}`));
    const gone = ids(rows).filter((id) => !filed.has(`alert:${id}`));
    if (gone.length === 0) continue;
    result.deleted += (await deleteRows(Notification, { id: { [Op.in]: gone } })).count;
    await deletePersonalInboxItemRows(gone.map((id) => `alert:${id}`));
  }
};

const archiveApiCalls = async (settings: DataRetentionSettings, now: Date, maxRows: number, archive: Archive): Promise<FamilyResult> => {
  const { callLog } = getApiCatalogModels();
  const result: FamilyResult = { deleted: 0, limited: false };
  if (settings.apiCallsDays === 0) return result;
  const where = { createdAt: { [Op.lt]: new Date(now.getTime() - settings.apiCallsDays * DAY_MS) } };
  for (;;) {
    if (result.deleted >= maxRows) return { ...result, limited: true };
    const rows = await callLog.findAll({ where, order: [['createdAt', 'ASC']], limit: BATCH_SIZE, raw: true }) as unknown as ApiCallLogAttributes[];
    if (rows.length === 0) return result;
    await archive('apiCalls', rows.map((row) => ({ id: row.id, data: row })));
    const count = await callLog.destroy({ where: { id: { [Op.in]: rows.map((row) => row.id) } } });
    if (count === 0) throw new Error('Archived API call log rows could not be deleted.');
    result.deleted += count;
  }
};

/** A workflow run with all its rows, in one document. */
const readWorkflowRun = async (instance: { id: string }) => {
  const where = { workflowInstanceId: instance.id };
  const workItems = await getWorkItemModel().findAll({ where, raw: true });
  const ofItems = { workItemId: { [Op.in]: ids(workItems) } };
  const [nodes, attempts, waits, traces, branchTokens, joinArrivals, deadLetters, agentSteps, transitions, escalations, comments, attachments] = await Promise.all([
    getWorkflowNodeInstanceModel().findAll({ where, raw: true }),
    getWorkflowExecutionAttemptModel().findAll({ where, raw: true }),
    getWorkflowWaitModel().findAll({ where, raw: true }),
    getWorkflowTraceModel().findAll({ where, raw: true }),
    getWorkflowBranchTokenModel().findAll({ where, raw: true }),
    getWorkflowJoinArrivalModel().findAll({ where, raw: true }),
    getWorkflowDeadLetterModel().findAll({ where, raw: true }),
    getWorkflowAgentStepModel().findAll({ where, raw: true }),
    getWorkItemTransitionModel().findAll({ where: ofItems, raw: true }),
    getWorkItemEscalationModel().findAll({ where: ofItems, raw: true }),
    getWorkItemCommentModel().findAll({ where: ofItems, raw: true }),
    getWorkItemAttachmentModel().findAll({ where: ofItems, raw: true }),
  ]);
  return {
    instance, nodes, attempts, waits, traces, branchTokens, joinArrivals, deadLetters, agentSteps, workItems, transitions, escalations, comments,
    attachments: attachments.map((row) => ({ ...row, data: Buffer.from(row.data).toString('base64') })),
  };
};

const archiveWorkflows = async (settings: DataRetentionSettings, now: Date, maxWorkflows: number, archive: Archive): Promise<FamilyResult> => {
  const Instance = getWorkflowInstanceModel();
  const result: FamilyResult = { deleted: 0, limited: false };
  const ended = (statuses: string[]) => (cutoff: Date): WhereOptions => ({ status: { [Op.in]: statuses }, updatedAt: { [Op.lt]: cutoff } });
  const where = olderThan(now, [
    [settings.workflowsDoneDays, ended(['SUCCEEDED', 'CANCELLED'])],
    [settings.workflowsFailedDays, ended(['FAILED'])],
  ]);
  if (!where) return result;
  for (let afterId = '0'; ;) {
    if (result.deleted >= maxWorkflows) return { ...result, limited: true };
    const rows = await Instance.findAll({
      where: { [Op.and]: [where, { id: { [Op.gt]: afterId } }] }, order: [['id', 'ASC']], limit: WORKFLOW_BATCH_SIZE, raw: true,
    });
    if (rows.length === 0) return result;
    afterId = String(rows.at(-1)!.id);
    // A subflow stays as long as the run that started it is open.
    const parentWaits = await getWorkflowWaitModel().findAll({
      attributes: ['childInstanceId', 'workflowInstanceId'], where: { childInstanceId: { [Op.in]: ids(rows) } }, raw: true,
    });
    const openParents = parentWaits.length === 0 ? [] : await Instance.findAll({
      attributes: ['id'],
      where: { id: { [Op.in]: parentWaits.map((wait) => wait.workflowInstanceId) }, status: { [Op.notIn]: ['SUCCEEDED', 'CANCELLED', 'FAILED'] } },
      raw: true,
    });
    const openIds = new Set(ids(openParents));
    const blocked = new Set(parentWaits.filter((wait) => openIds.has(String(wait.workflowInstanceId))).map((wait) => String(wait.childInstanceId)));
    for (const instance of rows.filter((row) => !blocked.has(String(row.id)))) {
      const run = await readWorkflowRun(instance);
      await archive('workflows', [{ id: String(instance.id), data: run }]);
      await getControlPlaneSequelize().transaction(async (tx) => {
        await deleteRows(getWorkflowAgentStepModel(), { workflowInstanceId: instance.id }, tx);
        await deleteWorkflowInstancesCascade(tx, [String(instance.id)]);
      });
      await deletePersonalInboxItemRows(ids(run.workItems).map((id) => `work_item:${id}`));
      result.deleted += 1;
    }
  }
};

export const executeDataRetention = async (jobId: number, deps: DataRetentionDeps = {}): Promise<DataRetentionResult> => {
  const settings = deps.settings ?? parseDataRetentionSettings(getCachedFlatSettings().dataRetention);
  const now = deps.now ?? new Date();
  const maxRows = deps.maxRows ?? MAX_ROWS_PER_RUN;
  // First what needs no archive: a broken destination must not stop it.
  const jobs = await cleanJobs(settings, now, maxRows);
  const notifications = await cleanNotifications(settings, now, maxRows);
  const archive = await openArchive(jobId, now, deps);
  const apiCalls = await archiveApiCalls(settings, now, maxRows, archive);
  const workflows = await archiveWorkflows(settings, now, deps.maxWorkflows ?? MAX_WORKFLOWS_PER_RUN, archive);
  return { jobs, notifications, apiCalls, workflows };
};
