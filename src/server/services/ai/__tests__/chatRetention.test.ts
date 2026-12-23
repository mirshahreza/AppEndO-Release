import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getAiAgentApplySnapshotModel,
  getAiAgentRunModel,
  getAiAgentTraceModel,
  getAiChatSessionModel,
} from '../../../domain/ai/aiControlPlaneSequelizeModels';
import { getStoredFileModel } from '../../../domain/files/storedFileSequelizeModels';
import type { StoredFileRecord } from '../../../domain/files/storedFileRepository';
import {
  configureRecordEventSequelizeForTests,
  ensureRecordEventTables,
  getRecordEventHoldModel,
  getRecordEventModel,
  resetRecordEventModelCacheForTests,
} from '../../../domain/record-events/recordEventSequelizeModels';
import { normalizeAiAgentSettings } from '../../../../shared/api/contracts/ai/agentValidators';
import { DEFAULT_AI_AGENT_SETTINGS } from '../../../../shared/api/contracts/ai/constants';
import { AGENT_RUN_SUBJECT_KIND, configureAgentRunsSequelizeForTests, startAgentRun } from '../agentRuns';
import {
  configureChatSessionPurgeForTests,
  purgeAllChatSessionsOfUser,
  purgeChatSessions,
  runChatRetention,
} from '../chatSessionPurge.service';
import {
  buildChatExport,
  configureChatExportSequelizeForTests,
  renderChatExportMarkdown,
} from '../chatExport.service';

/** #31 decision 27 — chat retention, the one complete chat delete, and the user's own export. */

const ALICE = 7;
const BOB = 8;
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-19T12:00:00.000Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS);

const FILE_ONLY_HERE = '11111111-1111-4111-8111-111111111111';
const FILE_SHARED = '22222222-2222-4222-8222-222222222222';

let sequelize: Sequelize;
let deletedApprovalRuns: string[];
let deletedFiles: StoredFileRecord[];

const attachment = (fileId: string) => ({ fileId, name: `${fileId.slice(0, 4)}.png`, mimeType: 'image/png', kind: 'image', size: 10 });

const createSession = async (input: {
  userId: number;
  title: string;
  updatedAt?: Date;
  deletedAt?: Date | null;
  messages?: unknown[];
}): Promise<number> => {
  const row = await getAiChatSessionModel(sequelize).create({
    userId: String(input.userId),
    title: input.title,
    modelId: 'model-a',
    messagesJson: JSON.stringify(input.messages ?? [
      { role: 'user', content: `question in ${input.title}` },
      { role: 'assistant', content: `answer in ${input.title}` },
    ]),
    messageCount: 2,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    agentCapabilityScopeJson: null,
    contextHistorySummary: `summary of ${input.title}`,
    deletedAt: input.deletedAt ?? null,
    createdAt: input.updatedAt ?? NOW,
    updatedAt: input.updatedAt ?? NOW,
  });
  return Number(row.get('id'));
};

/** A run in the chat with stored stream events; `status` changes it afterwards. */
const createRun = async (userId: number, sessionId: number, status: 'completed' | 'running' | 'waiting_approval' | 'stale') => {
  const run = await startAgentRun({ agent: TEST_AGENT, userId, trigger: 'chat', chatSessionId: sessionId });
  await run.publish({ type: 'tool_start', toolCallId: 'c1', name: 'read_file' });
  await run.publish({ type: 'done', text: 'secret-free answer' });
  if (status === 'completed') {
    await run.end('completed');
  } else {
    await run.end('completed');
    await getAiAgentRunModel(sequelize).update(
      {
        status: status === 'stale' ? 'running' : status,
        heartbeatAt: status === 'stale' ? daysAgo(1) : NOW,
        resumeState: status === 'waiting_approval' ? '{"pause":{}}' : null,
      },
      { where: { runKey: run.runId } },
    );
  }
  return run.runId;
};

const addTraceAndSnapshot = async (userId: number, sessionId: number) => {
  await getAiAgentTraceModel(sequelize).create({
    sessionId: String(sessionId),
    userId: String(userId),
    iteration: 1,
    mode: 'agent',
    toolName: 'read_file',
    ok: true,
    summary: `read src/a.ts for chat ${sessionId}`,
    createdAt: NOW,
  });
  await getAiAgentApplySnapshotModel(sequelize).create({
    sessionId: String(sessionId),
    userId: String(userId),
    proposalId: `p-${sessionId}`,
    changeSetsJson: '[]',
    snapshotsJson: '[]',
  });
};

