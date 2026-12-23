import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getAgentStopModel } from '../../../domain/ai/agentStopSequelizeModels';
import { getAiAgentRunModel } from '../../../domain/ai/aiControlPlaneSequelizeModels';
import {
  configureRecordEventSequelizeForTests,
  ensureRecordEventTables,
  resetRecordEventModelCacheForTests,
} from '../../../domain/record-events/recordEventSequelizeModels';
import { getAgentOverrideModel } from '../../../domain/ai/agentOverrideSequelizeModels';
import { configureAgentOverridesSequelizeForTests } from '../agentOverrides.service';
import { configureEndoApprovalRecords } from '../../../../core/ai/tools/native/endoApprovalBroker';
import {
  claimWaitingAgentRun,
  configureAgentRunsSequelizeForTests,
  listAgentRunEvents,
  listWaitingAgentRuns,
  updateWaitingAgentRunState,
  readAgentRun,
  recordAgentRunSkill,
  startAgentRun,
  withChatAgent,
  stopAgentRun,
  subscribeAgentRun,
  type AgentRunStreamItem,
} from '../agentRuns';
import { configureAgentStopsSequelizeForTests } from '../agentStopGate';

let sequelize: Sequelize;

beforeEach(async () => {
  resetRecordEventModelCacheForTests();
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  configureRecordEventSequelizeForTests(sequelize);
  configureAgentRunsSequelizeForTests(sequelize);
  configureAgentOverridesSequelizeForTests(sequelize);
  await getAgentOverrideModel(sequelize).sync();
  await ensureRecordEventTables(sequelize);
  await getAiAgentRunModel(sequelize).sync();
  configureAgentStopsSequelizeForTests(sequelize);
  await getAgentStopModel(sequelize).sync();
});

afterEach(async () => {
  configureRecordEventSequelizeForTests(null);
  configureAgentRunsSequelizeForTests(null);
  configureAgentStopsSequelizeForTests(null);
  configureAgentOverridesSequelizeForTests(null);
  resetRecordEventModelCacheForTests();
  await sequelize.close();
});

describe('#242 — the agent of a run', () => {
  const PRODUCT = { audience: 'product', portal: 'shop' } as const;

  it('is on the run record, with the last skill it loaded', async () => {
    const run = await startAgentRun({ agent: { key: 'shop-demo.helper', version: 3 }, userId: 7, trigger: 'chat' });
    await recordAgentRunSkill(run.runId, 'shop-demo.reports.weekly');
    expect(await getAiAgentRunModel(sequelize).findOne({ raw: true })).toMatchObject({
      agentKey: 'shop-demo.helper', agentVersion: 3, skillId: 'shop-demo.reports.weekly',
    });
    await run.end('completed');
  });

  it('stays the same for the whole product chat; Studio and new chats are not changed', async () => {
    const run = await startAgentRun({ agent: { key: 'shop-demo.helper', version: 3 }, userId: 7, trigger: 'chat', chatSessionId: 5 });
    await run.end('completed');
    const other = await startAgentRun({ agent: TEST_AGENT, userId: 7, trigger: 'chat', chatSessionId: 5 });
    await other.end('completed');
    expect(await withChatAgent(PRODUCT, 5)).toEqual({ ...PRODUCT, agentKey: 'shop-demo.helper' });
    expect(await withChatAgent(PRODUCT, 6)).toEqual(PRODUCT);
    expect(await withChatAgent({ audience: 'studio' }, 5)).toEqual({ audience: 'studio' });
  });
});

const TEST_AGENT = { key: 'core.studio-assistant', version: 1 };

