import http from 'node:http';
import express from 'express';
import { Sequelize } from 'sequelize';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { aiManager } from '../../../../../../core/ai/AiManager';
import type { AiCapabilityPackId } from '../../../../../../shared/api/contracts/ai/capabilityPacks';
import { DEFAULT_AI_SETTINGS } from '../../../../../../shared/api/contracts/ai/constants';
import type { AiMcpInboundHostSettings } from '../../../../../../shared/api/contracts/ai/types';
import { getMcpClientModel } from '../../../../../domain/ai/mcpClientSequelizeModels';
import {
  configureRecordEventSequelizeForTests,
  ensureRecordEventTables,
  resetRecordEventModelCacheForTests,
} from '../../../../../domain/record-events/recordEventSequelizeModels';
import * as users from '../../../../../domain/users/userRepository';
import { mountMcpRoutes } from '../../../../../routes/mcp.routes';
import * as mcpAccess from '../../../mcpAccess.service';
import { configureMcpClientsSequelizeForTests, createOwnMcpClient, revokeOwnMcpClient } from '../../../mcpClients.service';
import { extractInboundMcpApiKey } from '../mcpInboundAuth';
import {
  closeInboundMcpSessionsOf,
  getInboundMcpSessionCountForTests,
  INBOUND_MCP_MAX_SESSIONS_PER_CLIENT,
  resetInboundMcpSessionsForTests,
} from '../mcpInboundHost.service';

/** #203 — the inbound host over HTTP: each program has its own key, session and tools. */

const DEVELOPER = { id: 7, email: 'dev@example.test', username: 'dev', role: 'DEVELOPER', roles: ['DEVELOPER'], locked: false, must_change_password: false };
const CLERK = { ...DEVELOPER, id: 8, email: 'clerk@example.test', username: 'clerk', role: 'CLERK', roles: ['CLERK'] };

let sequelize: Sequelize;
let server: http.Server;
let origin = '';
let people: Array<typeof DEVELOPER>;
let packIds: AiCapabilityPackId[];

const host = (over: Partial<AiMcpInboundHostSettings> = {}) => aiManager.reloadFromSettings({
  ...DEFAULT_AI_SETTINGS,
  mcp: { ...DEFAULT_AI_SETTINGS.mcp, inboundHost: { enabled: true, whoMayConnect: 'everyone', ...over } },
});

const makeKey = (owner: typeof DEVELOPER, access: 'read' | 'write' = 'read') => (
  createOwnMcpClient({ name: `${owner.username} editor`, access, days: 30 }, { userId: owner.id, roles: owner.roles })
);

const post = (key: string | null, body: unknown, sessionId?: string) => fetch(`${origin}/api/mcp`, {
  method: 'POST',
  headers: {
    ...(key ? { Authorization: `Bearer ${key}` } : {}),
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    ...(sessionId ? { 'mcp-session-id': sessionId } : {}),
  },
  body: JSON.stringify(body),
});

const INITIALIZE = {
  jsonrpc: '2.0', id: 1, method: 'initialize',
  params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test-client', version: '1.0.0' } },
};

const start = async (key: string): Promise<string> => {
  const response = await post(key, INITIALIZE);
  expect(response.status).toBe(200);
  await response.text();
  return response.headers.get('mcp-session-id')!;
};

const ask = async <T>(key: string, sessionId: string, method: string): Promise<T> => {
  const response = await post(key, { jsonrpc: '2.0', id: 2, method, params: {} }, sessionId);
  expect(response.status).toBe(200);
  const line = (await response.text()).split('\n').find((item) => item.startsWith('data:'))!;
  return (JSON.parse(line.slice(5)) as { result: T }).result;
};
const toolNames = async (key: string, sessionId: string) => (
  (await ask<{ tools: Array<{ name: string }> }>(key, sessionId, 'tools/list')).tools.map((tool) => tool.name)
);

beforeAll(async () => {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  mountMcpRoutes(app);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => { server.close((error) => (error ? reject(error) : resolve())); });
});

beforeEach(async () => {
  resetRecordEventModelCacheForTests();
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false, pool: { max: 1, min: 1, idle: 60_000 } });
  configureRecordEventSequelizeForTests(sequelize);
  configureMcpClientsSequelizeForTests(sequelize);
  await ensureRecordEventTables(sequelize);
  await getMcpClientModel(sequelize).sync();
  people = [DEVELOPER, CLERK];
  packIds = ['appendo-standards', 'appendo-git'];
  vi.spyOn(users, 'findAuthUserRecordById').mockImplementation(async (id) => people.find((user) => user.id === id) as never);
  vi.spyOn(mcpAccess, 'resolveMcpClientPackIds').mockImplementation(async () => packIds);
  host();
});

afterEach(async () => {
  vi.restoreAllMocks();
  resetInboundMcpSessionsForTests();
  aiManager.reloadFromSettings(DEFAULT_AI_SETTINGS);
  configureRecordEventSequelizeForTests(null);
  configureMcpClientsSequelizeForTests(null);
  resetRecordEventModelCacheForTests();
  await sequelize.close();
});

