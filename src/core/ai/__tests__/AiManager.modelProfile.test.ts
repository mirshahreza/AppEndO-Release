import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentRunConfig } from '../agent/types';
import { DEFAULT_AI_SETTINGS } from '../../../shared/api/contracts/ai/constants';
import type { AiModelEntry, AiSettings } from '../../../shared/api/contracts/ai/types';

const captured: AgentRunConfig[] = [];

vi.mock('../agent/AgentOrchestrator', () => ({
  AgentOrchestrator: class {
    async run(_messages: unknown, config: AgentRunConfig) {
      captured.push(config);
      return { text: 'ok', iterationCount: 1, traces: [] };
    }
  },
}));

const { aiManager } = await import('../AiManager');

const caps = { chat: true, streaming: true, vision: false, tools: true, embeddings: false, imageGeneration: false, speechToText: false, textToSpeech: false };

const settingsWith = (model: AiModelEntry): AiSettings => ({
  ...DEFAULT_AI_SETTINGS,
  enabled: true,
  defaultModelId: model.id,
  providers: [{ provider: model.provider, apiKey: 'test-key' }],
  models: [model],
});

const runOnce = async (model: AiModelEntry) => {
  aiManager.reloadFromSettings(settingsWith(model));
  await aiManager.processAgentRun({ mode: 'ask', executionProfile: 'ask_lookup', messages: [{ role: 'user', content: 'hello' }] });
  return captured.at(-1)!;
};

/** #31 A5 — the agent loop takes its context size and tool cap from the model profile. */
describe('AiManager agent run uses the model profile (#31 A5)', () => {
  beforeEach(() => { captured.length = 0; });

  it('condenses a local model history to its profile context size and caps its tools', async () => {
    const config = await runOnce({ id: 'local-qwen', name: 'qwen', provider: 'ollama', modelId: 'qwen2.5:7b', enabled: true, capabilities: caps });
    expect(config.maxTokensPerRun).toBe(32_768);
    expect(config.maxToolsPerTurn).toBe(12);
  });

  it('follows the size and cap the operator set on the model', async () => {
    const config = await runOnce({
      id: 'local-qwen', name: 'qwen', provider: 'ollama', modelId: 'qwen2.5:7b', enabled: true, capabilities: caps,
      contextWindowTokens: 16_000, profile: { maxToolsPerTurn: 5 },
    });
    expect(config.maxTokensPerRun).toBe(16_000);
    expect(config.maxToolsPerTurn).toBe(5);
  });

  it('keeps the run budget for a large cloud model', async () => {
    const config = await runOnce({ id: 'openai-gpt-4-1', name: 'GPT-4.1', provider: 'openai', modelId: 'gpt-4.1', enabled: true, capabilities: caps });
    expect(config.maxTokensPerRun).toBe(DEFAULT_AI_SETTINGS.agent.maxTokensPerRun);
    expect(config.maxToolsPerTurn).toBe(128);
  });
});
