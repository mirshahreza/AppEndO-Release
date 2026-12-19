import { describe, expect, it, vi, beforeEach } from 'vitest';
import { FieldAssistService } from '../fieldAssist.service';
import { aiManager } from '../../../../core/ai/AiManager';

const CHAT_MODEL = {
  id: 'gpt-test',
  name: 'GPT Test',
  provider: 'openai' as const,
  modelId: 'gpt-4.1',
  enabled: true,
  capabilities: { chat: true },
};

vi.mock('../../../../core/ai/AiManager', () => ({
  aiManager: {
    getSettings: vi.fn(),
    processChat: vi.fn(),
    resolveModel: vi.fn(),
  },
}));

describe('FieldAssistService', () => {
  const service = new FieldAssistService();

  beforeEach(() => {
    vi.mocked(aiManager.getSettings).mockReturnValue({
      enabled: true,
      defaultModelId: 'gpt-test',
      models: [CHAT_MODEL],
    } as ReturnType<typeof aiManager.getSettings>);
    vi.mocked(aiManager.resolveModel).mockReturnValue({
      entry: CHAT_MODEL,
      provider: {} as never,
    });
    vi.mocked(aiManager.processChat).mockResolvedValue('Rewritten text');
  });

  it('returns EUA status with chat default model', () => {
    const status = service.getStatus();
    expect(status.aiEnabled).toBe(true);
    expect(status.defaultModelId).toBe('gpt-test');
    expect(status.capabilities['eua.contextMenu']).toBe(true);
  });

  it('reports unavailable when default model is not chat-capable', () => {
    vi.mocked(aiManager.getSettings).mockReturnValue({
      enabled: true,
      defaultModelId: 'dall-e',
      models: [
        { ...CHAT_MODEL, id: 'dall-e', capabilities: { imageGeneration: true } },
      ],
    } as ReturnType<typeof aiManager.getSettings>);
    vi.mocked(aiManager.resolveModel).mockImplementation(() => {
      throw new Error('not registered');
    });

    const status = service.getStatus();
    expect(status.aiEnabled).toBe(false);
    expect(status.defaultModelId).toBeUndefined();
  });

  it('transforms full textarea text with resolved chat model', async () => {
    const result = await service.transformText({
      action: 'formal',
      text: 'hey there',
    });
    expect(result.text).toBe('Rewritten text');
    expect(result.modelId).toBe('gpt-test');
    expect(aiManager.processChat).toHaveBeenCalledWith(expect.any(Array), 'gpt-test', expect.any(String));
  });

  it('sends the transform prompt as the system context, not the default persona (MQA-12)', async () => {
    await service.transformText({ action: 'summarize', text: 'sync orders every hour' });
    const [messages, , systemContext] = vi.mocked(aiManager.processChat).mock.calls.at(-1)!;
    expect(systemContext).toMatch(/Summarize the text/);
    expect(messages).toEqual([{ role: 'user', content: 'sync orders every hour' }]);
  });

  it('masks personal-looking nearby field values for a cloud model, not for a local one (#31 decision 27)', async () => {
    vi.mocked(aiManager.processChat).mockResolvedValue('Suggested');
    const request = {
      mode: 'content' as const,
      fieldLabel: 'Notes',
      neighborFields: [
        { label: 'Mobile', value: '09121234567' },
        { label: 'کد ملی', value: '0012345678' },
        { label: 'City', value: 'Tehran' },
      ],
    };
    await service.contextSuggest(request);
    const cloudPrompt = vi.mocked(aiManager.processChat).mock.calls.at(-1)![0].at(-1)!.content;
    expect(cloudPrompt).toContain('- Mobile: «masked:phone»');
    expect(cloudPrompt).toContain('- کد ملی: «masked:national_id»');
    expect(cloudPrompt).toContain('- City: Tehran');
    expect(cloudPrompt).not.toContain('09121234567');

    const localModel = { ...CHAT_MODEL, id: 'local', provider: 'ollama' as const };
    vi.mocked(aiManager.getSettings).mockReturnValue({
      enabled: true,
      defaultModelId: 'local',
      models: [localModel],
      providers: [],
    } as unknown as ReturnType<typeof aiManager.getSettings>);
    vi.mocked(aiManager.resolveModel).mockReturnValue({ entry: localModel, provider: {} as never } as never);
    await service.contextSuggest(request);
    const localPrompt = vi.mocked(aiManager.processChat).mock.calls.at(-1)![0].at(-1)!.content;
    expect(localPrompt).toContain('- Mobile: 09121234567');
  });

  it('semantic validation parses model JSON', async () => {
    vi.mocked(aiManager.processChat).mockResolvedValue(JSON.stringify({
      ValidationResult: 'Not Valid',
      Reasons: ['Need more detail'],
    }));

    const result = await service.semanticValidateText({
      text: 'Short note',
      rubric: 'Must include two reasons',
    });

    expect(result.valid).toBe(false);
    expect(result.reasons).toEqual(['Need more detail']);
  });

  it('rejects when AI is disabled', async () => {
    vi.mocked(aiManager.getSettings).mockReturnValue({
      enabled: false,
      defaultModelId: 'gpt-test',
      models: [CHAT_MODEL],
    } as ReturnType<typeof aiManager.getSettings>);

    await expect(service.transformText({ action: 'expand', text: 'hello' }))
      .rejects
      .toMatchObject({ statusCode: 503 });
  });
});
