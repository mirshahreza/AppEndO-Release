import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { QueryTypes, type Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../../../../db/controlPlaneSequelize', async (original) => ({
  ...(await original<object>()),
  getControlPlaneSequelize: () => db.current,
}));
vi.mock('../../../../services/jobs/jobWorker.service', () => ({ wakeJobWorker: () => undefined }));
vi.mock('../../../users/userQueryHelpers', async (original) => ({ ...(await original<object>()), loadUserIdsWithRole: async () => [7, 70, 71] }));

import { ensureControlPlaneOwnedTables } from '../../../../db/controlPlaneOwnedTables';
import { createControlPlaneSequelize } from '../../../../db/controlPlaneSequelize';
import { ensureScheduleAndAssigneeColumns } from '../../../../db/controlPlaneScheduleAssigneePatches';
import {
  buildServerFunctionJobPayload, enqueueAgentTaskJob, enqueueScheduledCronJob, enqueueServerFunctionJob, findJobByCronSlot, findLastJobForScheduledTask,
  listRecentJobs, retryFailedJob,
} from '../../../jobs/jobRepository';
import { getJobModel } from '../../../jobs/jobSequelizeModel';
import {
  getWorkflowDefinitionModel, getWorkflowInstanceModel, getWorkflowNodeInstanceModel, getWorkflowRevisionModel, getWorkItemModel,
} from '../../workflowSequelizeModels';
import { sweepLogRetentionOnce } from '../../../../services/logRetentionSweep';
import { resolvedAssigneeOf } from '../../workItemRepository';
import { listActiveWorkItemInbox, listWorkItemInbox, pageWorkItemInbox } from '../workItemInboxService';
import { resolveShortestQueueAssignment } from '../workItemService';

