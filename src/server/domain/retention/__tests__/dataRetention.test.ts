import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { Sequelize } from 'sequelize';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../../../db/controlPlaneSequelize', async (original) => ({
  ...(await original<object>()),
  getControlPlaneSequelize: () => db.current,
}));

import {
  DATA_RETENTION_FIELDS, DEFAULT_DATA_RETENTION, dataRetentionDayOptions, parseDataRetentionSettings,
} from '../../../../shared/api/contracts/settings/dataRetention';
import { API_CATALOG_QUOTA_MAX_WINDOW_SECONDS } from '../../../../shared/api/contracts/api-catalog/types';
import { parseLogRetentionSettings } from '../../../../shared/api/contracts/settings/retention';
import { createControlPlaneSequelize } from '../../../db/controlPlaneSequelize';
import { ensureControlPlaneOwnedTables } from '../../../db/controlPlaneOwnedTables';
import { getApiCatalogModels } from '../../api-catalog/apiCatalogSequelizeModels';
import { getJobModel } from '../../jobs/jobSequelizeModel';
import { listItemKeysInUserFolders } from '../../personal-inbox/personalInboxItemRows';
import { getPersonalInboxItemFolderTagModel } from '../../personal-inbox/personalInboxFolderSequelizeModels';
import { getPersonalInboxItemSeenModel } from '../../personal-inbox/personalInboxSeenSequelizeModels';
import { getUserModel, getUserNotificationModel } from '../../users/userSequelizeModels';
import {
  getWorkflowDeadLetterModel, getWorkflowDefinitionModel, getWorkflowInstanceModel, getWorkflowNodeInstanceModel, getWorkflowRevisionModel,
  getWorkflowTraceModel, getWorkflowWaitModel, getWorkItemAttachmentModel, getWorkItemCommentModel, getWorkItemModel,
} from '../../workflow/workflowSequelizeModels';
import { getArchiveDataModel } from '../archiveSequelizeModels';
import { executeDataRetention } from '../dataRetentionExecutor';