describe('#31 agent run record', () => {
  it('stores the run and its events in order, and replays them after a seq', async () => {
    const run = await startAgentRun({ agent: TEST_AGENT, userId: 7, trigger: 'chat', chatSessionId: 3 });
    const seen: AgentRunStreamItem[] = [];
    subscribeAgentRun(run.runId, (item) => seen.push(item));

    void run.publish({ type: 'thinking', status: 'Planning' });
    void run.publish({ type: 'text_delta', text: 'He' });
    void run.publish({ type: 'tool_start', toolCallId: 'c1', name: 'read_file' });
    void run.publish({ type: 'done', text: 'Hello' });
    await run.end('completed');

    expect(seen.map((item) => item.event.type)).toEqual(['thinking', 'text_delta', 'tool_start', 'done', 'run_ended']);
    expect(seen[1]!.seq).toBeUndefined();
    const seqs = seen.filter((item) => item.seq !== undefined).map((item) => item.seq);
    expect(seqs).toEqual([2, 3, 4, 5]);

    const record = await readAgentRun(run.runId);
    expect(record).toMatchObject({ userId: 7, chatSessionId: 3, trigger: 'chat', status: 'completed' });

    const replay = await listAgentRunEvents(run.runId, 2);
    expect(replay.map((item) => [item.seq, item.event.type])).toEqual([[3, 'tool_start'], [4, 'done'], [5, 'run_ended']]);
    expect(replay[2]!.event).toEqual({ type: 'run_ended', status: 'completed' });
  });

  it('lets only the starting user stop a run, which fires its abort signal', async () => {
    const run = await startAgentRun({ agent: TEST_AGENT, userId: 7, trigger: 'chat', chatSessionId: 4 });
    expect(await stopAgentRun(run.runId, 8)).toBe('not_found');
    expect(run.signal.aborted).toBe(false);
    expect(await stopAgentRun(run.runId, 7)).toBe('stopped');
    expect(run.signal.aborted).toBe(true);
    const row = await getAiAgentRunModel(sequelize).findOne({ where: { runKey: run.runId } });
    expect(row?.cancelRequestedAt).toBeTruthy();

    await run.end('stopped');
    expect(await stopAgentRun(run.runId, 7)).toBe('ended');
    expect(await stopAgentRun('missing', 7)).toBe('not_found');
  });

  it('marks a run with no process and an old heartbeat as interrupted', async () => {
    await getAiAgentRunModel(sequelize).create({
      runKey: 'gone',
      userId: '7',
      trigger: 'chat',
      status: 'running',
      heartbeatAt: new Date(Date.now() - 120_000),
    });
    expect((await readAgentRun('gone'))?.status).toBe('interrupted');
  });

  it('stores only the small fields of a very large event', async () => {
    const run = await startAgentRun({ agent: TEST_AGENT, userId: 7, trigger: 'job' });
    void run.publish({ type: 'tool_result', toolCallId: 'c1', result: 'x'.repeat(100_000) });
    await run.end('completed');
    const [stored] = await listAgentRunEvents(run.runId, 1);
    expect(stored!.event).toEqual({ type: 'tool_result', toolCallId: 'c1', truncated: true });
  });

  describe('#31 waiting for approval', () => {
    afterEach(() => {
      configureEndoApprovalRecords(null);
    });

    const state = (decisions: Record<string, string> = {}) => JSON.stringify({
      request: { messages: [] },
      pause: { approvals: [{ approvalId: 'ap-1', recordId: 'rec-1' }] },
      decisions,
    });

    it('saves a paused run, lets one process claim it back, and streams the status changes', async () => {
      const run = await startAgentRun({ agent: TEST_AGENT, userId: 7, trigger: 'chat' });
      await run.pause(state());
      expect(await readAgentRun(run.runId)).toMatchObject({ status: 'waiting_approval' });
      expect(await listWaitingAgentRuns(7)).toEqual([{ runId: run.runId, resumeState: state() }]);
      expect(await listWaitingAgentRuns(8)).toEqual([]);

      expect(await updateWaitingAgentRunState(run.runId, () => state({ 'ap-1': 'approved' }))).toBe(state({ 'ap-1': 'approved' }));
      expect(await updateWaitingAgentRunState(run.runId, () => null)).toBeNull();

      const claimed = await claimWaitingAgentRun(run.runId);
      expect(claimed).toMatchObject({ userId: 7, resumeState: state({ 'ap-1': 'approved' }) });
      expect(await claimWaitingAgentRun(run.runId)).toBeNull();
      expect(await updateWaitingAgentRunState(run.runId, () => state())).toBeNull();
      await claimed!.handle.end('completed');

      const events = await listAgentRunEvents(run.runId, 0);
      expect(events.map((item) => item.event)).toEqual([
        { type: 'run_status', status: 'waiting_approval' },
        { type: 'run_status', status: 'running' },
        { type: 'run_ended', status: 'completed' },
      ]);
    });

    it('stops a waiting run and closes its Inbox records', async () => {
      const closed: string[] = [];
      configureEndoApprovalRecords({
        store: { open: async () => 'r', decide: async () => undefined, close: async (recordId) => { closed.push(recordId); } },
        secret: Buffer.from('s'),
      });
      const run = await startAgentRun({ agent: TEST_AGENT, userId: 7, trigger: 'chat' });
      await run.pause(state());
      expect(await stopAgentRun(run.runId, 8)).toBe('not_found');
      expect(await stopAgentRun(run.runId, 7)).toBe('stopped');
      expect(closed).toEqual(['rec-1']);
      expect(await readAgentRun(run.runId)).toMatchObject({ status: 'stopped' });
      expect(await claimWaitingAgentRun(run.runId)).toBeNull();
    });
  });
});
