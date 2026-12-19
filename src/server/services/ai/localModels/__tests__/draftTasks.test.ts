import { describe, expect, it } from 'vitest';
import type { AiModelEntry, AiSettings } from '../../../../../shared/api/contracts/ai/types';
import { DEFAULT_AI_SETTINGS } from '../../../../../shared/api/contracts/ai/constants';
import {
  DRAFT_TASKS,
  SIMPLE_DRAFT_TASKS,
  resolveDraftTaskRoute,
  workflowDraftTaskFor,
} from '../draftTasks';
import { resolveRuntimeModelProfile } from '../modelProfileRuntime';

const caps = { chat: true, streaming: true, vision: false, tools: true, embeddings: false, imageGeneration: false, speechToText: false, textToSpeech: false };
const model = (id: string, extra: Partial<AiModelEntry> = {}): AiModelEntry => ({
  id, name: id, provider: 'openai', modelId: id, enabled: true, capabilities: caps, ...extra,
});

const settings = (agent: Partial<AiSettings['agent']>): AiSettings => ({
  ...DEFAULT_AI_SETTINGS,
  defaultModelId: 'cloud',
  models: [model('cloud'), model('local', { provider: 'ollama', modelId: 'qwen2.5:7b' })],
  agent: { ...DEFAULT_AI_SETTINGS.agent, ...agent },
});

/** #31 A5 — hybrid routing of draft tasks. */
describe('draft task routing (#31 A5)', () => {
  it('lists coding drafts as not simple and declarative drafts as simple', () => {
    expect(SIMPLE_DRAFT_TASKS.has('api-chat-description')).toBe(true);
    expect(SIMPLE_DRAFT_TASKS.has('db-enrichment-labels')).toBe(true);
    expect(SIMPLE_DRAFT_TASKS.has('feedback-translation')).toBe(true);
    expect(SIMPLE_DRAFT_TASKS.has('server-function-draft')).toBe(false);
    expect(SIMPLE_DRAFT_TASKS.has('sql-console-draft')).toBe(false);
    expect(SIMPLE_DRAFT_TASKS.has('workflow-draft')).toBe(false);
    expect(Object.keys(DRAFT_TASKS).length).toBeGreaterThan(SIMPLE_DRAFT_TASKS.size);
  });

  it('keeps the default model while the switch is off', () => {
    expect(resolveDraftTaskRoute(settings({}), 'api-chat-description', { modelId: 'cloud', modelWasRequested: false }))
      .toEqual({ task: 'api-chat-description', modelId: 'cloud', routedToLocal: false, privacyModelId: 'cloud' });
  });

  it('sends a simple task to the local model while on, with the default model as fallback and privacy model', () => {
    const on = settings({ routeSimpleTasksToLocalModel: true, simpleTaskLocalModelId: 'local' });
    expect(resolveDraftTaskRoute(on, 'field-assist-extract', { modelId: 'cloud', modelWasRequested: false }))
      .toEqual({ task: 'field-assist-extract', modelId: 'local', routedToLocal: true, fallbackModelId: 'cloud', privacyModelId: 'cloud' });
  });

  it('keeps coding tasks, user-picked models and unusable local models on the given model', () => {
    const on = settings({ routeSimpleTasksToLocalModel: true, simpleTaskLocalModelId: 'local' });
    expect(resolveDraftTaskRoute(on, 'server-function-draft', { modelId: 'cloud', modelWasRequested: false }).routedToLocal).toBe(false);
    expect(resolveDraftTaskRoute(on, 'api-chat-description', { modelId: 'cloud', modelWasRequested: true }).routedToLocal).toBe(false);
    const disabled = { ...on, models: [model('cloud'), model('local', { provider: 'ollama', enabled: false })] };
    expect(resolveDraftTaskRoute(disabled, 'api-chat-description', { modelId: 'cloud', modelWasRequested: false }).routedToLocal).toBe(false);
  });

  it('treats only a short workflow request with no earlier turns as simple', () => {
    expect(workflowDraftTaskFor('Add a delay of one minute after send-email-1', 0)).toBe('workflow-draft-short');
    expect(workflowDraftTaskFor('Add a delay', 2)).toBe('workflow-draft');
    expect(workflowDraftTaskFor('x'.repeat(400), 0)).toBe('workflow-draft');
  });
});

describe('resolveRuntimeModelProfile (#31 A5)', () => {
  it('gives local defaults to Ollama and local OpenAI-compatible servers, cloud defaults to the rest', () => {
    const providers: AiSettings['providers'] = [
      { provider: 'openai-compatible', baseUrl: 'http://localhost:1234/v1' },
    ];
    expect(resolveRuntimeModelProfile({ providers }, model('o', { provider: 'ollama' })))
      .toMatchObject({ local: true, contextWindowTokens: 32_768, maxToolsPerTurn: 12, structuredOutput: 'json-prompt', tier: 'simple' });
    expect(resolveRuntimeModelProfile({ providers }, model('lm', { provider: 'openai-compatible' })))
      .toMatchObject({ local: true, structuredOutput: 'json-prompt' });
    expect(resolveRuntimeModelProfile({ providers: [] }, model('gw', { provider: 'openai-compatible', baseUrl: 'https://api.example.com/v1' })))
      .toMatchObject({ local: false, structuredOutput: 'native', tier: 'capable' });
    expect(resolveRuntimeModelProfile({ providers: [] }, model('or', { provider: 'openrouter' })))
      .toMatchObject({ local: false, contextWindowTokens: 128_000, maxToolsPerTurn: 128 });
  });

  it('uses the catalog context size of a known cloud model', () => {
    const profile = resolveRuntimeModelProfile({ providers: [] }, model('openai-gpt-4-1', { modelId: 'gpt-4.1' }));
    expect(profile.contextWindowTokens).toBeGreaterThan(128_000);
  });
});
