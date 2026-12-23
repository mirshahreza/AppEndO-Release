import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const step = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock('../../../../services/ai/workflowAgentSteps.service', () => ({ runWorkflowAgentStep: step.run }));

import { bootstrapWorkflowE2eEnvironment, createTestWorkflowDefinition, isDatabaseReachable, shutdownWorkflowE2eEnvironment } from '../../../../test/workflowE2eTestHarness';
import { registerCoreActionPack } from '../../actions/corePack';
import { publishWorkflowDefinition } from '../../publication/workflowPublicationService';
import { listAttemptsForNode } from '../../workflowExecutionAttemptRepository';
import { claimReadyOrRetryingNode, getNodeInstanceByOccurrence, wakeWaitingActionNode } from '../../workflowNodeInstanceRepository';
import { getWorkflowInstanceById } from '../../workflowInstanceRepository';
import { dispatchNode } from '../dispatchService';
import { recoverExpiredActionAttempt } from '../recoveryService';
import { startWorkflowInstance } from '../startService';
import { actionNode, baseModel, endNode, lit, mappingOf, nodeOutput, unconditionalEdge } from './fixtures';

/** #203 — an ACTION node that waits for its agent run without a lease, and goes on when it is woken. */

const dbReady = await isDatabaseReachable();
registerCoreActionPack();

const start = async () => {
  const model = baseModel({
    nodes: [
      actionNode('ask', {
        actionRef: { type: 'EXACT_PROVIDER', action: { actionKey: 'ai.agent-step', actionVersion: '1' }, providerId: 'core', providerVersion: '1' },
        input: mappingOf({ title: lit('Read'), instructions: lit('Read it.'), operations: lit({ 'a.b': {} }) }),
        retryPolicy: { maxAttempts: 1, strategy: 'FIXED', initialDelayMs: 0, retryOn: [] },
      }),
      endNode('end-1', mappingOf({ text: nodeOutput('ask', ['text']) })),
    ],
    edges: [unconditionalEdge('e1', 'ask', 'end-1')],
    start: { type: 'MANUAL_API', targetNodeKey: 'ask' },
  });
  const definition = await createTestWorkflowDefinition({ key: `agent-step-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, draftDefinitionJson: JSON.stringify(model) });
  const { revision } = await publishWorkflowDefinition(definition.id, definition.draftVersion);
  expect(revision.publicationStatus).toBe('PUBLISHED');
  const { instance } = await startWorkflowInstance({ workflowRevisionId: revision.id, input: {}, startedByType: 'USER', startedById: 1 });
  return { instance, node: () => getNodeInstanceByOccurrence(instance.id, 'ask').then((node) => node!) };
};

describe.skipIf(!dbReady)('agent step in the engine (real DB)', () => {
  let pool: Awaited<ReturnType<typeof bootstrapWorkflowE2eEnvironment>>['pool'];
  beforeAll(async () => { ({ pool } = await bootstrapWorkflowE2eEnvironment()); });
  afterAll(async () => { await shutdownWorkflowE2eEnvironment(pool); });
  beforeEach(() => { step.run.mockReset().mockResolvedValue({ status: 'WAITING' }); });

  it('waits without a lease, and goes on with the same attempt when it is woken', async () => {
    const { instance, node } = await start();
    expect(await dispatchNode({ nodeInstanceId: (await node()).id, leaseOwnerId: 'w' })).toMatchObject({ status: 'DISPATCHED', decision: { kind: 'ACTION_WAITING' } });
    expect(await node()).toMatchObject({ status: 'WAITING', leaseOwnerId: null });
    expect((await getWorkflowInstanceById(instance.id))!.status).toBe('RUNNING');
    expect(await wakeWaitingActionNode((await node()).id)).toBe(true);
    expect(await wakeWaitingActionNode((await node()).id)).toBe(false);

    step.run.mockResolvedValue({ status: 'SUCCEEDED', output: { text: 'done', stepId: 's' } });
    await dispatchNode({ nodeInstanceId: (await node()).id, leaseOwnerId: 'w' });
    expect((await node()).status).toBe('SUCCEEDED');
    const attempts = await listAttemptsForNode((await node()).id);
    expect(attempts.map((attempt) => attempt.status)).toEqual(['SUCCEEDED']);
    expect(step.run.mock.calls[0]![0]).toMatchObject({ canWait: true });
    expect(step.run.mock.calls[1]![0].logicalInvocationId).toBe(step.run.mock.calls[0]![0].logicalInvocationId);
  });

  it('is asked again after a server stopped in the middle of a dispatch', async () => {
    const { node } = await start();
    await dispatchNode({ nodeInstanceId: (await node()).id, leaseOwnerId: 'w' });
    await wakeWaitingActionNode((await node()).id);
    const ready = await node();
    await claimReadyOrRetryingNode(ready.id, ready.stateVersion, 'crashed', -1000);
    expect(await recoverExpiredActionAttempt(await node(), (await listAttemptsForNode(ready.id))[0]!)).toBe('SAFE_REPLAY_SCHEDULED');
    expect((await node()).status).toBe('READY');
    await dispatchNode({ nodeInstanceId: ready.id, leaseOwnerId: 'w' });
    expect((await node()).status).toBe('WAITING');
    expect(await listAttemptsForNode(ready.id)).toHaveLength(1);
  });
});
