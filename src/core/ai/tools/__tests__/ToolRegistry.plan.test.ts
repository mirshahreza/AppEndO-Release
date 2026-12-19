import { describe, expect, it } from 'vitest';
import { ToolRegistry } from '../ToolRegistry';
import type { RegisteredMcpTool } from '../ToolRegistry';

const mcpTool: RegisteredMcpTool = {
  source: 'mcp',
  name: 'mcp_demo_write',
  description: 'MCP write tool',
  serverId: 'demo',
  originalName: 'write_file',
  parameters: { type: 'object', properties: {} },
  execute: async () => ({ ok: true, summary: 'ok' }),
};

describe('ToolRegistry plan mode gates', () => {
  it('blocks MCP tools in plan mode', () => {
    const registry = new ToolRegistry({ mode: 'plan', allowedGroups: ['standards', 'search', 'read', 'draft'] });
    registry.registerMcp(mcpTool);
    const definitions = registry.listDefinitions();
    expect(definitions.some((tool) => tool.name === 'mcp_demo_write')).toBe(false);
  });

  const tool = (name: string, group: 'draft' | 'read' | 'search' | 'git') => ({
    name,
    description: name,
    group,
    parameters: { type: 'object' as const, properties: {} },
    execute: async () => ({ ok: true as const, summary: 'ok' }),
  });

  it('plan mode offers read/search tools and draft_github_issue, never file or git writes', () => {
    const registry = new ToolRegistry({ mode: 'plan', allowedGroups: ['standards', 'search', 'read', 'draft'] });
    registry.register(tool('draft_github_issue', 'draft'));
    registry.register(tool('draft_file_patch', 'draft'));
    registry.register(tool('read_file', 'read'));
    registry.register(tool('search_codebase', 'search'));
    registry.register(tool('git_commit', 'git'));
    const names = registry.listDefinitions().map((definition) => definition.name).sort();
    expect(names).toEqual(['draft_github_issue', 'read_file', 'search_codebase']);
  });

  it('draft_github_issue is Plan mode only', () => {
    const registry = new ToolRegistry({ mode: 'agent', allowedGroups: ['standards', 'search', 'read', 'draft', 'git'] });
    registry.register(tool('draft_github_issue', 'draft'));
    expect(registry.listDefinitions().some((definition) => definition.name === 'draft_github_issue')).toBe(false);
  });
});
