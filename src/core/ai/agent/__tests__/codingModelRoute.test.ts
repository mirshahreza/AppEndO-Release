import { describe, expect, it } from 'vitest';
import type { AiModelEntry } from '../../../../shared/api/contracts/ai/types';
import { resolveCodingModelId } from '../codingModelRoute';

const caps = { chat: true, streaming: true, vision: false, tools: true, embeddings: false, imageGeneration: false, speechToText: false, textToSpeech: false };
const model = (id: string, extra: Partial<AiModelEntry> = {}): AiModelEntry => ({ id, name: id, provider: 'openai', modelId: id, enabled: true, capabilities: caps, ...extra });
const models = [model('default-model'), model('coder'), model('picked'), model('no-tools', { capabilities: { ...caps, tools: false } })];

/** #201 phase 2 — separate model config for coding runs. */
describe('resolveCodingModelId (#201)', () => {
  const base = { mode: 'agent' as const, executionProfile: 'agent_implement' as const, defaultModelId: 'default-model', models, codingModelId: 'coder' };

  it('uses the coding model for automatic choices on coding runs', () => {
    expect(resolveCodingModelId({ ...base })).toBe('coder');
    expect(resolveCodingModelId({ ...base, requestedModelId: 'default-model' })).toBe('coder');
  });

  it('keeps an explicit user pick, other modes and profiles, and unset config', () => {
    expect(resolveCodingModelId({ ...base, requestedModelId: 'picked' })).toBe('picked');
    expect(resolveCodingModelId({ ...base, mode: 'ask', executionProfile: 'ask_lookup', requestedModelId: 'default-model' })).toBe('default-model');
    expect(resolveCodingModelId({ ...base, executionProfile: 'agent_plan_review' })).toBeUndefined();
    expect(resolveCodingModelId({ ...base, codingModelId: undefined, requestedModelId: 'default-model' })).toBe('default-model');
  });

  it('ignores a coding model that is disabled, unknown or has no tools', () => {
    expect(resolveCodingModelId({ ...base, codingModelId: 'no-tools' })).toBeUndefined();
    expect(resolveCodingModelId({ ...base, codingModelId: 'missing', requestedModelId: 'default-model' })).toBe('default-model');
    expect(resolveCodingModelId({ ...base, models: [model('default-model'), model('coder', { enabled: false })] })).toBeUndefined();
  });
});
