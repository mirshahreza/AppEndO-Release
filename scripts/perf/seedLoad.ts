/**
 * #326 — the same test data every time: 1,000 open work items, 200 feedback tickets, 5,000 jobs. Text is made from the
 * row number, so two runs measure the same rows. Only for a throwaway database.
 */
import { buildServerFunctionJobPayload, slimJobListPayloadJson } from '../../src/server/domain/jobs/jobRepository';
import { getJobModel } from '../../src/server/domain/jobs/jobSequelizeModel';
import { getFeedbackModels } from '../../src/server/domain/feedback/feedbackSequelizeModels';
import { resolvedAssigneeOf } from '../../src/server/domain/workflow/workItemRepository';
import {
  getWorkflowDefinitionModel, getWorkflowInstanceModel, getWorkflowNodeInstanceModel, getWorkflowRevisionModel, getWorkItemModel,
} from '../../src/server/domain/workflow/workflowSequelizeModels';

const WORK_ITEMS = 1_000;
const TICKETS = 200;
const JOBS = 5_000;
const BATCH = 200;
const START = Date.UTC(2026, 0, 1);
const at = (index: number): Date => new Date(START + index * 60_000);

const inBatches = async (count: number, insert: (indexes: number[]) => Promise<unknown>): Promise<void> => {
  for (let from = 0; from < count; from += BATCH) {
    await insert(Array.from({ length: Math.min(BATCH, count - from) }, (_, offset) => from + offset));
  }
};

export const seedLoad = async (userId: number): Promise<void> => {
  const definition = await getWorkflowDefinitionModel().create({ key: 'perf', draftDefinitionJson: '{}' } as never);
  const revision = await getWorkflowRevisionModel().create({
    workflowDefinitionId: definition.get('id'), revisionNumber: 1, sourceDraftVersion: 1, definitionJson: '{"nodes":[],"edges":[]}',
    actionBindingsJson: '[]', semanticFingerprint: 'perf', publicationStatus: 'PUBLISHED', bindingStatus: 'NOT_REQUIRED',
  } as never);
  // Ten items per run, a third of them the measured user's, the others other users' or a role's.
  await inBatches(WORK_ITEMS / 10, (runs) => getWorkflowInstanceModel().bulkCreate(runs.map(() => ({
    workflowRevisionId: revision.get('id'), status: 'RUNNING', contextJson: '{}', inputJson: '{}', startedByType: 'SYSTEM',
  })) as never));
  const instances = await getWorkflowInstanceModel().findAll({ attributes: ['id'], order: [['id', 'ASC']], raw: true });
  await inBatches(WORK_ITEMS, (indexes) => getWorkflowNodeInstanceModel().bulkCreate(indexes.map((index) => ({
    workflowInstanceId: instances[Math.floor(index / 10)]!.id, semanticNodeKey: `approve${index % 10}`, status: 'WAITING_HUMAN',
  })) as never));
  const nodes = await getWorkflowNodeInstanceModel().findAll({ attributes: ['id', 'workflowInstanceId'], order: [['id', 'ASC']], raw: true });
  await inBatches(WORK_ITEMS, (indexes) => getWorkItemModel().bulkCreate(indexes.map((index) => {
    const evidence = JSON.stringify(index % 3 === 0
      ? { resolvedType: 'USER', resolvedUserId: userId }
      : index % 3 === 1 ? { resolvedType: 'USER', resolvedUserId: userId + 1 + (index % 50) } : { resolvedType: 'ROLE', resolvedRoleId: 'ADMIN' });
    return {
      workflowInstanceId: nodes[index]!.workflowInstanceId, nodeInstanceId: nodes[index]!.id, workItemType: 'APPROVAL', status: 'OPEN',
      priority: index % 5, allowedOutcomesJson: '["APPROVE","REJECT"]', inputJson: '{}', titleText: `Approve request ${index}`,
      assignmentEvidenceJson: evidence, ...resolvedAssigneeOf(evidence),
    };
  }) as never));
  await inBatches(TICKETS, (indexes) => getFeedbackModels().ticket.bulkCreate(indexes.map((index) => ({
    type: 'BUG', status: index % 4 === 0 ? 'RESOLVED' : 'NEW', title: `Ticket ${index}`, submittedAt: at(index), submitterUserId: userId,
    pageKey: `page-${index % 20}`, createdAt: at(index), updatedAt: at(index),
  })) as never));
  await inBatches(JOBS, (indexes) => getJobModel().bulkCreate(indexes.map((index) => {
    const payloadJson = buildServerFunctionJobPayload({ functionId: `perf-${index % 10}`, userPayload: { text: 'x'.repeat(4_000) } } as never);
    return {
      jobType: 'edge_function', status: index % 20 === 0 ? 'failed' : 'completed', progress: 100, payloadJson,
      listPayloadJson: slimJobListPayloadJson(payloadJson) ?? '{}', attemptCount: 1, maxAttempts: 3,
      queuedAt: at(index), startedAt: at(index), createdAt: at(index), createdBy: String(userId),
    };
  }) as never));
};
