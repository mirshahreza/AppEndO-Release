import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ sequelize: null as unknown as import('sequelize').Sequelize }));
vi.mock('../../../db/controlPlaneSequelize', () => ({ getControlPlaneSequelize: () => state.sequelize }));

import { runWithRunAttribution } from '../../../../core/ai/agent/runAttribution';
import { noteUntrustedContent, runWithUntrustedContentGuard, untrustedContentSources } from '../../../../core/ai/agent/untrustedContent';
import { getAiChatSessionModel } from '../../../domain/ai/aiControlPlaneSequelizeModels';
import { listChatSessionUntrustedSources } from '../../../domain/ai/chatHistoryRepository';
import { buildAgentTaskJobPayload, parseAgentTaskJobPayload } from '../../../domain/jobs/jobRepository';
import { mayCarryUntrustedContent, saveChatUntrustedContentNow, withChatUntrustedContent } from '../chatUntrustedContent';

const sessions = () => getAiChatSessionModel(state.sequelize);
beforeAll(async () => {
  state.sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  await sessions().sync();
});
beforeEach(async () => {
  await sessions().destroy({ where: {} });
  await sessions().create({ id: '1', userId: '7', title: 'Chat', messagesJson: '[]' } as never);
});
afterAll(() => state.sequelize.close());

/** #327 P3 — what a chat has read from outside follows it into background work, and back. */
describe('untrusted content between a chat and its background work', () => {
  it('trusts only a chat of this user that has read nothing', async () => {
    expect(await mayCarryUntrustedContent(1, 7)).toBe(false);
    expect(await mayCarryUntrustedContent(undefined, 7)).toBe(true);
    expect(await mayCarryUntrustedContent(1, 8)).toBe(true);
    expect(await mayCarryUntrustedContent(99, 7)).toBe(true);
    await withChatUntrustedContent(1, 7, async () => noteUntrustedContent('fetch_url'));
    expect(await mayCarryUntrustedContent(1, 7)).toBe(true);
  });

  it('starts with what the chat knows, and gives back what it reads, also when it fails', async () => {
    await withChatUntrustedContent(1, 7, async () => noteUntrustedContent('fetch_url'));
    await expect(withChatUntrustedContent(1, 7, async () => {
      expect(untrustedContentSources()).toEqual(['fetch_url']);
      noteUntrustedContent('run_operation');
      throw new Error('stopped');
    })).rejects.toThrow('stopped');
    expect(await listChatSessionUntrustedSources(1, 7)).toEqual(['fetch_url', 'run_operation']);
  });

  it('is saved when a card is shown, before the turn ends', async () => {
    await runWithRunAttribution({ runId: 'r', chatSessionId: 1 }, () => runWithUntrustedContentGuard(async () => {
      noteUntrustedContent('web_search');
      await saveChatUntrustedContentNow(7);
      expect(await mayCarryUntrustedContent(1, 7)).toBe(true);
    }));
  });

  it('stays in the job across the queue and a resume', () => {
    const input = { taskId: 't', attemptId: 'a', actorUserId: 7, mode: 'agent' as const, messages: [], executionProfile: 'agent_implement' };
    const read = parseAgentTaskJobPayload(buildAgentTaskJobPayload({ ...input, fromUntrustedChat: true }))!;
    expect(read.fromUntrustedChat).toBe(true);
    expect(parseAgentTaskJobPayload(buildAgentTaskJobPayload({ ...read, resumeRunId: 'r' }))?.fromUntrustedChat).toBe(true);
    expect(parseAgentTaskJobPayload(buildAgentTaskJobPayload(input))?.fromUntrustedChat).toBeUndefined();
  });
});
