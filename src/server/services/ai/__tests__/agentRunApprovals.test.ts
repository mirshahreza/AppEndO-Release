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

const driven = vi.hoisted(() => [] as Array<{ runId: string; resume: unknown; userId: number }>);
vi.mock('../agentRunDriver', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../agentRunDriver')>()),
  driveAgentRun: vi.fn(async (run: { runId: string; end: (status: string) => Promise<void> }, input: { resume: unknown; userId: number }) => {
    driven.push({ runId: run.runId, resume: input.resume, userId: input.userId });
    await run.end('completed');
  }),
}));

const resumeJobs = vi.hoisted(() => [] as Array<Record<string, unknown>>);
vi.mock('../../../domain/jobs/jobRepository', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../domain/jobs/jobRepository')>()),
  enqueueAgentTaskResumeJob: vi.fn(async (envelope: Record<string, unknown>) => {
    resumeJobs.push(envelope);
    return 1;
  }),
}));

const { decideAgentRunApproval, InvalidApprovalArgumentsError, onEndoApprovalSettled } = await import('../agentRunApprovals');
const { operationRegistry } = await import('../../api-catalog/operationRegistry');

let sequelize: Sequelize;

beforeEach(async () => {
  driven.length = 0;
  resumeJobs.length = 0;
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

const pausedRun = async (approvalIds: string[], recordIds = false, agentTask?: Record<string, unknown>) => {
  const run = await startAgentRun({ agent: TEST_AGENT, userId: 7, trigger: 'chat' });
  await run.pause(JSON.stringify({
    request: { messages: [{ role: 'user', content: 'go' }] },
    pause: {
      messages: [],
      approvals: approvalIds.map((approvalId) => ({
        approvalId,
        call: { id: `call-${approvalId}`, name: 'run_operation', args: {} },
        ask: { kind: 'api', subject: 'core.users.delete' },
        ...(recordIds ? { recordId: `rec-${approvalId}` } : {}),
      })),
      drafts: [],
      untrustedSources: [],
      iteration: 1,
    },
    decisions: {},
    ...(agentTask ? { agentTask } : {}),
  }));
  return run.runId;
};

const TEST_AGENT = { key: 'core.studio-assistant', version: 1 };

describe('#31 approval decisions on a waiting run', () => {
  it('goes on once every approval of the run is decided, with the decisions', async () => {
    const runId = await pausedRun(['ap-1', 'ap-2']);
    await onEndoApprovalSettled({ approvalId: 'ap-1', userId: 7, decision: 'approved' });
    expect(driven).toEqual([]);
    await onEndoApprovalSettled({ approvalId: 'ap-1', userId: 7, decision: 'denied' });
    await onEndoApprovalSettled({ approvalId: 'ap-2', userId: 7, decision: 'denied' });
    await vi.waitFor(() => expect(driven).toHaveLength(1));
    expect(driven[0]).toMatchObject({
      runId,
      userId: 7,
      resume: { iteration: 1, decisions: { 'ap-1': 'approved', 'ap-2': 'denied' } },
    });
    await vi.waitFor(async () => expect(await readAgentRun(runId)).toMatchObject({ status: 'completed' }));
  });

  it('#243 — a background task goes on in one new job, and its run waits until the job takes it', async () => {
    const runId = await pausedRun(['ap-1', 'ap-2'], false, { taskId: 't1', attemptId: 'a1', actorUserId: 7, messages: [] });
    await onEndoApprovalSettled({ approvalId: 'ap-1', userId: 7, decision: 'approved' });
    expect(resumeJobs).toEqual([]);
    await onEndoApprovalSettled({ approvalId: 'ap-2', userId: 7, decision: 'denied' });
    await vi.waitFor(() => expect(resumeJobs).toHaveLength(1));
    expect(resumeJobs[0]).toMatchObject({ taskId: 't1', actorUserId: 7, resumeRunId: runId });
    expect(resumeJobs[0]!.attemptId).not.toBe('a1');
    expect(driven).toEqual([]);
    expect(await readAgentRun(runId)).toMatchObject({ status: 'waiting_approval' });
  });

  it('lets only the run owner decide from the chat, through the Inbox record', async () => {
    const decided: Array<{ recordId: string; userId: number; decision: string }> = [];
    configureEndoApprovalRecords({
      store: {
        open: async () => 'r',
        decide: async (recordId, userId, decision) => {
          decided.push({ recordId, userId, decision });
        },
        close: async () => undefined,
      },
      secret: Buffer.from('s'),
    });
    await pausedRun(['ap-9'], true);
    vi.useFakeTimers();
    try {
      const other = decideAgentRunApproval('ap-9', 8, 'approved');
      await vi.runAllTimersAsync();
      await expect(other).resolves.toBe('not_found');
    } finally {
      vi.useRealTimers();
    }
    await expect(decideAgentRunApproval('ap-9', 7, 'approved')).resolves.toBe('decided');
    expect(decided).toEqual([{ recordId: 'rec-ap-9', userId: 7, decision: 'approved' }]);
  });
});

/** #31 (decision 18) — an approved API call can carry the arguments the user edited on its form. */
describe('#31 decision 18 — approval with edited arguments', () => {
  const operationId = 'test.approvalForm.update';

  beforeEach(() => {
    if (!operationRegistry.get(operationId)) {
      operationRegistry.register([{
        id: operationId,
        catalogId: 'core',
        routes: [{ method: 'PUT', path: '/api/test-approval-form/:id' }],
        summary: 'Updates a test record.',
        purpose: 'Test the approval form.',
        titleKey: 'test.title',
        examplesKey: 'test.examples',
        input: {
          type: 'object',
          properties: {
            id: { type: 'integer', description: 'Record id.' },
            status: { type: 'string', description: 'Status.', enum: ['open', 'closed'] },
            password: { type: 'string', description: 'Secret.' },
          },
          required: ['id', 'status'],
          additionalProperties: false,
        },
        risk: 'write',
      }]);
    }
  });

  const formRun = async (kind: 'api' | 'tool' = 'api') => {
    const run = await startAgentRun({ agent: TEST_AGENT, userId: 7, trigger: 'chat' });
    await run.pause(JSON.stringify({
      request: { messages: [{ role: 'user', content: 'go' }] },
      pause: {
        messages: [],
        approvals: [{
          approvalId: 'ap-f',
          call: { id: 'call-f', name: 'run_operation', args: { operationId, arguments: { id: 1, status: 'open', password: 'old-secret' } } },
          ask: {
            kind,
            subject: operationId,
            form: { fields: [], values: { id: 1, status: 'open' } },
          },
          recordId: 'rec-f',
        }],
        drafts: [],
        untrustedSources: [],
        iteration: 1,
      },
      decisions: {},
    }));
    return run.runId;
  };

  const recordStore = () => {
    const decided: Array<{ decision: string; output?: Record<string, unknown> }> = [];
    configureEndoApprovalRecords({
      store: {
        open: async () => 'r',
        decide: async (_recordId, _userId, decision, output) => {
          decided.push({ decision, ...(output ? { output } : {}) });
        },
        close: async () => undefined,
      },
      secret: Buffer.from('s'),
    });
    return decided;
  };

  it('keeps empty secrets, drops unknown keys, saves the arguments and resumes with them', async () => {
    const decided = recordStore();
    const runId = await formRun();
    await expect(decideAgentRunApproval('ap-f', 7, 'approved', { id: 2, status: 'closed', password: '', extra: 'x' }))
      .resolves.toBe('decided');
    expect(decided).toEqual([{
      decision: 'approved',
      output: { argumentsEditedByUser: true, arguments: { id: 2, status: 'closed', password: '***' } },
    }]);
    const saved = JSON.parse(String((await getAiAgentRunModel(sequelize).findOne({ where: { runKey: runId }, raw: true }))?.resumeState));
    expect(saved.approvedArguments).toEqual({
      'ap-f': { arguments: { id: 2, status: 'closed', password: 'old-secret' }, redacted: { id: 2, status: 'closed', password: '***' } },
    });
    // The Workflow Engine reports the decision back; the run goes on with the edited arguments.
    await onEndoApprovalSettled({ approvalId: 'ap-f', userId: 7, decision: 'approved' });
    await vi.waitFor(() => expect(driven).toHaveLength(1));
    expect(driven[0]).toMatchObject({
      resume: { decisions: { 'ap-f': 'approved' }, approvedArguments: { 'ap-f': { arguments: { id: 2, status: 'closed' } } } },
    });
  });

  it('saves nothing when the arguments are unchanged', async () => {
    const decided = recordStore();
    await formRun();
    await expect(decideAgentRunApproval('ap-f', 7, 'approved', { id: 1, status: 'open' })).resolves.toBe('decided');
    expect(decided).toEqual([{ decision: 'approved' }]);
  });

  it('rejects invalid arguments, arguments with a denial, and arguments for an ask without an API form', async () => {
    const decided = recordStore();
    await formRun();
    await expect(decideAgentRunApproval('ap-f', 7, 'approved', { id: 1, status: 'deleted' })).rejects.toBeInstanceOf(InvalidApprovalArgumentsError);
    await expect(decideAgentRunApproval('ap-f', 7, 'approved', { status: 'open' })).rejects.toBeInstanceOf(InvalidApprovalArgumentsError);
    await expect(decideAgentRunApproval('ap-f', 7, 'denied', { id: 1, status: 'open' })).rejects.toBeInstanceOf(InvalidApprovalArgumentsError);
    expect(decided).toEqual([]);
  });

  it('rejects arguments for a command or tool approval', async () => {
    const decided = recordStore();
    await formRun('tool');
    await expect(decideAgentRunApproval('ap-f', 7, 'approved', { id: 1, status: 'open' })).rejects.toBeInstanceOf(InvalidApprovalArgumentsError);
    expect(decided).toEqual([]);
  });
});