describe('inbound MCP keys', () => {
  it('are read from the bearer and x-api-key headers', () => {
    const request = (name: string, value: string) => ({
      header: (asked: string) => (asked.toLowerCase() === name ? value : undefined),
    } as express.Request);
    expect(extractInboundMcpApiKey(request('authorization', 'Bearer abc'))).toBe('abc');
    expect(extractInboundMcpApiKey(request('x-api-key', 'abc'))).toBe('abc');
  });

  it('are needed, and work only while the host is on', async () => {
    const { key } = await makeKey(DEVELOPER);
    expect((await post(null, INITIALIZE)).status).toBe(401);
    expect((await post('apnd_mcp_wrong', INITIALIZE)).status).toBe(401);
    expect((await post(key, INITIALIZE)).status).toBe(200);
    host({ enabled: false });
    expect((await post(key, INITIALIZE)).status).toBe(503);
  });

  it('stop at once when they are ended or their user loses access, also in an open session', async () => {
    const { key, item } = await makeKey(CLERK);
    const session = await start(key);
    const list = { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} };
    expect((await post(key, list, session)).status).toBe(200);
    people = [DEVELOPER, { ...CLERK, locked: true }];
    expect((await post(key, list, session)).status).toBe(403);
    people = [DEVELOPER, CLERK];
    host({ whoMayConnect: 'developers' });
    expect((await post(key, list, session)).status).toBe(403);
    host();
    await revokeOwnMcpClient(item.id, CLERK.id);
    expect((await post(key, list, session)).status).toBe(401);
  });
});

describe('inbound MCP sessions', () => {
  it('need initialize first', async () => {
    const { key } = await makeKey(DEVELOPER);
    expect((await post(key, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })).status).toBe(400);
  });

  it('belong to the key that opened them', async () => {
    const mine = await makeKey(DEVELOPER);
    const other = await makeKey(CLERK);
    const session = await start(mine.key);
    const list = { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} };
    expect((await post(other.key, list, session)).status).toBe(404);
    const headers = { Authorization: `Bearer ${other.key}`, 'mcp-session-id': session, Accept: 'text/event-stream' };
    expect((await fetch(`${origin}/api/mcp`, { method: 'GET', headers })).status).toBe(404);
    expect((await fetch(`${origin}/api/mcp`, { method: 'DELETE', headers })).status).toBe(404);
    expect((await post(mine.key, list, session)).status).toBe(200);
  });

  it('end when the roles or the packs of their user change, so no old tool stays', async () => {
    const { key } = await makeKey(DEVELOPER);
    const session = await start(key);
    packIds = ['appendo-standards'];
    expect((await post(key, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }, session)).status).toBe(404);
    expect(getInboundMcpSessionCountForTests()).toBe(0);
    expect(await toolNames(key, await start(key))).not.toContain('git_status');
  });

  it('are limited per program, and close with its key', async () => {
    const mine = await makeKey(DEVELOPER);
    const other = await makeKey(CLERK);
    await start(other.key);
    for (let i = 0; i < INBOUND_MCP_MAX_SESSIONS_PER_CLIENT + 2; i += 1) await start(mine.key); // eslint-disable-line no-await-in-loop
    expect(getInboundMcpSessionCountForTests()).toBe(INBOUND_MCP_MAX_SESSIONS_PER_CLIENT + 1);
    closeInboundMcpSessionsOf(mine.item.id);
    expect(getInboundMcpSessionCountForTests()).toBe(1);
  });
});

describe('what a program is offered', () => {
  it('is what its key and its user allow', async () => {
    const read = await makeKey(DEVELOPER);
    const write = await makeKey(DEVELOPER, 'write');
    const clerk = await makeKey(CLERK, 'write');
    const readTools = await toolNames(read.key, await start(read.key));
    expect(readTools).toEqual(expect.arrayContaining(['get_project_standards', 'git_status']));
    // #327 P3 — a key that reads data has no way to send it out.
    for (const name of ['run_tests', 'web_search', 'fetch_url', 'screenshot_url']) expect(readTools).not.toContain(name);
    const writeTools = await toolNames(write.key, await start(write.key));
    expect(writeTools).toContain('run_tests');
    for (const name of ['git_commit', 'draft_file_patch', 'run_command']) expect(writeTools).not.toContain(name);
    // A user who does not work in Studio gets none of its tools, whatever packs they were given.
    const session = await start(clerk.key);
    expect((await ask<{ prompts: Array<{ name: string }> }>(clerk.key, session, 'prompts/list')).prompts.map((prompt) => prompt.name))
      .toEqual(['appendo_agent_brief']);
  });

  it('includes the resources and prompts of the host for a developer', async () => {
    const { key } = await makeKey(DEVELOPER);
    const session = await start(key);
    const { resources } = await ask<{ resources: Array<{ uri: string }> }>(key, session, 'resources/list');
    expect(resources.map((item) => item.uri)).toEqual(['appendo://project-standards', 'appendo://capability-packs']);
    const { prompts } = await ask<{ prompts: Array<{ name: string }> }>(key, session, 'prompts/list');
    expect(prompts.map((item) => item.name)).toEqual(['project_standards', 'appendo_agent_brief']);
  });
});
