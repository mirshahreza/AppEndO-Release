import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import type { ChatMessage, IAiProvider } from '../../../../../core/ai/IAiProvider';
import type { AiModelEntry, AiSettings } from '../../../../../shared/api/contracts/ai/types';
import { resolveAiModelProfile, type AiModelProfile } from '../../../../../shared/api/contracts/ai/modelProfile';
import { DEFAULT_AI_SETTINGS } from '../../../../../shared/api/contracts/ai/constants';
import { completeDraftTask, type DraftCompletionDeps } from '../structuredDraft';
import type { DraftTaskRoute } from '../draftTasks';

vi.mock('../../../../../core/ai/AiManager', () => ({ aiManager: {} }));

const caps = { chat: true, streaming: true, vision: false, tools: true, embeddings: false, imageGeneration: false, speechToText: false, textToSpeech: false };

const answerSchema = z.object({ title: z.string().min(1), tags: z.array(z.string()) });

type FakeModel = { profile: AiModelProfile; local: boolean; replies: string[]; objects?: unknown[]; failWith?: Error };

/** A fake model registry: each model answers its replies in order (the last one repeats). */
const createDeps = (models: Record<string, FakeModel>) => {
  const chatCalls: Array<{ modelId: string; messages: ChatMessage[]; system?: string }> = [];
  const objectCalls: Array<{ modelId: string; messages: ChatMessage[] }> = [];
  const next = (list: unknown[], index: number) => list[Math.min(index, list.length - 1)];
  const deps: DraftCompletionDeps = {
    getSettings: () => ({ ...DEFAULT_AI_SETTINGS } as AiSettings),
    resolveModel: (modelId) => {
      const fake = models[modelId]!;
      const entry: AiModelEntry = { id: modelId, name: modelId, provider: fake.local ? 'ollama' : 'openai', modelId, enabled: true, capabilities: caps, profile: fake.profile };
      const provider: IAiProvider = {
        getProviderName: () => modelId,
        chat: vi.fn(),
        ...(fake.objects ? {
          chatObject: vi.fn(async (messages: ChatMessage[]) => {
            objectCalls.push({ modelId, messages });
            return next(fake.objects!, objectCalls.filter((call) => call.modelId === modelId).length - 1);
          }),
        } : {}),
      };
      return { entry, provider };
    },
    resolveProfile: (_settings, entry) => resolveAiModelProfile(entry, { local: models[entry.id]!.local }),
    chat: vi.fn(async (messages: ChatMessage[], modelId: string, system?: string) => {
      chatCalls.push({ modelId, messages, system });
      const fake = models[modelId]!;
      if (fake.failWith) throw fake.failWith;
      return next(fake.replies, chatCalls.filter((call) => call.modelId === modelId).length - 1) as string;
    }),
  };
  return { deps, chatCalls, objectCalls };
};

const direct = (modelId: string): DraftTaskRoute => ({ task: 'api-chat-description', modelId, routedToLocal: false, privacyModelId: modelId });
const routed: DraftTaskRoute = { task: 'api-chat-description', modelId: 'local', routedToLocal: true, fallbackModelId: 'cloud', privacyModelId: 'cloud' };
const messages: ChatMessage[] = [{ role: 'user', content: 'Describe it.' }];
const GOOD = '{"title":"Create customer","tags":["crm"]}';

