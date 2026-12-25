import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../../../../db/controlPlaneSequelize', async (original) => ({
  ...(await original<object>()),
  getControlPlaneSequelize: () => db.current,
}));
vi.mock('../../../../services/jobs/jobWorker.service', () => ({ wakeJobWorker: () => undefined }));

import { ensureControlPlaneOwnedTables } from '../../../../db/controlPlaneOwnedTables';
import { createControlPlaneSequelize } from '../../../../db/controlPlaneSequelize';
import { buildServerFunctionJobPayload, enqueueScheduledCronJob, findLastJobForScheduledTask } from '../../../jobs/jobRepository';
import {
  getWorkflowDefinitionModel, getWorkflowInstanceModel, getWorkflowNodeInstanceModel, getWorkflowRevisionModel, getWorkItemModel,
} from '../../workflowSequelizeModels';
import { listActiveWorkItemInbox, listWorkItemInbox } from '../workItemInboxService';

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

  it('gives each user exactly their own work items', async () => {
    const definition = await getWorkflowDefinitionModel().create({ key: 'inbox', draftDefinitionJson: '{}' } as never);
    const revision = await getWorkflowRevisionModel().create({
      workflowDefinitionId: definition.get('id'), revisionNumber: 1, sourceDraftVersion: 1, definitionJson: '{}',
      actionBindingsJson: '[]', semanticFingerprint: 'f', publicationStatus: 'PUBLISHED', bindingStatus: 'NOT_REQUIRED',
    } as never);
    const instance = await getWorkflowInstanceModel().create({
      workflowRevisionId: revision.get('id'), status: 'RUNNING', contextJson: '{}', inputJson: '{}', startedByType: 'SYSTEM',
    } as never);
    const rows = [
      ['mine', 'OPEN', { resolvedType: 'USER', resolvedUserId: 7 }, null],
      ['user 70', 'OPEN', { resolvedType: 'USER', resolvedUserId: 70 }, null],
      ['role', 'OPEN', { resolvedType: 'ROLE', resolvedRoleId: 'A_[B]"%' }, null],
      ['like role', 'OPEN', { resolvedType: 'ROLE', resolvedRoleId: 'AxxBx"x' }, null],
      ['claimed', 'CLAIMED', { resolvedType: 'ROLE', resolvedRoleId: 'X' }, '7'],
      ['claimed by 70', 'CLAIMED', { resolvedType: 'USER', resolvedUserId: 7 }, '70'],
    ] as const;
    for (const [titleText, status, evidence, claimedByUserId] of rows) {
      const node = await getWorkflowNodeInstanceModel().create({ workflowInstanceId: instance.get('id'), semanticNodeKey: titleText, status: 'WAITING' } as never);
      await getWorkItemModel().create({
        workflowInstanceId: instance.get('id'), nodeInstanceId: node.get('id'), workItemType: 'APPROVAL', status, priority: 0,
        allowedOutcomesJson: '[]', inputJson: '{}', titleText, claimedByUserId, assignmentEvidenceJson: JSON.stringify(evidence),
      } as never);
    }
    const actor = { userId: 7, roles: ['A_[B]"%'] };
    const titles = (items: Array<{ titleText: string }>) => items.map((item) => item.titleText);
    const active = await listActiveWorkItemInbox(actor);
    expect([titles(active.assigned), titles(active.claimed), titles(active.claimable)]).toEqual([['mine'], ['claimed'], ['role']]);
    expect(titles(await listWorkItemInbox('MINE_ASSIGNED', actor))).toEqual(['mine']);
    expect(titles(await listWorkItemInbox('MINE_CLAIMED', actor))).toEqual(['claimed']);
    expect(titles(await listWorkItemInbox('AVAILABLE_TO_CLAIM', actor))).toEqual(['role']);
    expect(await listWorkItemInbox('AVAILABLE_TO_CLAIM', { userId: 7, roles: [] })).toEqual([]);
  });

  it('finds the slot of a task with more than 500 earlier runs', async () => {
    const payload = (scheduledTaskId: string, cronSlot: string) => buildServerFunctionJobPayload({ functionId: 'f', metadata: { scheduledTaskId, cronSlot } } as never);
    const { getJobModel } = await import('../../../jobs/jobSequelizeModel');
    await getJobModel().bulkCreate(Array.from({ length: 520 }, (_, index) => ({
      jobType: 'edge_function', status: 'completed', progress: 100, payloadJson: payload('task-1', `slot-${index}`),
      queuedAt: new Date(), attemptCount: 1, maxAttempts: 3,
    })) as never);
    const input = { functionId: 'f', scheduledTaskId: 'task-1', cronSlot: '2026-01-01T00:00', metadata: { scheduledTaskId: 'task-1', cronSlot: '2026-01-01T00:00' } } as never;
    const first = await enqueueScheduledCronJob(input);
    const second = await enqueueScheduledCronJob(input);
    expect([first.created, second]).toEqual([true, { jobId: first.jobId, created: false }]);
    await getJobModel().create({ jobType: 'edge_function', status: 'pending', progress: 0, payloadJson: payload('task-10', 's'), queuedAt: new Date(), attemptCount: 0, maxAttempts: 3 } as never);
    expect((await findLastJobForScheduledTask('task-1'))?.id).toBe(first.jobId);
  });
});