describe('inbox and cron slot reads (#326)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-inbox-cron-'));
  let sequelize: Sequelize;

  beforeAll(async () => {
    sequelize = createControlPlaneSequelize({ provider: 'sqlite', url: `file:${path.join(dir, 'control.db').replace(/\\/g, '/')}` });
    db.current = sequelize;
    await ensureControlPlaneOwnedTables(sequelize);
  }, 120_000);
  afterAll(async () => {
    await sequelize.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const seedInstance = async (key: string) => {
    const definition = await getWorkflowDefinitionModel().create({ key, draftDefinitionJson: '{}' } as never);
    const revision = await getWorkflowRevisionModel().create({
      workflowDefinitionId: definition.get('id'), revisionNumber: 1, sourceDraftVersion: 1, definitionJson: '{}',
      actionBindingsJson: '[]', semanticFingerprint: 'f', publicationStatus: 'PUBLISHED', bindingStatus: 'NOT_REQUIRED',
    } as never);
    const instance = await getWorkflowInstanceModel().create({
      workflowRevisionId: revision.get('id'), status: 'RUNNING', contextJson: '{}', inputJson: '{}', startedByType: 'SYSTEM',
    } as never);
    return instance;
  };
  type Seed = { titleText: string; status?: string; evidence: Record<string, unknown>; claimedByUserId?: string | null; priority?: number; completedAt?: Date };
  const seedItems = async (instance: { get: (key: string) => unknown }, items: readonly Seed[]) => {
    const nodes = await getWorkflowNodeInstanceModel().bulkCreate(items.map((_, index) => ({
      workflowInstanceId: instance.get('id'), semanticNodeKey: `n${index}`, status: 'WAITING',
    })) as never);
    const last = Number((await getWorkflowNodeInstanceModel().max('id')));
    await getWorkItemModel().bulkCreate(items.map(({ evidence, ...item }, index) => ({
      workflowInstanceId: instance.get('id'), nodeInstanceId: String(last - nodes.length + 1 + index), workItemType: 'APPROVAL', status: 'OPEN', priority: 0,
      allowedOutcomesJson: '[]', inputJson: '{}', assignmentEvidenceJson: JSON.stringify(evidence), ...resolvedAssigneeOf(JSON.stringify(evidence)), ...item,
    })) as never);
  };

  it('gives each user exactly their own work items', async () => {
    const instance = await seedInstance('inbox');
    const rows = [
      ['mine', 'OPEN', { resolvedType: 'USER', resolvedUserId: 7 }, null],
      ['user 70', 'OPEN', { resolvedType: 'USER', resolvedUserId: 70 }, null],
      ['role', 'OPEN', { resolvedType: 'ROLE', resolvedRoleId: 'A_[B]"%' }, null],
      ['like role', 'OPEN', { resolvedType: 'ROLE', resolvedRoleId: 'AxxBx"x' }, null],
      ['claimed', 'CLAIMED', { resolvedType: 'ROLE', resolvedRoleId: 'X' }, '7'],
      ['claimed by 70', 'CLAIMED', { resolvedType: 'USER', resolvedUserId: 7 }, '70'],
    ] as const;
    await seedItems(instance, rows.map(([titleText, status, evidence, claimedByUserId]) => ({ titleText, status, evidence, claimedByUserId })));
    const actor = { userId: 7, roles: ['A_[B]"%'] };
    const titles = (items: Array<{ titleText: string }>) => items.map((item) => item.titleText);
    const active = await listActiveWorkItemInbox(actor);
    expect([titles(active.assigned), titles(active.claimed), titles(active.claimable)]).toEqual([['mine'], ['claimed'], ['role']]);
    expect(titles(await listWorkItemInbox('MINE_ASSIGNED', actor))).toEqual(['mine']);
    expect(titles(await listWorkItemInbox('MINE_CLAIMED', actor))).toEqual(['claimed']);
    expect(titles(await listWorkItemInbox('AVAILABLE_TO_CLAIM', actor))).toEqual(['role']);
    expect(await listWorkItemInbox('AVAILABLE_TO_CLAIM', { userId: 7, roles: [] })).toEqual([]);
  });

  it('pages a big bucket in the database, with the filters applied before the page', async () => {
    const instance = await seedInstance('paging');
    await seedItems(instance, Array.from({ length: 1_000 }, (_, index) => ({
      titleText: `item ${index}`, evidence: { resolvedType: 'ROLE', resolvedRoleId: index % 2 ? 'EVEN' : 'POOL' }, priority: index < 10 ? 5 : 0,
    })));
    const actor = { userId: 7, roles: ['POOL'] };
    const first = await pageWorkItemInbox('AVAILABLE_TO_CLAIM', actor, {}, { offset: 0, limit: 20 });
    const second = await pageWorkItemInbox('AVAILABLE_TO_CLAIM', actor, {}, { offset: 20, limit: 20 });
    expect([first.total, first.items.length, first.items.filter((item) => item.priority === 5).length]).toEqual([500, 20, 5]);
    expect(new Set([...first.items, ...second.items].map((item) => item.id)).size).toBe(40);
    expect((await pageWorkItemInbox('AVAILABLE_TO_CLAIM', actor, { priorityMin: 1 }, { offset: 0, limit: 3 }))).toMatchObject({ total: 5, items: { length: 3 } });
    expect((await pageWorkItemInbox('AVAILABLE_TO_CLAIM', actor, { priorityMin: Number.NaN }, { offset: 0, limit: 1 })).total).toBe(500);

    const plan = await sequelize.query<{ detail: string }>(
      "EXPLAIN QUERY PLAN SELECT id FROM base_work_items WHERE status IN ('OPEN') AND resolved_role_id IN ('POOL') ORDER BY priority DESC, created_at ASC, id ASC LIMIT 20",
      { type: QueryTypes.SELECT },
    );
    expect(plan.map((row) => row.detail).join(' ')).toMatch(/idx_base_work_items_resolved_role_inbox/);
    expect(plan.map((row) => row.detail).join(' ')).not.toMatch(/TEMP B-TREE/);
  });

  it('shows a finished item to its user however many items others finished', async () => {
    const instance = await seedInstance('recent');
    const completedAt = new Date();
    await seedItems(instance, [
      ...Array.from({ length: 600 }, (_, index) => ({ titleText: `other ${index}`, status: 'COMPLETED', evidence: { resolvedType: 'USER', resolvedUserId: 900 }, claimedByUserId: '900', priority: 9, completedAt })),
      { titleText: 'mine, done', status: 'COMPLETED', evidence: { resolvedType: 'ROLE', resolvedRoleId: 'X' }, claimedByUserId: '901', completedAt },
      { titleText: 'mine, cancelled', status: 'CANCELLED', evidence: { resolvedType: 'USER', resolvedUserId: 901 }, completedAt },
      { titleText: 'mine, long ago', status: 'COMPLETED', evidence: { resolvedType: 'USER', resolvedUserId: 901 }, completedAt: new Date(0) },
    ]);
    const recent = await listWorkItemInbox('MINE_RECENT', { userId: 901, roles: [] });
    expect(recent.map((item) => item.titleText).sort()).toEqual(['mine, cancelled', 'mine, done']);
  });

  it('gives the next item to the member with the shortest queue', async () => {
    // So far user 7 has one assigned, one claimed; user 70 has one assigned, one claimed; user 71 has none.
    const pick = async () => (await resolveShortestQueueAssignment('ANY')).evidence as { resolvedUserId?: number; chosenQueueDepth?: number };
    expect(await pick()).toMatchObject({ resolvedUserId: 71, chosenQueueDepth: 0 });
    const instance = await seedInstance('queue');
    // Assigned to and claimed by the same user counts once.
    await seedItems(instance, [1, 2].map((n) => ({ titleText: `q${n}`, status: 'CLAIMED', evidence: { resolvedType: 'USER', resolvedUserId: 71 }, claimedByUserId: '71' })));
    expect(await pick()).toMatchObject({ resolvedUserId: 70, chosenQueueDepth: 2 });
  });

  it('keeps the user of a SHORTEST_QUEUE assignment, not the role it was picked from', () => {
    expect(resolvedAssigneeOf(JSON.stringify({ resolvedType: 'USER', resolvedUserId: 7, resolvedRoleId: 'R' }))).toEqual({ resolvedUserId: '7', resolvedRoleId: null });
    expect(resolvedAssigneeOf('not json')).toEqual({ resolvedUserId: null, resolvedRoleId: null });
  });

  it('finds the slot of a task with more than 500 earlier runs', async () => {
    const payload = (scheduledTaskId: string, cronSlot: string) => buildServerFunctionJobPayload({ functionId: 'f', metadata: { scheduledTaskId, cronSlot } } as never);
    await getJobModel().bulkCreate(Array.from({ length: 520 }, (_, index) => ({
      jobType: 'edge_function', status: 'completed', progress: 100, payloadJson: payload('task-1', `slot-${index}`), scheduledTaskId: 'task-1', cronSlot: `slot-${index}`,
      queuedAt: new Date(), attemptCount: 1, maxAttempts: 3,
    })) as never);
    const input = { functionId: 'f', scheduledTaskId: 'task-1', cronSlot: '2026-01-01T00:00', metadata: { scheduledTaskId: 'task-1', cronSlot: '2026-01-01T00:00' } } as never;
    const first = await enqueueScheduledCronJob(input);
    const second = await enqueueScheduledCronJob(input);
    expect([first.created, second]).toEqual([true, { jobId: first.jobId, created: false }]);
    await getJobModel().create({ jobType: 'edge_function', status: 'pending', progress: 0, payloadJson: payload('task-10', 's'), scheduledTaskId: 'task-10', cronSlot: 's', queuedAt: new Date(), attemptCount: 0, maxAttempts: 3 } as never);
    expect((await findLastJobForScheduledTask('task-1'))?.id).toBe(first.jobId);
  });

  it('makes one job when a slot is enqueued many times at once', async () => {
    const slot = { scheduledTaskId: 'task-2', cronSlot: '2026-01-01T00:00:00.000Z' };
    const results = await Promise.all(Array.from({ length: 8 }, () => enqueueScheduledCronJob({ functionId: 'f', metadata: { source: 'scheduled' }, ...slot })));
    expect(new Set(results.map((result) => result.jobId)).size).toBe(1);
    expect(results.filter((result) => result.created)).toHaveLength(1);
    expect(await getJobModel().count({ where: { scheduledTaskId: 'task-2' } })).toBe(1);
  });

  it('lets a retry and a manual run of the task in beside the job of the slot', async () => {
    const { jobId } = await enqueueScheduledCronJob({ functionId: 'f', scheduledTaskId: 'task-3', cronSlot: 'slot' });
    await getJobModel().update({ status: 'failed' }, { where: { id: String(jobId) } });
    const retried = await retryFailedJob(jobId);
    const manual = await enqueueServerFunctionJob({ functionId: 'f', metadata: { scheduledTaskId: 'task-3', trigger: 'manual' } });
    expect((await findJobByCronSlot('task-3', 'slot'))?.id).toBe(jobId);
    expect(retried).toBeGreaterThan(jobId);
    expect((await findLastJobForScheduledTask('task-3'))?.id).toBe(manual);
  });

  it('lists jobs without reading their payload, except for jobs an older version wrote', async () => {
    const chat = await enqueueAgentTaskJob({
      taskId: 't-1', attemptId: 'a', actorUserId: 5, mode: 'agent', executionProfile: 'p', useEngineeringPipeline: false,
      title: 'Export', messages: [{ role: 'user', content: 'x'.repeat(1000) }],
    } as never);
    const statements: string[] = [];
    const options = (sequelize as unknown as { options: { logging: unknown } }).options;
    options.logging = (sql: string) => statements.push(sql);
    try {
      expect((await listRecentJobs(1))[0]).toMatchObject({ id: chat, payload_json: JSON.stringify({ title: 'Export', taskId: 't-1' }), result_json: null });
      expect(statements).toHaveLength(1);
      expect(statements[0]).not.toMatch(/[^_]payload_json/);
      await getJobModel().update({ listPayloadJson: null }, { where: { id: String(chat) } });
      expect((await listRecentJobs(1))[0]!.payload_json).toBe(JSON.stringify({ title: 'Export', taskId: 't-1' }));
    } finally {
      options.logging = false;
    }
  });

  it('archives logs once a day, whoever leads', async () => {
    const now = new Date();
    expect(await sweepLogRetentionOnce(now)).toBe(true);
    expect(await sweepLogRetentionOnce(now)).toBe(false);
    expect((await listRecentJobs(100)).filter((job) => job.job_type === 'log_retention')).toMatchObject([{ status: 'pending', payload_json: null }]);
    expect(await sweepLogRetentionOnce(new Date(now.getTime() + 25 * 60 * 60 * 1000))).toBe(true);
  });
});

