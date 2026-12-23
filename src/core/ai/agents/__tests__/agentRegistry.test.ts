import { describe, expect, it } from 'vitest';
import { toolAllowedForAgent } from '../../../../shared/api/contracts/ai/agentDefinition';
import { agentRegistry, AgentRegistry } from '../agentRegistry';
import { PRODUCT_ASSISTANT, STUDIO_ASSISTANT } from '../coreAgentDefinitions';

/** #242 — agent definitions: who answers where, and that a definition only narrows. */

const PRODUCT = { audience: 'product', portal: 'shop' } as const;

describe('agent registry', () => {
  it('gives each audience its core assistant, and Studio when nothing is known', () => {
    expect(agentRegistry.forAudience(PRODUCT)).toBe(PRODUCT_ASSISTANT);
    expect(agentRegistry.forAudience({ audience: 'studio' })).toBe(STUDIO_ASSISTANT);
    expect(agentRegistry.forAudience(undefined)).toBe(STUDIO_ASSISTANT);
    expect(agentRegistry.list().map((agent) => agent.key)).toEqual(['core.product-assistant', 'core.studio-assistant']);
  });

  it('refuses two agents with one key', () => {
    expect(() => new AgentRegistry([PRODUCT_ASSISTANT, PRODUCT_ASSISTANT])).toThrow(/duplicate agent key/);
  });
});

describe('package agents', () => {
  const agent = { ...PRODUCT_ASSISTANT, key: 'shop-demo.helper', packageId: 'shop-demo', portal: 'shop' };

  it('answers in its own portal only, and leaves with its package', () => {
    const registry = new AgentRegistry();
    registry.registerPackage({ packageId: 'shop-demo', agents: [agent], skills: [] });
    expect(registry.forAudience({ audience: 'product', portal: 'Shop' })).toBe(agent);
    expect(registry.forAudience({ audience: 'product', portal: 'other' })).toBe(PRODUCT_ASSISTANT);
    expect(registry.forAudience({ audience: 'studio', portal: 'shop' })).toBe(STUDIO_ASSISTANT);
    // A chat keeps the agent it started with, in any product portal, but never in Studio.
    expect(registry.forAudience({ audience: 'product', portal: 'other', agentKey: agent.key })).toBe(agent);
    expect(registry.forAudience({ audience: 'studio', agentKey: agent.key })).toBe(STUDIO_ASSISTANT);
    expect(registry.forAudience({ audience: 'product', agentKey: STUDIO_ASSISTANT.key })).toBe(PRODUCT_ASSISTANT);
    registry.retainPackages(new Set());
    expect(registry.forAudience({ audience: 'product', portal: 'shop', agentKey: agent.key })).toBe(PRODUCT_ASSISTANT);
    expect(registry.forAudience(PRODUCT)).toBe(PRODUCT_ASSISTANT);
    expect(registry.get(agent.key)).toBeUndefined();
  });

  it('refuses a second package on the same portal, and lets a package replace its own content', () => {
    const registry = new AgentRegistry();
    registry.registerPackage({ packageId: 'shop-demo', agents: [agent], skills: [] });
    registry.registerPackage({ packageId: 'shop-demo', agents: [{ ...agent, version: 2 }], skills: [] });
    expect(registry.get(agent.key)?.version).toBe(2);
    expect(() => registry.registerPackage({ packageId: 'b', agents: [{ ...agent, key: 'b.helper' }], skills: [] })).toThrow(/portal "shop"/);
  });
});

describe('toolAllowedForAgent', () => {
  it('lets a definition narrow the audience, never widen it', () => {
    const narrow = { toolNames: ['find_operations', 'query_readonly'] };
    expect(toolAllowedForAgent(narrow, PRODUCT, 'find_operations', 'native')).toBe(true);
    expect(toolAllowedForAgent(narrow, PRODUCT, 'run_operation', 'native')).toBe(false);
    expect(toolAllowedForAgent(narrow, PRODUCT, 'query_readonly', 'native')).toBe(false);
    expect(toolAllowedForAgent(narrow, undefined, 'find_operations', 'mcp')).toBe(false);
  });

  it('keeps the audience\'s own tools for the core assistants', () => {
    expect(toolAllowedForAgent(PRODUCT_ASSISTANT, PRODUCT, 'run_operation', 'native')).toBe(true);
    expect(toolAllowedForAgent(PRODUCT_ASSISTANT, PRODUCT, 'draft_file_patch', 'native')).toBe(false);
    expect(toolAllowedForAgent(STUDIO_ASSISTANT, undefined, 'any_mcp_tool', 'mcp')).toBe(true);
  });
});
