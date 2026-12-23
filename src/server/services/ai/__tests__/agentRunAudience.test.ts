import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAgentStopModel } from '../../../domain/ai/agentStopSequelizeModels';
import { getAiAgentRunModel } from '../../../domain/ai/aiControlPlaneSequelizeModels';
import {
  configureRecordEventSequelizeForTests,
  ensureRecordEventTables,
  resetRecordEventModelCacheForTests,
} from '../../../domain/record-events/recordEventSequelizeModels';
import { configureEndoApprovalRecords } from '../../../../core/ai/tools/native/endoApprovalBroker';
import { configureAgentRunsSequelizeForTests, readAgentRun, startAgentRun } from '../agentRuns';
import { configureAgentStopsSequelizeForTests } from '../agentStopGate';

/**
 * #31 decision 26 — a run that waits for approval goes on in the audience it started in: the
 * product audience is saved with its pause and used on resume, whichever page decides.
 */

const calls = vi.hoisted(() => [] as Array<{ audience: unknown; resumed: boolean }>);
vi.mock('../agent.service', () => ({
  AgentService: class {
    async runStream(_body: unknown, _userId: number, _onEvent: unknown, options?: { audience?: unknown; resume?: unknown }) {
      calls.push({ audience: options?.audience, resumed: Boolean(options?.resume) });
      if (!options?.resume) {
        return {
          body: { text: '', modelId: 'm', iterationCount: 1 },
          paused: {
            messages: [],
            approvals: [{ approvalId: 'ap-1', call: { id: 'c1', name: 'run_operation', args: {} }, ask: { kind: 'api', subject: 'shop.orders.create' } }],
            drafts: [],
            untrustedSources: [],
            iteration: 1,
          },
        };
      }
      return { body: { text: 'done', modelId: 'm', iterationCount: 2 } };
    }
  },
}));

const { driveAgentRun } = await import('../agentRunDriver');
const { onEndoApprovalSettled } = await import('../agentRunApprovals');

let sequelize: Sequelize;

beforeEach(async () => {
  calls.length = 0;
  resetRecordEventModelCacheForTests();
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  configureRecordEventSequelizeForTests(sequelize);
  configureAgentRunsSequelizeForTests(sequelize);
  await ensureRecordEventTables(sequelize);
  await getAiAgentRunModel(sequelize).sync();
  configureAgentStopsSequelizeForTests(sequelize);
  await getAgentStopModel(sequelize).sync();
});

afterEach(async () => {
  configureEndoApprovalRecords(null);
  configureRecordEventSequelizeForTests(null);
  configureAgentRunsSequelizeForTests(null);
  configureAgentStopsSequelizeForTests(null);
  resetRecordEventModelCacheForTests();
  await sequelize.close();
});

const TEST_AGENT = { key: 'core.studio-assistant', version: 1 };

describe('#31 decision 26 — a paused run keeps its audience', () => {
  it('saves the product audience with the pause and resumes in it', async () => {
    const run = await startAgentRun({ agent: TEST_AGENT, userId: 7, trigger: 'chat' });
    const audience = { audience: 'product' as const, portal: 'shop' };
    await driveAgentRun(run, { body: { messages: [{ role: 'user', content: 'new order' }] }, userId: 7, audience });

    expect(calls).toEqual([{ audience, resumed: false }]);
    const waiting = await readAgentRun(run.runId);
    expect(waiting).toMatchObject({ status: 'waiting_approval' });

    await onEndoApprovalSettled({ approvalId: 'ap-1', userId: 7, decision: 'approved' });
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toEqual({ audience, resumed: true });
    await vi.waitFor(async () => expect(await readAgentRun(run.runId)).toMatchObject({ status: 'completed' }));
  });

  it('a Studio run resumes as Studio', async () => {
    const run = await startAgentRun({ agent: TEST_AGENT, userId: 7, trigger: 'chat' });
    await driveAgentRun(run, { body: { messages: [{ role: 'user', content: 'go' }] }, userId: 7, audience: { audience: 'studio' } });
    await onEndoApprovalSettled({ approvalId: 'ap-1', userId: 7, decision: 'denied' });
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toEqual({ audience: { audience: 'studio' }, resumed: true });
  });
});