const addFile = async (userId: number, fileKey: string) => {
  await getStoredFileModel(sequelize).create({
    fileKey,
    ownerUserId: String(userId),
    purpose: 'chat',
    name: `${fileKey}.png`,
    mimeType: 'image/png',
    sizeBytes: '10',
    sha256: 'x'.repeat(64),
    storageKey: `2026/12/${fileKey}`,
  });
};

const count = async (model: { count: (options?: object) => Promise<number> }, where: object = {}) => model.count({ where });

beforeEach(async () => {
  resetRecordEventModelCacheForTests();
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  configureRecordEventSequelizeForTests(sequelize);
  configureAgentRunsSequelizeForTests(sequelize);
  await ensureRecordEventTables(sequelize);
  await getAiChatSessionModel(sequelize).sync();
  await getAiAgentRunModel(sequelize).sync();
  await getAiAgentTraceModel(sequelize).sync();
  await getAiAgentApplySnapshotModel(sequelize).sync();
  await getStoredFileModel(sequelize).sync();
  deletedApprovalRuns = [];
  deletedFiles = [];
  configureChatSessionPurgeForTests({
    sequelize,
    now: NOW,
    deleteApprovalRecords: vi.fn(async (runKeys: readonly string[]) => {
      deletedApprovalRuns.push(...runKeys);
      return runKeys.length;
    }),
    deleteFiles: vi.fn(async (records: readonly StoredFileRecord[]) => {
      deletedFiles.push(...records);
      await getStoredFileModel(sequelize).destroy({ where: { fileKey: records.map((record) => record.fileKey) } });
      return records.length;
    }),
  });
  configureChatExportSequelizeForTests(sequelize);
});

afterEach(async () => {
  configureChatSessionPurgeForTests(null);
  configureChatExportSequelizeForTests(null);
  configureRecordEventSequelizeForTests(null);
  configureAgentRunsSequelizeForTests(null);
  resetRecordEventModelCacheForTests();
  await sequelize.close();
});

const TEST_AGENT = { key: 'core.studio-assistant', version: 1 };

