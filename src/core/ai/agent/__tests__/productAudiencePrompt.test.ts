import { describe, expect, it, vi } from 'vitest';

vi.mock('../../AiManager', () => ({ aiManager: { getSettings: () => ({ projectNotes: 'SECRET WORKSPACE NOTE' }) } }));

import { assembleAgentContext } from '../contextAssembly';
import { DEFAULT_AI_AGENT_SETTINGS } from '../../../../shared/api/contracts/ai/constants';
import { PRODUCT_AUDIENCE_RULES } from '../../../../shared/api/contracts/ai/assistantAudience';
import type { AgentRunConfig } from '../types';

/** #31 decision 26 — the product audience gets the short product-assistant prompt. */

const base: AgentRunConfig = {
  mode: 'agent',
  agentSettings: DEFAULT_AI_AGENT_SETTINGS,
  executionProfile: 'agent_lookup',
  pageContext: { path: '/us/shop/orders', pageLabel: 'Orders' },
  contextResources: ['notes', 'standards'],
  userMemoryBlock: '<user_memory>prefers short answers</user_memory>',
};

describe('product audience system prompt', () => {
  it('has the product rules and the user\'s blocks, and no coding identity, standards or workspace notes', () => {
    const { systemPrompt } = assembleAgentContext([{ role: 'user', content: 'list my orders' }], { ...base, audience: { audience: 'product', portal: 'shop' } });
    expect(systemPrompt).toContain(PRODUCT_AUDIENCE_RULES);
    expect(systemPrompt).toContain('done in Studio by a developer');
    expect(systemPrompt).toContain('prefers short answers');
    expect(systemPrompt).toContain('/us/shop/orders');
    expect(systemPrompt).not.toContain('development copilot');
    expect(systemPrompt).not.toContain('get_project_standards');
    expect(systemPrompt).not.toContain('SECRET WORKSPACE NOTE');
    expect(systemPrompt).not.toContain('search_codebase');
  });

  it('Studio keeps its prompt', () => {
    const { systemPrompt } = assembleAgentContext([{ role: 'user', content: 'list my orders' }], { ...base, audience: { audience: 'studio' } });
    expect(systemPrompt).not.toContain(PRODUCT_AUDIENCE_RULES);
    expect(systemPrompt).toContain('get_project_standards');
  });
});