describe('upgrade of a database without the assignee and schedule columns (#326)', () => {
  it('adds the columns and indexes and fills them from the JSON, once', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-upgrade-'));
    const old = createControlPlaneSequelize({ provider: 'sqlite', url: `file:${path.join(dir, 'control.db').replace(/\\/g, '/')}` });
    db.current = old;
    try {
      await ensureControlPlaneOwnedTables(old);
      for (const index of ['idx_jobs_type_started', 'idx_base_workflow_waits_child_instance', 'idx_jobs_scheduled_task', 'uq_jobs_scheduled_task_slot', 'idx_base_work_items_resolved_user_inbox', 'idx_base_work_items_resolved_role_inbox']) await old.query(`DROP INDEX ${index}`);
      for (const column of ['scheduled_task_id', 'cron_slot', 'list_payload_json']) await old.query(`ALTER TABLE base_jobs DROP COLUMN ${column}`);
      for (const column of ['resolved_user_id', 'resolved_role_id']) await old.query(`ALTER TABLE base_work_items DROP COLUMN ${column}`);
      await old.query('PRAGMA foreign_keys = OFF');
      const insertJob = (metadata: Record<string, unknown>) => old.query(
        "INSERT INTO base_jobs (job_type, status, payload_json) VALUES ('edge_function', 'completed', ?)",
        { replacements: [JSON.stringify({ functionId: 'f', userPayload: {}, metadata, title: 'f' })] },
      );
      await insertJob({ scheduledTaskId: 't', cronSlot: 's1' });
      await insertJob({ scheduledTaskId: 't', cronSlot: 's1' });
      await insertJob({ scheduledTaskId: 't', cronSlot: 's1', retriedFromJobId: 1 });
      await insertJob({ source: 'manual' });
      await old.query(
        "INSERT INTO base_work_items (workflow_instance_id, node_instance_id, work_item_type, status, allowed_outcomes_json, input_json, title_text, assignment_evidence_json) VALUES (1, 1, 'A', 'OPEN', '[]', '{}', 'old', ?)",
        { replacements: [JSON.stringify({ resolvedType: 'ROLE', resolvedRoleId: 'R' })] },
      );

      await ensureScheduleAndAssigneeColumns('sqlite');
      await ensureScheduleAndAssigneeColumns('sqlite');

      const added = await old.query<{ name: string }>("SELECT name FROM sqlite_master WHERE name IN ('idx_jobs_type_started', 'idx_base_workflow_waits_child_instance')", { type: QueryTypes.SELECT });
      expect(added).toHaveLength(2);
      const jobs = await old.query<{ scheduled_task_id: string; cron_slot: string }>('SELECT scheduled_task_id, cron_slot FROM base_jobs ORDER BY id', { type: QueryTypes.SELECT });
      expect(jobs.map((job) => [job.scheduled_task_id, job.cron_slot])).toEqual([['t', 's1'], ['t', null], ['t', null], [null, null]]);
      expect((await listWorkItemInbox('AVAILABLE_TO_CLAIM', { userId: 1, roles: ['R'] })).map((item) => item.titleText)).toEqual(['old']);
    } finally {
      await old.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