describe('purgeChatSessions', () => {
  it('deletes the chat and everything that holds its content, and nothing of other chats', async () => {
    const doomed = await createSession({
      userId: ALICE,
      title: 'doomed',
      messages: [{ role: 'user', content: 'see these', attachments: [attachment(FILE_ONLY_HERE), attachment(FILE_SHARED)] }],
    });
    const kept = await createSession({
      userId: ALICE,
      title: 'kept',
      messages: [{ role: 'user', content: 'again', attachments: [attachment(FILE_SHARED)] }],
    });
    await addFile(ALICE, FILE_ONLY_HERE);
    await addFile(ALICE, FILE_SHARED);
    const doomedRun = await createRun(ALICE, doomed, 'completed');
    const keptRun = await createRun(ALICE, kept, 'completed');
    await addTraceAndSnapshot(ALICE, doomed);
    await addTraceAndSnapshot(ALICE, kept);

    const result = await purgeChatSessions([doomed], { ownerUserId: ALICE });

    expect(result).toEqual({ deleted: [doomed], skippedActive: [] });
    expect(await count(getAiChatSessionModel(sequelize), { id: String(doomed) })).toBe(0);
    expect(await count(getAiAgentRunModel(sequelize), { runKey: doomedRun })).toBe(0);
    expect(await count(getRecordEventModel(sequelize), { subjectKind: AGENT_RUN_SUBJECT_KIND, subjectId: doomedRun })).toBe(0);
    expect(await count(getAiAgentTraceModel(sequelize), { sessionId: String(doomed) })).toBe(0);
    expect(await count(getAiAgentApplySnapshotModel(sequelize), { sessionId: String(doomed) })).toBe(0);
    expect(deletedApprovalRuns).toEqual([doomedRun]);
    expect(deletedFiles.map((file) => file.fileKey)).toEqual([FILE_ONLY_HERE]);

    // The other chat keeps all of its content, and the file it still refers to.
    expect(await count(getAiChatSessionModel(sequelize), { id: String(kept) })).toBe(1);
    expect(await count(getAiAgentRunModel(sequelize), { runKey: keptRun })).toBe(1);
    expect(await count(getRecordEventModel(sequelize), { subjectId: keptRun })).toBeGreaterThan(0);
    expect(await count(getAiAgentTraceModel(sequelize), { sessionId: String(kept) })).toBe(1);
    expect(await count(getStoredFileModel(sequelize), { fileKey: FILE_SHARED })).toBe(1);
  });

  it('is caller-scoped: a user cannot delete another user\'s chat', async () => {
    const bobs = await createSession({ userId: BOB, title: 'bob' });
    expect(await purgeChatSessions([bobs], { ownerUserId: ALICE })).toEqual({ deleted: [], skippedActive: [] });
    expect(await count(getAiChatSessionModel(sequelize), { id: String(bobs) })).toBe(1);
  });

  it('leaves a chat whose run is still going or waiting for approval; a stale run does not count', async () => {
    const running = await createSession({ userId: ALICE, title: 'running' });
    const waiting = await createSession({ userId: ALICE, title: 'waiting' });
    const stale = await createSession({ userId: ALICE, title: 'stale' });
    await createRun(ALICE, running, 'running');
    await createRun(ALICE, waiting, 'waiting_approval');
    await createRun(ALICE, stale, 'stale');

    const result = await purgeChatSessions([running, waiting, stale]);
    expect(result.deleted).toEqual([stale]);
    expect(result.skippedActive.sort()).toEqual([running, waiting].sort());
    expect(await count(getAiChatSessionModel(sequelize))).toBe(2);
  });

  it('keeps the stream events of a run under a record-event hold', async () => {
    const session = await createSession({ userId: ALICE, title: 'held' });
    const runKey = await createRun(ALICE, session, 'completed');
    await getRecordEventHoldModel(sequelize).create({ subjectKind: AGENT_RUN_SUBJECT_KIND, subjectId: runKey, heldAt: NOW });
    await purgeChatSessions([session]);
    expect(await count(getAiChatSessionModel(sequelize))).toBe(0);
    expect(await count(getRecordEventModel(sequelize), { subjectId: runKey })).toBeGreaterThan(0);
  });

  it('deletes all of one user\'s chats only', async () => {
    await createSession({ userId: ALICE, title: 'a1' });
    await createSession({ userId: ALICE, title: 'a2' });
    const bobs = await createSession({ userId: BOB, title: 'b1' });
    const result = await purgeAllChatSessionsOfUser(ALICE);
    expect(result.deleted).toHaveLength(2);
    expect(await count(getAiChatSessionModel(sequelize))).toBe(1);
    expect(await count(getAiChatSessionModel(sequelize), { id: String(bobs) })).toBe(1);
  });
});

describe('runChatRetention', () => {
  it('deletes chats older than the period with their content, and chats a user deleted before', async () => {
    const old = await createSession({ userId: ALICE, title: 'old', updatedAt: daysAgo(200) });
    const recent = await createSession({ userId: ALICE, title: 'recent', updatedAt: daysAgo(10) });
    const userDeleted = await createSession({ userId: BOB, title: 'gone', updatedAt: daysAgo(1), deletedAt: daysAgo(1) });
    const oldActive = await createSession({ userId: BOB, title: 'old but waiting', updatedAt: daysAgo(400) });
    const oldRun = await createRun(ALICE, old, 'completed');
    await createRun(BOB, oldActive, 'waiting_approval');
    await addTraceAndSnapshot(ALICE, old);

    const result = await runChatRetention(180);

    expect(result).toEqual({ deleted: 2, skippedActive: 1 });
    const left = (await getAiChatSessionModel(sequelize).findAll({ raw: true })).map((row) => Number(row.id)).sort();
    expect(left).toEqual([recent, oldActive].sort());
    expect(left).not.toContain(userDeleted);
    expect(await count(getAiAgentRunModel(sequelize), { runKey: oldRun })).toBe(0);
    expect(await count(getRecordEventModel(sequelize), { subjectId: oldRun })).toBe(0);
    expect(await count(getAiAgentTraceModel(sequelize), { sessionId: String(old) })).toBe(0);
  });

  it('0 keeps chats forever; only chats their user deleted go', async () => {
    const ancient = await createSession({ userId: ALICE, title: 'ancient', updatedAt: daysAgo(5000) });
    await createSession({ userId: ALICE, title: 'gone', deletedAt: daysAgo(1) });
    expect(await runChatRetention(0)).toEqual({ deleted: 1, skippedActive: 0 });
    const left = (await getAiChatSessionModel(sequelize).findAll({ raw: true })).map((row) => Number(row.id));
    expect(left).toEqual([ancient]);
  });
});

