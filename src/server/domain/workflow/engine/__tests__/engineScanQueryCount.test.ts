import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Sequelize, type Transaction } from 'sequelize';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../../../../db/controlPlaneSequelize', async (original) => ({
  ...(await original<object>()),
  getControlPlaneSequelize: () => db.current,
}));

import { ensureControlPlaneOwnedTables } from '../../../../db/controlPlaneOwnedTables';
import { createControlPlaneSequelize } from '../../../../db/controlPlaneSequelize';
import {
  getWorkflowBranchTokenModel, getWorkflowDefinitionModel, getWorkflowInstanceModel, getWorkflowNodeInstanceModel, getWorkflowRevisionModel,
  getWorkflowTraceModel, getWorkflowWaitModel, getWorkItemEscalationModel, getWorkItemModel, getWorkItemTransitionModel,
} from '../../workflowSequelizeModels';
import { cancelAllActiveWaitsForInstanceWithTrace, cascadeCancelChildInstances, closeActiveWorkItemsInTx, resolveEdgeTarget } from '../continuationApply';
import { scanAndRunDueEscalations } from '../workItemEscalationService';

/** The number of statements must not depend on the number of rows (issue #326). */
describe('workflow engine statement counts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-engine-scan-'));
  let sequelize: Sequelize;
  let statements = 0;
  let definitions = 0;

  beforeAll(async () => {
    sequelize = createControlPlaneSequelize({ provider: 'sqlite', url: `file:${path.join(dir, 'control.db').replace(/\\/g, '/')}` });
    db.current = sequelize;
    await ensureControlPlaneOwnedTables(sequelize);
    (sequelize as unknown as { options: { logging: unknown } }).options.logging = () => { statements += 1; };
  }, 120_000);
  afterAll(async () => {
    await sequelize.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  beforeEach(async () => {
    await getWorkItemEscalationModel().destroy({ where: {} });
    await getWorkItemTransitionModel().destroy({ where: {} });
    await getWorkItemModel().destroy({ where: {} });
    await getWorkflowWaitModel().destroy({ where: {} });
  });

  const seed = async (count: number, escalationAfterMs?: number) => {
    definitions += 1;
    const definition = await getWorkflowDefinitionModel().create({ key: `d${definitions}`, draftDefinitionJson: '{}' } as never);
    const nodeDefs = Array.from({ length: count }, (_, index) => ({
      kind: 'WORK_ITEM', key: `approve${index}`,
      ...(escalationAfterMs === undefined ? {} : {
        escalationPolicy: { steps: [{ key: 's1', trigger: { type: 'AFTER_OPEN_MS', afterMs: escalationAfterMs }, maxExecutions: 1, action: { type: 'RAISE_PRIORITY', priority: 5 } }] },
      }),
    }));
    const revision = await getWorkflowRevisionModel().create({
      workflowDefinitionId: definition.get('id'), revisionNumber: 1, sourceDraftVersion: 1,
      definitionJson: JSON.stringify({ nodes: nodeDefs, edges: [] }), actionBindingsJson: '[]',
      semanticFingerprint: 'f', publicationStatus: 'PUBLISHED', bindingStatus: 'NOT_REQUIRED',
    } as never);
    const instance = await getWorkflowInstanceModel().create({
      workflowRevisionId: revision.get('id'), status: 'RUNNING', contextJson: '{}', inputJson: '{}', startedByType: 'SYSTEM',
    } as never);
    const instanceId = String(instance.get('id'));
    await getWorkflowNodeInstanceModel().bulkCreate(Array.from({ length: count }, (_, index) => ({
      workflowInstanceId: instanceId, semanticNodeKey: `approve${index}`, status: 'WAITING',
    })) as never);
    const nodes = await getWorkflowNodeInstanceModel().findAll({ where: { workflowInstanceId: instanceId }, raw: true });
    await getWorkItemModel().bulkCreate(nodes.map((row) => ({
      workflowInstanceId: instanceId, nodeInstanceId: row.id, workItemType: 'APPROVAL', status: 'OPEN', priority: 0,
      allowedOutcomesJson: '[]', inputJson: '{}', titleText: 't',
    })) as never);
    await getWorkflowWaitModel().bulkCreate(nodes.map((row) => ({
      workflowInstanceId: instanceId, owningNodeInstanceId: row.id, waitType: 'EVENT', status: 'ACTIVE', eventName: 'e',
    })) as never);
    return Number(instanceId);
  };

  const count = async (run: () => Promise<unknown>) => {
    statements = 0;
    await run();
    return statements;
  };
  const inTx = (run: (tx: Transaction) => Promise<unknown>) => sequelize.transaction(run);

  it('scans work items without an escalation policy with two statements', async () => {
    await seed(10);
    expect(await count(scanAndRunDueEscalations)).toBe(2);
    // The parsed definition is remembered.
    expect(await count(scanAndRunDueEscalations)).toBe(1);
  });

  it('scans 5 and 200 items that are not due with the same number of statements', async () => {
    await seed(5, 3_600_000);
    const few = await count(async () => expect((await scanAndRunDueEscalations()).workItemsScanned).toBe(5));
    await getWorkItemModel().destroy({ where: {} });
    await seed(200, 3_600_000);
    const many = await count(async () => expect((await scanAndRunDueEscalations()).workItemsScanned).toBe(200));
    expect(many).toBe(few);
  });

  it('runs a due step once, up to its limit', async () => {
    await seed(3, -1000);
    expect((await scanAndRunDueEscalations()).stepsExecuted).toBe(3);
    expect((await scanAndRunDueEscalations()).stepsExecuted).toBe(0);
  });

  it('cancels 1 and 100 waits and work items with the same number of statements, traces in order', async () => {
    const one = await seed(1);
    const many = await seed(100);
    const cancel = (id: number) => inTx(async (tx) => {
      await closeActiveWorkItemsInTx(tx, id, 'TEST');
      await cancelAllActiveWaitsForInstanceWithTrace(tx, id, 'test');
    });
    const forOne = await count(() => cancel(one));
    expect(await count(() => cancel(many))).toBe(forOne);

    const traces = await getWorkflowTraceModel().findAll({ where: { workflowInstanceId: String(many) }, order: [['sequenceNumber', 'ASC']], raw: true });
    expect(traces).toHaveLength(200);
    const first = traces[0]!.sequenceNumber;
    expect(traces.map((row) => row.sequenceNumber)).toEqual(traces.map((_, index) => first + index));
    expect(traces.slice(0, 100).every((row) => row.traceType === 'WORK_ITEM_CANCELLED')).toBe(true);
    expect(traces.slice(100).every((row) => row.traceType === 'WAIT_CANCELLED')).toBe(true);
    expect(JSON.parse(traces[199]!.coreEvidenceJson)).toMatchObject({ winnerReason: 'test', owningNodeKey: 'approve99', waitType: 'EVENT' });
    const instance = await getWorkflowInstanceModel().findOne({ where: { id: String(many) }, raw: true });
    expect(instance!.nextTraceSequenceNumber).toBe(first + 200);
  });

  it('cancels 1 and 50 sibling branches with the same number of statements, traces in branch order', async () => {
    const seedBranches = async (siblings: number) => {
      const id = String(await seed(siblings + 2));
      const rows = await getWorkflowNodeInstanceModel().findAll({ where: { workflowInstanceId: id }, order: [['id', 'ASC']], raw: true });
      const join = rows.pop()!;
      await getWorkflowNodeInstanceModel().update({ status: 'PENDING' }, { where: { id: join.id } });
      await getWorkflowWaitModel().destroy({ where: { owningNodeInstanceId: join.id } });
      const tokens: string[] = [];
      // Tokens are made from the last node to the first, so node order and branch order differ.
      for (const row of [...rows].reverse()) {
        const token = await getWorkflowBranchTokenModel().create({
          workflowInstanceId: id, splitNodeKey: 's', joinNodeKey: join.semanticNodeKey, branchEdgeKey: row.semanticNodeKey, status: 'ACTIVE',
        } as never);
        tokens.push(String(token.get('id')));
        await getWorkflowNodeInstanceModel().update({ branchTokenId: String(token.get('id')) }, { where: { id: row.id } });
      }
      return { id, join, arriving: tokens[0]!, siblingKeys: rows.slice(0, -1).map((row) => row.semanticNodeKey).reverse() };
    };
    const arrive = ({ id, join, arriving }: Awaited<ReturnType<typeof seedBranches>>) => inTx((tx) => resolveEdgeTarget(tx, {
      workflowInstanceId: Number(id), edgeKey: 'e', targetNodeKey: join.semanticNodeKey, targetIsJoin: true,
      join: { mode: 'ANY', cancelRemaining: true }, sourceBranchTokenId: Number(arriving),
    }));
    const one = await seedBranches(1);
    const many = await seedBranches(50);
    const forOne = await count(() => arrive(one));
    expect(await count(() => arrive(many))).toBe(forOne);

    const traces = await getWorkflowTraceModel().findAll({ where: { workflowInstanceId: many.id }, order: [['sequenceNumber', 'ASC']], raw: true });
    const cancelled = traces.filter((row) => row.traceType === 'WAIT_CANCELLED').map((row) => JSON.parse(row.coreEvidenceJson).owningNodeKey);
    expect(cancelled).toEqual(many.siblingKeys);
    expect(traces.at(-1)!.traceType).toBe('PARALLEL_SIBLINGS_CANCELLED');
    expect(await getWorkflowBranchTokenModel().count({ where: { workflowInstanceId: many.id, status: 'CANCELLED' } })).toBe(50);
    expect(await getWorkflowNodeInstanceModel().count({ where: { workflowInstanceId: many.id, status: 'CANCELLED' } })).toBe(50);
  });

  it('spends no statement on the finished children of a cancelled parent', async () => {
    const parentOf = async (finished: number) => {
      const parent = await seed(finished + 1);
      const waits = await getWorkflowWaitModel().findAll({ where: { workflowInstanceId: String(parent) }, raw: true });
      const parentRow = await getWorkflowInstanceModel().findOne({ where: { id: String(parent) }, raw: true });
      const children: string[] = [];
      for (const [index, wait] of waits.entries()) {
        const child = await getWorkflowInstanceModel().create({
          workflowRevisionId: parentRow!.workflowRevisionId, status: index === 0 ? 'RUNNING' : 'SUCCEEDED', contextJson: '{}', inputJson: '{}', startedByType: 'WORKFLOW',
        } as never);
        children.push(String(child.get('id')));
        await getWorkflowWaitModel().update({ waitType: 'SUBFLOW', childInstanceId: String(child.get('id')) }, { where: { id: wait.id } });
      }
      return { parent, children };
    };
    const few = await parentOf(1);
    const many = await parentOf(40);
    const forFew = await count(() => inTx((tx) => cascadeCancelChildInstances(tx, few.parent)));
    expect(await count(() => inTx((tx) => cascadeCancelChildInstances(tx, many.parent)))).toBe(forFew);
    const statuses = await getWorkflowInstanceModel().findAll({ where: { id: many.children }, attributes: ['status'], order: [['id', 'ASC']], raw: true });
    expect(statuses.map((row) => row.status)).toEqual(['CANCELLED', ...Array(40).fill('SUCCEEDED')]);
  });
});
