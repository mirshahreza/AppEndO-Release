import { describe, expect, it, vi } from 'vitest';
import { ALWAYS_KEPT_TOOL_NAMES, capToolsForModel } from '../toolCountCap';
import { AgentOrchestrator } from '../AgentOrchestrator';
import { ToolRegistry, type NativeToolDefinition } from '../../tools/ToolRegistry';
import type { IAiProvider, ToolDefinition } from '../../IAiProvider';
import { DEFAULT_AI_AGENT_SETTINGS } from '../../../../shared/api/contracts/ai/constants';
import { AI_CAPABILITY_PACK_CATALOG } from '../../../../shared/api/contracts/ai/capabilityPacks';

const named = (name: string) => ({ name });

/** #31 A5 — the model profile caps the tools of one agent turn. */
describe('capToolsForModel (#31 A5)', () => {
  const p0Tool = AI_CAPABILITY_PACK_CATALOG.find((pack) => pack.tier === 'p0')!.toolNames[0]!;
  const p2Tool = AI_CAPABILITY_PACK_CATALOG.find((pack) => pack.tier === 'p2')?.toolNames[0] ?? 'p2_missing';

  it('returns the list unchanged without a cap or under it', () => {
    const tools = [named('a'), named('b')];
    expect(capToolsForModel(tools, undefined)).toEqual(tools);
    expect(capToolsForModel(tools, 5)).toEqual(tools);
  });

  it('keeps the always-needed tools, then pack tiers, then tools of no pack, in their original order', () => {
    const tools = [named('mcp_custom_tool'), named(p2Tool), named('update_todo_list'), named(p0Tool), named('prune_tool_observations')];
    expect(capToolsForModel(tools, 3).map((tool) => tool.name)).toEqual(['update_todo_list', p0Tool, 'prune_tool_observations']);
    expect(capToolsForModel(tools, 4).map((tool) => tool.name)).toEqual([p2Tool, 'update_todo_list', p0Tool, 'prune_tool_observations']);
  });

  it('never drops an always-needed tool, even under a smaller cap', () => {
    const tools = [...ALWAYS_KEPT_TOOL_NAMES].map(named);
    expect(capToolsForModel([named('x'), ...tools], 1).map((tool) => tool.name)).toEqual([...ALWAYS_KEPT_TOOL_NAMES]);
  });

  it('is applied by the agent loop to the tools sent to the model', async () => {
    const tool = (name: string): NativeToolDefinition => ({
      name,
      description: name,
      group: 'standards',
      parameters: { type: 'object', properties: {} },
      execute: async () => ({ ok: true, summary: 'ok' }),
    });
    const registry = new ToolRegistry({ mode: 'agent', allowedGroups: ['standards'] });
    ['one', 'two', 'three', 'four', 'five'].forEach((name) => registry.register(tool(name)));
    const sentToolCounts: number[] = [];
    const provider: IAiProvider = {
      getProviderName: () => 'mock',
      chat: vi.fn().mockResolvedValue(''),
      chatWithTools: vi.fn().mockImplementation((_messages: unknown, tools: ToolDefinition[]) => {
        sentToolCounts.push(tools.length);
        return Promise.resolve({ text: 'Done.' });
      }),
    };
    const orchestrator = new AgentOrchestrator({ provider, modelId: 'local-model', toolRegistry: registry });
    await orchestrator.run([{ role: 'user', content: 'hello' }], {
      mode: 'agent',
      agentSettings: DEFAULT_AI_AGENT_SETTINGS,
      maxToolsPerTurn: 2,
    });
    expect(sentToolCounts.length).toBeGreaterThan(0);
    expect(Math.max(...sentToolCounts)).toBe(2);
  });
});