describe('agent.chatRetentionDays setting', () => {
  it('defaults to 0 (keep forever) and accepts 0 or 1 to 3650 days', () => {
    expect(DEFAULT_AI_AGENT_SETTINGS.chatRetentionDays).toBe(0);
    expect(normalizeAiAgentSettings({}).chatRetentionDays).toBe(0);
    expect(normalizeAiAgentSettings({ chatRetentionDays: 0 }).chatRetentionDays).toBe(0);
    expect(normalizeAiAgentSettings({ chatRetentionDays: 1 }).chatRetentionDays).toBe(1);
    expect(normalizeAiAgentSettings({ chatRetentionDays: 3650 }).chatRetentionDays).toBe(3650);
    expect(() => normalizeAiAgentSettings({ chatRetentionDays: 3651 })).toThrow(/chatRetentionDays/);
    expect(() => normalizeAiAgentSettings({ chatRetentionDays: -1 })).toThrow(/chatRetentionDays/);
    expect(() => normalizeAiAgentSettings({ chatRetentionDays: 1.5 })).toThrow(/chatRetentionDays/);
    expect(() => normalizeAiAgentSettings({ chatRetentionDays: 'soon' })).toThrow(/chatRetentionDays/);
  });
});

describe('buildChatExport', () => {
  it('exports the caller\'s chats with messages and short tool calls, as JSON and Markdown', async () => {
    const mine = await createSession({
      userId: ALICE,
      title: 'Sales report',
      messages: [
        { role: 'user', content: 'How were sales?', attachments: [attachment(FILE_ONLY_HERE)] },
        { role: 'assistant', content: 'Sales rose 5%.' },
      ],
    });
    await createSession({ userId: BOB, title: 'Bob private' });
    await getAiAgentTraceModel(sequelize).create({
      sessionId: String(mine),
      userId: String(ALICE),
      iteration: 1,
      mode: 'agent',
      toolName: 'query_readonly',
      ok: true,
      summary: 'x'.repeat(900),
      createdAt: NOW,
    });

    const all = await buildChatExport(ALICE, undefined, NOW);
    expect(all).toMatchObject({ format: 'appendo-chat-export', version: 1, exportedAt: NOW.toISOString() });
    expect(all!.sessions).toHaveLength(1);
    const [session] = all!.sessions;
    expect(session).toMatchObject({
      id: mine,
      title: 'Sales report',
      messages: [
        { role: 'user', text: 'How were sales?', attachments: [{ name: '1111.png', mimeType: 'image/png' }] },
        { role: 'assistant', text: 'Sales rose 5%.' },
      ],
    });
    expect(session!.toolCalls).toHaveLength(1);
    expect(session!.toolCalls[0]).toMatchObject({ name: 'query_readonly', ok: true });
    expect(session!.toolCalls[0]!.result!.length).toBeLessThanOrEqual(501);
    expect(JSON.stringify(all)).not.toContain('Bob private');

    const markdown = renderChatExportMarkdown(all!);
    expect(markdown).toContain('## Sales report');
    expect(markdown).toContain('### User');
    expect(markdown).toContain('Sales rose 5%.');
    expect(markdown).toContain('`query_readonly`');
    expect(markdown).not.toContain('Bob private');
  });

  it('exports one chat only for its owner', async () => {
    const bobs = await createSession({ userId: BOB, title: 'Bob private' });
    expect(await buildChatExport(ALICE, bobs)).toBeNull();
    expect((await buildChatExport(BOB, bobs))!.sessions.map((session) => session.id)).toEqual([bobs]);
  });
});
