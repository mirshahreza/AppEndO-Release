import { describe, expect, it, vi } from 'vitest';

vi.mock('../../AiManager', () => ({ aiManager: { getSettings: () => ({ projectNotes: undefined }) } }));

import { assembleAgentContext } from '../contextAssembly';
import type { AgentRunConfig } from '../types';
import { DEFAULT_AI_AGENT_SETTINGS } from '../../../../shared/api/contracts/ai/constants';
import { computeOpenAiPromptCacheKey, isOfficialOpenAiBaseUrl } from '../../providers/promptCacheBreakpoints';
import { formatTaskRepoMapBlock, fuseRankedPaths } from '../../tools/native/repoMap';

/** #201 phase 2 — prompt caching needs a byte-stable prefix across the iterations of a run. */
describe('prompt cache stability (#201)', () => {
  const repoMapBlock = formatTaskRepoMapBlock(
    [{ id: 'private-vertical', version: '1.2.3' }],
    [{ path: 'packages/private-vertical/src/a.ts', writable: true, exports: ['a'] }, { path: 'src/core/x.ts', writable: false, exports: [] }],
  );
  const config: AgentRunConfig = { mode: 'agent', agentSettings: DEFAULT_AI_AGENT_SETTINGS, executionProfile: 'agent_implement', repoMapBlock };

  it('keeps the system prompt identical while the conversation grows', () => {
    const first = assembleAgentContext([{ role: 'user', content: 'Add a field to the member form' }], config);
    const later = assembleAgentContext([
      { role: 'user', content: 'Add a field to the member form' },
      { role: 'assistant', content: '', toolCalls: [{ id: 't1', name: 'read_file', args: { path: 'a.ts' } }] },
      { role: 'tool', content: 'file text', toolCallId: 't1', name: 'read_file' },
    ], config);
    expect(later.systemPrompt).toBe(first.systemPrompt);
    expect(first.systemPrompt).toContain('## Repo map (compact, ranked for this task)');
    expect(first.systemPrompt).toContain('src/core/x.ts [core, read-only]');
  });

  it('derives one OpenAI prompt_cache_key per model + system prompt', () => {
    const body = (system: string, model = 'gpt-x') => ({ model, tools: [], messages: [{ role: 'system', content: system }, { role: 'user', content: 'u' }] });
    expect(computeOpenAiPromptCacheKey(body('S'))).toBe(computeOpenAiPromptCacheKey({ ...body('S'), messages: [...body('S').messages, { role: 'assistant', content: 'a' }] }));
    expect(computeOpenAiPromptCacheKey(body('S'))).not.toBe(computeOpenAiPromptCacheKey(body('T')));
    expect(computeOpenAiPromptCacheKey(body('S'))).not.toBe(computeOpenAiPromptCacheKey(body('S', 'gpt-y')));
    expect(computeOpenAiPromptCacheKey({ messages: [{ role: 'user', content: 'u' }] })).toBeUndefined();
    expect(isOfficialOpenAiBaseUrl('https://api.openai.com/v1')).toBe(true);
    expect(isOfficialOpenAiBaseUrl('https://openrouter.ai/api/v1')).toBe(false);
  });

  it('repo map ranking and formatting are deterministic and capped', () => {
    expect(fuseRankedPaths([['b', 'a'], ['a', 'c']], 3)).toEqual(['a', 'b', 'c']);
    const many = Array.from({ length: 200 }, (_, index) => ({ path: `packages/p/src/file${index}.ts`, writable: true, exports: ['x'] }));
    const block = formatTaskRepoMapBlock([], many, 1000);
    expect(block.length).toBeLessThanOrEqual(1000);
    expect(formatTaskRepoMapBlock([], many, 1000)).toBe(block);
  });
});
