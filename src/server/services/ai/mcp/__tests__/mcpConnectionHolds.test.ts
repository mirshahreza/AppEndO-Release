import { beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ opened: 0, closed: 0 }));
vi.mock('@modelcontextprotocol/sdk/client/index.js', () => ({
  Client: class {
    async connect() { client.opened += 1; await new Promise((resolve) => setTimeout(resolve, 5)); }
    async close() { client.closed += 1; }
    async listTools() { return { tools: [] }; }
  },
}));
vi.mock('@modelcontextprotocol/sdk/client/stdio.js', () => ({ StdioClientTransport: class { async close() { /* nothing open */ } } }));
vi.mock('../mcpPolicy', () => ({ assertStdioCommandAllowed: () => undefined }));
vi.mock('../../../../../core/ai/AiManager', () => ({ aiManager: { getSettings: () => null } }));

import { mcpConnectionManager } from '../McpConnectionManager';

const server = { id: 's1', label: 'S', transport: 'stdio', command: 'x' } as never;

beforeEach(() => { client.opened = 0; client.closed = 0; });

describe('#203 — runs at the same time share an MCP connection', () => {
  it('opens it once and closes it only when the last run ended', async () => {
    const first = mcpConnectionManager.hold('s1');
    const second = mcpConnectionManager.hold('s1');
    await Promise.all([mcpConnectionManager.listTools(server), mcpConnectionManager.listTools(server)]);
    expect(client.opened).toBe(1);
    await first();
    await first();
    // An admin's connection test does not close it for the run either.
    await mcpConnectionManager.testConnection(server);
    expect(client.closed).toBe(0);
    await second();
    expect(client.closed).toBe(1);
  });
});