const NOW = new Date('2026-12-26T00:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

describe('dataRetention settings', () => {
  it('fall back to the default for anything that is not an option', () => {
    expect(parseDataRetentionSettings(undefined)).toEqual(DEFAULT_DATA_RETENTION);
    expect(parseDataRetentionSettings({ jobsDoneDays: 1, jobsFailedDays: '365', notificationsReadDays: 0, workflowsDoneDays: 730, x: 5 }))
      .toEqual({ ...DEFAULT_DATA_RETENTION, notificationsReadDays: 0, workflowsDoneDays: 730 });
    for (const field of DATA_RETENTION_FIELDS) expect(dataRetentionDayOptions(field)).toContain(DEFAULT_DATA_RETENTION[field]);
  });

  it('never remove API calls a quota still counts', () => {
    const shortest = Math.min(...dataRetentionDayOptions('apiCallsDays').filter((days) => days > 0));
    expect(shortest * 24 * 60 * 60).toBeGreaterThan(API_CATALOG_QUOTA_MAX_WINDOW_SECONDS);
  });
});

describe('executeDataRetention (#326)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-data-retention-'));
  let sequelize: Sequelize;
  let revisionId: string;

  beforeAll(async () => {
    sequelize = createControlPlaneSequelize({ provider: 'sqlite', url: `file:${path.join(dir, 'control.db').replace(/\\/g, '/')}` });
    db.current = sequelize;
    await ensureControlPlaneOwnedTables(sequelize);
    await getApiCatalogModels().callLog.sync();
    await listItemKeysInUserFolders(['x']);
    await getUserModel().create({ id: '1', username: 'u', passwordHash: '-' } as never);
    const definition = await getWorkflowDefinitionModel().create({ key: 'k', draftDefinitionJson: '{}' } as never);
    const revision = await getWorkflowRevisionModel().create({
      workflowDefinitionId: definition.get('id'), revisionNumber: 1, sourceDraftVersion: 1, definitionJson: '{}',
      actionBindingsJson: '[]', semanticFingerprint: 'f', publicationStatus: 'PUBLISHED', bindingStatus: 'NOT_REQUIRED',
    } as never);
    revisionId = String(revision.get('id'));
  }, 120_000);
  afterAll(async () => {
    await sequelize.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  beforeEach(async () => {
    await getJobModel().destroy({ where: {} });
    await getUserNotificationModel().destroy({ where: {} });
  });

  const run = (jobId: number, deps: Parameters<typeof executeDataRetention>[1] = {}) => executeDataRetention(jobId, {
    now: NOW, settings: DEFAULT_DATA_RETENTION, logSettings: parseLogRetentionSettings(undefined), jsonDirectory: path.join(dir, 'archive'), ...deps,
  });
  const readArchive = (file: string) => gunzipSync(fs.readFileSync(path.join(dir, 'archive', file))).toString('utf8').trim().split('\n').map((line) => JSON.parse(line));

  it('deletes old finished jobs, not open ones or the last run of a scheduled task', async () => {
    const job = (title: string, status: string, age: number, extra: object = {}) => ({
      jobType: 'edge_function', progressMessage: title, status, progress: 0, finishedAt: daysAgo(age), createdAt: daysAgo(age), updatedAt: daysAgo(age), ...extra,
    });
    await getJobModel().bulkCreate([
      job('done old', 'completed', 31), job('done new', 'completed', 29), job('cancelled old', 'cancelled', 31, { finishedAt: null }),
      job('failed 31', 'failed', 31), job('failed old', 'failed', 91), job('waiting', 'pending', 400, { finishedAt: null }), job('running', 'running', 400, { finishedAt: null }),
      job('task first', 'completed', 300, { scheduledTaskId: 't' }), job('task last', 'completed', 200, { scheduledTaskId: 't' }),
    ] as never);
    const titles = async () => (await getJobModel().findAll({ order: [['id', 'ASC']], raw: true })).map((row) => row.progressMessage);

    expect((await run(1, { settings: { ...DEFAULT_DATA_RETENTION, jobsDoneDays: 0, jobsFailedDays: 0 } })).jobs).toEqual({ deleted: 0, limited: false });
    expect((await run(1)).jobs).toEqual({ deleted: 4, limited: false });
    expect(await titles()).toEqual(['done new', 'failed 31', 'waiting', 'running', 'task last']);
  });

  it('goes on in the next run when the limit is reached', async () => {
    await getJobModel().bulkCreate(Array.from({ length: 1100 }, () => ({ jobType: 'x', status: 'completed', finishedAt: daysAgo(40) })) as never);
    expect((await run(1, { maxRows: 500 })).jobs).toEqual({ deleted: 500, limited: true });
    expect((await run(1)).jobs).toEqual({ deleted: 600, limited: false });
  });

  it('deletes old notifications with their inbox rows, not those the user filed', async () => {
    const note = (id: number, age: number, isRead: boolean) => ({
      id: String(id), userId: '1', title: `${id}`, body: '', severity: 'info', source: 's', createdAt: daysAgo(age), readAt: isRead ? daysAgo(age) : null,
    });
    await getUserNotificationModel().bulkCreate([note(1, 91, true), note(2, 89, true), note(3, 91, false), note(4, 181, false), note(5, 200, true), note(6, 200, true)] as never);
    const tags = getPersonalInboxItemFolderTagModel();
    await tags.bulkCreate([{ userId: 1, itemKey: 'alert:5', folderRef: 'user:3' }, { userId: 1, itemKey: 'alert:6', folderRef: 'system:archived' }]);
    await getPersonalInboxItemSeenModel().bulkCreate([{ userId: 1, itemKey: 'alert:1' }, { userId: 1, itemKey: 'alert:2' }]);

    expect((await run(1)).notifications).toEqual({ deleted: 3, limited: false });
    expect((await getUserNotificationModel().findAll({ order: [['id', 'ASC']], raw: true })).map((row) => row.title)).toEqual(['2', '3', '5']);
    expect((await tags.findAll({ raw: true })).map((row) => row.itemKey)).toEqual(['alert:5']);
    expect((await getPersonalInboxItemSeenModel().findAll({ raw: true })).map((row) => row.itemKey)).toEqual(['alert:2']);
  });

  it('archives old API calls before it deletes them, and deletes nothing when the archive fails', async () => {
    const { callLog } = getApiCatalogModels();
    const call = (id: string, age: number) => ({ id, userId: 1, operationId: 'op', approval: 'none', outcome: 'ok', createdAt: daysAgo(age) });
    await callLog.bulkCreate([...Array.from({ length: 700 }, (_, index) => call(`old-${index}`, 181)), call('new', 179)] as never);
    const blocked = path.join(dir, 'not-a-folder');
    fs.writeFileSync(blocked, '');
    await expect(run(7, { jsonDirectory: blocked })).rejects.toThrow();
    expect(await callLog.count()).toBe(701);

    expect((await run(7)).apiCalls).toEqual({ deleted: 700, limited: false });
    expect((await callLog.findAll({ raw: true })).map((row) => row.id)).toEqual(['new']);
    const archived = readArchive('apiCalls-7.jsonl.gz');
    expect(new Set(archived.map((row) => row.id)).size).toBe(700);
    expect(archived[0]).toMatchObject({ operationId: 'op', outcome: 'ok' });
  });

  it('archives a finished workflow run with all its rows; open runs and their subflows stay', async () => {
    const instance = async (status: string, age: number) => String((await getWorkflowInstanceModel().create({
      workflowRevisionId: revisionId, status, contextJson: '{}', inputJson: '{}', startedByType: 'SYSTEM', createdAt: daysAgo(age), updatedAt: daysAgo(age),
    } as never)).get('id'));
    const node = async (workflowInstanceId: string) => String((await getWorkflowNodeInstanceModel().create({ workflowInstanceId, semanticNodeKey: 'n', status: 'SUCCEEDED' } as never)).get('id'));
    const old = await instance('SUCCEEDED', 181);
    const recent = await instance('SUCCEEDED', 179);
    const failed = await instance('FAILED', 200);
    const open = await instance('RUNNING', 900);
    const childOfOpen = await instance('SUCCEEDED', 800);
    const childOfOld = await instance('CANCELLED', 500);
    const oldNode = await node(old);
    await getWorkflowWaitModel().create({ workflowInstanceId: open, owningNodeInstanceId: await node(open), waitType: 'SUBFLOW', childInstanceId: childOfOpen } as never);
    await getWorkflowWaitModel().create({ workflowInstanceId: old, owningNodeInstanceId: oldNode, waitType: 'SUBFLOW', childInstanceId: childOfOld } as never);
    const item = String((await getWorkItemModel().create({
      workflowInstanceId: old, nodeInstanceId: oldNode, workItemType: 'APPROVAL', status: 'COMPLETED', titleText: 'Approve', allowedOutcomesJson: '[]', inputJson: '{}', assignmentEvidenceJson: '{}',
    } as never)).get('id'));
    await getWorkItemCommentModel().create({ workItemId: item, authorUserId: '1', text: 'Fine' } as never);
    await getWorkItemAttachmentModel().create({ workItemId: item, filename: 'a.bin', mimeType: 'x', sizeBytes: 3, data: Buffer.from([1, 2, 255]), uploadedByUserId: '1' } as never);
    await getWorkflowDeadLetterModel().create({ workflowInstanceId: old, nodeInstanceId: oldNode, nodeKey: 'n' } as never);
    await getWorkflowTraceModel().create({ workflowInstanceId: old, sequenceNumber: 1, traceType: 'STARTED', nodeInstanceId: oldNode, actorType: 'SYSTEM', coreEvidenceJson: '{}' } as never);

    expect((await run(9)).workflows).toEqual({ deleted: 2, limited: false });
    expect((await getWorkflowInstanceModel().findAll({ order: [['id', 'ASC']], raw: true })).map((row) => String(row.id))).toEqual([recent, failed, open, childOfOpen]);
    for (const model of [getWorkItemModel(), getWorkItemCommentModel(), getWorkItemAttachmentModel(), getWorkflowDeadLetterModel(), getWorkflowTraceModel()]) {
      expect(await (model as ReturnType<typeof getWorkItemModel>).count()).toBe(0);
    }
    const [parent, child] = readArchive('workflows-9.jsonl.gz');
    expect(parent).toMatchObject({
      instance: { status: 'SUCCEEDED' }, workItems: [{ titleText: 'Approve' }], comments: [{ text: 'Fine' }], deadLetters: [{ nodeKey: 'n' }], traces: [{ traceType: 'STARTED' }],
    });
    expect([...Buffer.from(parent.attachments[0].data, 'base64')]).toEqual([1, 2, 255]);
    expect(String(child.instance.id)).toBe(childOfOld);

    // Into an archive database, twice for one of them: a run that stopped between the copy and the delete.
    const archiveSequelize = createControlPlaneSequelize({ provider: 'sqlite', url: `file:${path.join(dir, 'archive.db').replace(/\\/g, '/')}` });
    try {
      const Archive = getArchiveDataModel(archiveSequelize);
      await Archive.sync();
      await Archive.create({ id: `workflows:${failed}`, payloadJson: '{}', archivedAt: NOW, archiveJobId: 1 });
      const logSettings = parseLogRetentionSettings({ appLogs: { offload: { mode: 'same-type-db', connectionId: 'c' } } });
      const settings = { ...DEFAULT_DATA_RETENTION, workflowsDoneDays: 30, workflowsFailedDays: 30 };
      expect((await run(10, { archiveSequelize, logSettings, settings })).workflows.deleted).toBe(2);
      expect((await Archive.findAll({ order: [['id', 'ASC']], raw: true })).map((row) => row.id)).toEqual([`workflows:${recent}`, `workflows:${failed}`]);
      expect(await getWorkflowInstanceModel().count()).toBe(2);
    } finally {
      await archiveSequelize.close();
    }
  });
});