/** #31 A5 — one helper for every draft task: structured output, repair rounds, fallback. */
describe('completeDraftTask (#31 A5)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('native: asks the provider for structured output and validates it', async () => {
    const { deps, chatCalls, objectCalls } = createDeps({
      cloud: { profile: { structuredOutput: 'native' }, local: false, replies: [], objects: [{ title: 'Create customer', tags: [] }] },
    });
    const result = await completeDraftTask({ route: direct('cloud'), messages, system: 'S', schema: answerSchema }, deps);
    expect(result).toMatchObject({ valid: true, mode: 'native', attempts: 1, fellBack: false, modelId: 'cloud', value: { title: 'Create customer', tags: [] } });
    expect(JSON.parse(result.text)).toEqual({ title: 'Create customer', tags: [] });
    expect(objectCalls).toHaveLength(1);
    expect(chatCalls).toHaveLength(0);
  });

  it('native: repairs an object that fails the schema, quoting the errors', async () => {
    const { deps, objectCalls } = createDeps({
      cloud: { profile: { structuredOutput: 'native', repairRounds: 1 }, local: false, replies: [], objects: [{ title: '' }, { title: 'Fixed', tags: [] }] },
    });
    const result = await completeDraftTask({ route: direct('cloud'), messages, schema: answerSchema }, deps);
    expect(result).toMatchObject({ valid: true, attempts: 2, value: { title: 'Fixed' } });
    const repair = objectCalls[1]!.messages.at(-1)!;
    expect(repair.role).toBe('user');
    expect(repair.content).toContain('title');
  });

  it('native: falls back to the schema in the prompt when the provider has no structured output', async () => {
    const { deps, chatCalls } = createDeps({ cloud: { profile: { structuredOutput: 'native' }, local: false, replies: [GOOD] } });
    const result = await completeDraftTask({ route: direct('cloud'), messages, system: 'S', schema: answerSchema }, deps);
    expect(result).toMatchObject({ valid: true, mode: 'json-prompt' });
    expect(chatCalls[0]!.system).toContain('JSON Schema');
  });

  it('json-prompt: writes the schema into the prompt and parses a fenced reply', async () => {
    const { deps, chatCalls } = createDeps({ local: { profile: {}, local: true, replies: ['Here:\n```json\n' + GOOD + '\n```'] } });
    const result = await completeDraftTask({ route: direct('local'), messages, system: 'Task rules.', schema: answerSchema }, deps);
    expect(result).toMatchObject({ valid: true, mode: 'json-prompt', attempts: 1, value: { title: 'Create customer', tags: ['crm'] } });
    expect(chatCalls[0]!.system).toMatch(/^Task rules\.\n\n.*JSON Schema/s);
    expect(chatCalls[0]!.system).toContain('"tags"');
  });

  it('json-prompt: repairs with the validation errors, then succeeds', async () => {
    const { deps, chatCalls } = createDeps({ local: { profile: { repairRounds: 2 }, local: true, replies: ['not json', '{"title":"x"}', GOOD] } });
    const result = await completeDraftTask({ route: direct('local'), messages, schema: answerSchema }, deps);
    expect(result).toMatchObject({ valid: true, attempts: 3 });
    expect(chatCalls).toHaveLength(3);
    const lastCall = chatCalls[2]!.messages;
    expect(lastCall.map((message) => message.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user']);
    expect(lastCall.at(-1)!.content).toContain('tags');
    expect(lastCall.at(-2)!.content).toBe('{"title":"x"}');
  });

  it('json-prompt: gives up after the repair rounds and returns the last reply', async () => {
    const { deps, chatCalls } = createDeps({ local: { profile: { repairRounds: 1 }, local: true, replies: ['nope'] } });
    const result = await completeDraftTask({ route: direct('local'), messages, schema: answerSchema }, deps);
    expect(result).toMatchObject({ valid: false, attempts: 2, text: 'nope', fellBack: false });
    expect(result.errors?.length).toBeGreaterThan(0);
    expect(chatCalls).toHaveLength(2);
  });

  it('sends a smaller wire schema when given, and still validates against the full schema', async () => {
    const { deps, chatCalls } = createDeps({ local: { profile: { repairRounds: 1 }, local: true, replies: ['{"title":"","tags":[]}', GOOD] } });
    const wireSchema = z.object({ title: z.string(), tags: z.array(z.unknown()) });
    const result = await completeDraftTask({ route: direct('local'), messages, schema: answerSchema, wireSchema }, deps);
    expect(result).toMatchObject({ valid: true, attempts: 2 });
    expect(chatCalls[0]!.system).not.toContain('minLength');
    expect(chatCalls[1]!.messages.at(-1)!.content).toContain('title');
  });

  it('none: one plain chat call, as before, without schema text or repair', async () => {
    const { deps, chatCalls } = createDeps({ cloud: { profile: { structuredOutput: 'none', repairRounds: 3 }, local: false, replies: ['plain'] } });
    const result = await completeDraftTask({ route: direct('cloud'), messages, system: 'S', schema: answerSchema }, deps);
    expect(result).toMatchObject({ valid: false, mode: 'none', attempts: 1, text: 'plain' });
    expect(chatCalls).toEqual([{ modelId: 'cloud', messages, system: 'S' }]);
  });

  it('a task without a schema is one plain chat call', async () => {
    const { deps, chatCalls } = createDeps({ local: { profile: {}, local: true, replies: ['A short answer.'] } });
    const result = await completeDraftTask({ route: direct('local'), messages, system: 'S' }, deps);
    expect(result).toMatchObject({ valid: true, mode: 'none', text: 'A short answer.', attempts: 1 });
    expect(chatCalls).toHaveLength(1);
  });

  describe('hybrid routing', () => {
    it('a routed task the local model answers stays local', async () => {
      const { deps, chatCalls } = createDeps({
        local: { profile: {}, local: true, replies: [GOOD] },
        cloud: { profile: {}, local: false, replies: [], objects: [{ title: 'never', tags: [] }] },
      });
      const result = await completeDraftTask({ route: routed, messages, schema: answerSchema }, deps);
      expect(result).toMatchObject({ valid: true, modelId: 'local', fellBack: false });
      expect(chatCalls.every((call) => call.modelId === 'local')).toBe(true);
    });

    it('falls back once to the default model when the local answer fails after its repair rounds', async () => {
      const { deps, chatCalls, objectCalls } = createDeps({
        local: { profile: { repairRounds: 2 }, local: true, replies: ['bad'] },
        cloud: { profile: { structuredOutput: 'native' }, local: false, replies: [], objects: [{ title: 'Cloud', tags: [] }] },
      });
      const result = await completeDraftTask({ route: routed, messages, schema: answerSchema }, deps);
      expect(result).toMatchObject({ valid: true, modelId: 'cloud', fellBack: true, attempts: 4 });
      expect(chatCalls).toHaveLength(3);
      expect(objectCalls).toHaveLength(1);
    });

    it('falls back once when the local model errors, and does not retry the fallback', async () => {
      const { deps } = createDeps({
        local: { profile: {}, local: true, replies: [], failWith: new Error('connect ECONNREFUSED') },
        cloud: { profile: { structuredOutput: 'json-prompt', repairRounds: 0 }, local: false, replies: ['still bad'] },
      });
      const result = await completeDraftTask({ route: routed, messages, schema: answerSchema }, deps);
      expect(result).toMatchObject({ valid: false, modelId: 'cloud', fellBack: true, attempts: 2 });
    });

    it('a model error on a direct route is thrown', async () => {
      const { deps } = createDeps({ cloud: { profile: {}, local: false, replies: [], failWith: new Error('boom') } });
      await expect(completeDraftTask({ route: direct('cloud'), messages }, deps)).rejects.toThrow('boom');
    });
  });
});
