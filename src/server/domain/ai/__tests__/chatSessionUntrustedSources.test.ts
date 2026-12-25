import { Sequelize } from 'sequelize';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ sequelize: null as unknown as import('sequelize').Sequelize }));
vi.mock('../../../db/controlPlaneSequelize', () => ({ getControlPlaneSequelize: () => state.sequelize }));

import { getAiChatSessionModel } from '../aiControlPlaneSequelizeModels';
import {
  addChatSessionUntrustedSources,
  findChatSessionForUser,
  listChatSessionUntrustedSources,
  updateChatSession,
} from '../chatHistoryRepository';

beforeAll(async () => {
  state.sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  await getAiChatSessionModel(state.sequelize).sync();
  await getAiChatSessionModel(state.sequelize).create({ id: '1', userId: '7', title: 'Chat', messagesJson: '[]' } as never);
});
afterAll(() => state.sequelize.close());

describe('what a chat has read from outside (#327 P3)', () => {
  it('stays with the chat, also when the browser saves the chat again', async () => {
    expect(await listChatSessionUntrustedSources(1, 7)).toEqual([]);
    await addChatSessionUntrustedSources(1, 7, ['run_operation']);
    await addChatSessionUntrustedSources(1, 7, ['run_operation', 'fetch_url']);
    await updateChatSession({
      sessionId: 1, userId: 7, actorId: 7, title: 'New', agentCapabilityScope: { packIds: [], mcpServerIds: [], untrustedSources: [] } as never,
    });
    await updateChatSession({ sessionId: 1, userId: 7, actorId: 7, title: 'Newer' });
    expect(await listChatSessionUntrustedSources(1, 7)).toEqual(['run_operation', 'fetch_url']);
    expect((await findChatSessionForUser(1, 7))?.agentCapabilityScope).toEqual({ packIds: [], mcpServerIds: [] });
  });

  it('is not read or written for another user', async () => {
    await addChatSessionUntrustedSources(1, 8, ['get_job']);
    expect(await listChatSessionUntrustedSources(1, 8)).toEqual([]);
    expect(await listChatSessionUntrustedSources(1, 7)).not.toContain('get_job');
  });
});
