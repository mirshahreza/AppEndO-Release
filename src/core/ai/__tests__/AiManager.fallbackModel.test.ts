import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AI_SETTINGS } from '../../../shared/api/contracts/ai/constants';
import { normalizeAiSettings } from '../../../shared/api/contracts/ai/validators';
import type { AiModelEntry, AiSettings } from '../../../shared/api/contracts/ai/types';
import type { NativeToolDefinition } from '../tools/ToolRegistry';

/** #203 — an agent run goes on with the fallback model when its own model fails. */

type Turn = { text?: string; toolCalls?: Array<{ id: string; name: string; args: Record<string, unknown> }> };
const chat: Record<string, ReturnType<typeof vi.fn<(...args: unknown[]) => Promise<Turn>>>> = {};
vi.mock('../providers/providerFactory', () => ({
  createProviderForModel: (entry: AiModelEntry) => ({
    getProviderName: () => entry.id,
    chat: vi.fn(async () => ''),
    chatWithTools: (...args: unknown[]) => chat[entry.id]!(...args),
  }),
  createProviderForSettingsModel: vi.fn(),
}));

const { aiManager } = await import('../AiManager');
const { resolveFallbackModelId } = await import('../agent/fallbackModelRoute');

const caps = { chat: true, streaming: false, vision: false, tools: true, embeddings: false, imageGeneration: false, speechToText: false, textToSpeech: false };
const cloud = (id: string, over: Partial<AiModelEntry> = {}): AiModelEntry => ({ id, name: id, provider: 'openai', modelId: id, enabled: true, capabilities: caps, ...over });
const local = (id: string): AiModelEntry => cloud(id, { provider: 'ollama' });

const settings = (models: AiModelEntry[], fallbackModelId?: string): AiSettings => ({
  ...DEFAULT_AI_SETTINGS,
  enabled: true,
  defaultModelId: models[0]!.id,
  providers: [{ provider: 'openai', apiKey: 'test-key' }],
  models,
  agent: { ...DEFAULT_AI_SETTINGS.agent, fallbackModelId },
});

const effect = vi.fn(async () => ({ ok: true as const, summary: 'done' }));
const tool: NativeToolDefinition = {
  name: 'find_operations', description: 'x', group: 'openapi', parameters: { type: 'object', properties: {} }, execute: effect,
};
const run = () => aiManager.processAgentRun({
  mode: 'agent', executionProfile: 'agent_lookup', messages: [{ role: 'user', content: 'hello' }], audience: { audience: 'product' },
  prepareRegistry: async (registry) => registry.register(tool),
});
const step = { toolCalls: [{ id: 'c1', name: 'find_operations', args: {} }] };

beforeEach(() => {
  effect.mockClear();
  chat.main = vi.fn(async () => { throw new Error('main is down'); });
  chat.spare = vi.fn(async () => ({ text: 'from spare' }));
});

describe('fallback model', () => {
  it('answers with it and names it in the result', async () => {
    aiManager.reloadFromSettings(settings([cloud('main'), cloud('spare')], 'spare'));
    expect(await run()).toMatchObject({ text: 'from spare', modelId: 'spare' });
  });

  it('goes on from the step that failed: a tool that ran does not run again, and the failed model is not tried again', async () => {
    chat.main = vi.fn().mockResolvedValueOnce(step).mockRejectedValue(new Error('main is down'));
    chat.spare = vi.fn().mockResolvedValueOnce({ toolCalls: [{ id: 'c2', name: 'find_operations', args: { query: 'b' } }] }).mockResolvedValue({ text: 'done' });
    aiManager.reloadFromSettings(settings([cloud('main'), cloud('spare')], 'spare'));
    expect(await run()).toMatchObject({ text: 'done', modelId: 'spare' });
    expect(chat.main).toHaveBeenCalledTimes(2);
    expect(effect).toHaveBeenCalledTimes(2);
  });

  it('fails as before when there is none, and names both when both fail', async () => {
    aiManager.reloadFromSettings(settings([cloud('main'), cloud('spare')]));
    await expect(run()).rejects.toThrow('main is down');
    expect(chat.spare).not.toHaveBeenCalled();
    chat.spare = vi.fn(async () => { throw new Error('spare is down'); });
    aiManager.reloadFromSettings(settings([cloud('main'), cloud('spare')], 'spare'));
    await expect(run()).rejects.toThrow(/main is down.*spare is down/);
  });

  it('never moves a run from a local to a cloud model', async () => {
    aiManager.reloadFromSettings(settings([local('main'), cloud('spare')], 'spare'));
    await expect(run()).rejects.toThrow('main is down');
    expect(chat.spare).not.toHaveBeenCalled();
    aiManager.reloadFromSettings(settings([local('main'), local('spare')], 'spare'));
    expect(await run()).toMatchObject({ modelId: 'spare' });
  });

  it('is only a model that fits', () => {
    const pick = (spare: AiModelEntry, hasMedia = false) => resolveFallbackModelId({
      modelId: 'main', fallbackModelId: 'spare', models: [cloud('main'), spare], isLocal: () => false, hasMedia,
    });
    expect(pick(cloud('spare'))).toBe('spare');
    expect(pick(cloud('spare', { enabled: false }))).toBeUndefined();
    expect(pick(cloud('spare', { capabilities: { ...caps, tools: false } }))).toBeUndefined();
    expect(pick(cloud('spare'), true)).toBeUndefined();
    expect(() => normalizeAiSettings(settings([cloud('main')], 'gone'))).toThrow('agent.fallbackModelId');
  });
});
