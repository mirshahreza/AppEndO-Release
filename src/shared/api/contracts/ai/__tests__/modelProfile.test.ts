import { describe, expect, it } from 'vitest';
import {
  CLOUD_MODEL_PROFILE_DEFAULTS,
  LOCAL_MODEL_PROFILE_DEFAULTS,
  normalizeAiModelProfile,
  resolveAiModelProfile,
} from '../modelProfile';
import { AiValidationError } from '../errors';
import { normalizeAiAgentSettings } from '../agentValidators';
import { normalizeAiModelEntry, normalizeAiSettings } from '../validators';
import { DEFAULT_AI_SETTINGS } from '../constants';

const caps = { chat: true, streaming: true, vision: false, tools: true, embeddings: false, imageGeneration: false, speechToText: false, textToSpeech: false };

/** #31 A5 — per-model profile contract. */
describe('model profile (#31 A5)', () => {
  it('fills empty fields with the cloud or local defaults', () => {
    expect(resolveAiModelProfile({}, { local: false })).toEqual({ ...CLOUD_MODEL_PROFILE_DEFAULTS, local: false });
    expect(resolveAiModelProfile({}, { local: true })).toEqual({ ...LOCAL_MODEL_PROFILE_DEFAULTS, local: true });
    expect(LOCAL_MODEL_PROFILE_DEFAULTS).toMatchObject({ structuredOutput: 'json-prompt', tier: 'simple', repairRounds: 2, maxToolsPerTurn: 12 });
    expect(CLOUD_MODEL_PROFILE_DEFAULTS).toMatchObject({ structuredOutput: 'native', tier: 'capable' });
  });

  it('keeps what the operator set, and the catalog context size only for cloud models', () => {
    const resolved = resolveAiModelProfile(
      { contextWindowTokens: 16_384, profile: { maxToolsPerTurn: 6, repairRounds: 0, structuredOutput: 'none', tier: 'capable' } },
      { local: true },
    );
    expect(resolved).toEqual({ contextWindowTokens: 16_384, maxToolsPerTurn: 6, repairRounds: 0, structuredOutput: 'none', tier: 'capable', local: true });
    expect(resolveAiModelProfile({}, { local: false, catalogContextWindowTokens: 1_000_000 }).contextWindowTokens).toBe(1_000_000);
    expect(resolveAiModelProfile({}, { local: true, catalogContextWindowTokens: 1_000_000 }).contextWindowTokens).toBe(32_768);
  });

  it('validates the profile fields', () => {
    expect(normalizeAiModelProfile(undefined, 'm')).toBeUndefined();
    expect(normalizeAiModelProfile({}, 'm')).toBeUndefined();
    expect(normalizeAiModelProfile({ repairRounds: '2', structuredOutput: '', tier: 'simple' }, 'm')).toEqual({ repairRounds: 2, tier: 'simple' });
    expect(() => normalizeAiModelProfile({ repairRounds: 4 }, 'm')).toThrow(AiValidationError);
    expect(() => normalizeAiModelProfile({ repairRounds: 1.5 }, 'm')).toThrow(/whole number/);
    expect(() => normalizeAiModelProfile({ maxToolsPerTurn: 0 }, 'm')).toThrow(/maxToolsPerTurn/);
    expect(() => normalizeAiModelProfile({ structuredOutput: 'xml' }, 'm')).toThrow(/structuredOutput/);
    expect(() => normalizeAiModelProfile({ tier: 'huge' }, 'm')).toThrow(/tier/);
    expect(() => normalizeAiModelProfile('native', 'm')).toThrow(/must be an object/);
  });

  it('is stored on the model entry', () => {
    const entry = normalizeAiModelEntry({
      id: 'local-qwen', name: 'qwen', provider: 'ollama', modelId: 'qwen2.5:7b', capabilities: caps,
      profile: { maxToolsPerTurn: 8, structuredOutput: 'json-prompt' },
    });
    expect(entry.profile).toEqual({ maxToolsPerTurn: 8, structuredOutput: 'json-prompt' });
  });
});

describe('hybrid routing settings (#31 A5)', () => {
  it('is off by default and needs a local model while on', () => {
    expect(normalizeAiAgentSettings({}).routeSimpleTasksToLocalModel).toBe(false);
    expect(() => normalizeAiAgentSettings({ routeSimpleTasksToLocalModel: true })).toThrow(/simpleTaskLocalModelId/);
    expect(normalizeAiAgentSettings({ routeSimpleTasksToLocalModel: true, simpleTaskLocalModelId: ' local-qwen ' }))
      .toMatchObject({ routeSimpleTasksToLocalModel: true, simpleTaskLocalModelId: 'local-qwen' });
  });

  it('rejects a local model id that names no model', () => {
    const models = [{ id: 'local-qwen', name: 'qwen', provider: 'ollama', modelId: 'qwen2.5:7b', capabilities: caps }];
    const agent = { ...DEFAULT_AI_SETTINGS.agent, routeSimpleTasksToLocalModel: true };
    expect(normalizeAiSettings({ models, agent: { ...agent, simpleTaskLocalModelId: 'local-qwen' } }).agent.simpleTaskLocalModelId).toBe('local-qwen');
    expect(() => normalizeAiSettings({ models, agent: { ...agent, simpleTaskLocalModelId: 'missing' } })).toThrow(/does not match any model/);
  });
});
