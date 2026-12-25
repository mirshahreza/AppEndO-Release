import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiService, normalizeAskMessagesForModel } from '../ai.service';

const processChat = vi.hoisted(() => vi.fn(async () => 'ok'));
const resolveEntityBlock = vi.hoisted(() => vi.fn(async () => undefined as string | undefined));
const auditLaunch = vi.hoisted(() => vi.fn());
const buildPreload = vi.hoisted(() => vi.fn(async () => ({ block: '' })));

vi.mock('../../../core/ai/AiManager', () => ({
  aiManager: {
    getSettings: () => ({ enabled: true, defaultModelId: 'm1', projectNotes: '' }),
    processChat,
    processChatStream: vi.fn(),
  },
}));

// The agents' settings are in the database, which a unit test does not have.
vi.mock('../ai/agentOverrides.service', () => ({ refreshAgentOverrides: vi.fn(async () => undefined) }));

vi.mock('../ai/chatContextEntity.service', () => ({
  resolveChatContextEntityBlock: resolveEntityBlock,
}));

vi.mock('../ai/chatContextEntityLaunchAudit', () => ({
  auditContextualChatLaunch: auditLaunch,
}));

vi.mock('../ai/pageContextPreload.service', () => ({
  buildPageContextPreload: buildPreload,
}));

describe('normalizeAskMessagesForModel', () => {
  it('#31 keeps attachments as File Store references, out of the message text', () => {
    const attachment = {
      fileId: '0b6f3c1e-7d2a-4c5b-9e8f-1a2b3c4d5e6f',
      name: 'photo.png',
      mimeType: 'image/png',
      kind: 'image' as const,
      size: 6,
    };
    expect(normalizeAskMessagesForModel([{ role: 'user', content: 'describe this', attachments: [attachment] }]))
      .toEqual([{ role: 'user', content: 'describe this', attachments: [attachment] }]);
  });

  it('#31 rejects an attachment that is not a File Store reference', () => {
    expect(() => normalizeAskMessagesForModel([{
      role: 'user',
      content: 'describe this',
      attachments: [{ id: 'att-1', name: 'photo.png', mimeType: 'image/png', kind: 'image', previewUrl: 'data:image/png;base64,abc', size: 6 }],
    }])).toThrow(/File Store reference/);
  });

  it('rejects tool messages in ask chat payloads', () => {
    expect(() => normalizeAskMessagesForModel([{
      role: 'tool',
      content: 'not allowed',
      toolCallId: 'call-1',
    }])).toThrow(/invalid role "tool"/i);
  });
});

describe('AiService.chat (CACL entity context)', () => {
  const service = new AiService();

  beforeEach(() => {
    processChat.mockClear();
    resolveEntityBlock.mockClear();
    auditLaunch.mockClear();
    buildPreload.mockClear();
  });

  it('gives the server-loaded entity block to the model as data, not as system text', async () => {
    resolveEntityBlock.mockResolvedValueOnce('## Attached record — Feedback ticket #9');

    await service.chat(
      [{ role: 'user', content: 'hello' }],
      'm1',
      undefined,
      ['entity'],
      { contextEntity: { type: 'feedback', id: 9 }, auth: { userId: 1 } as never },
    );

    expect(processChat).toHaveBeenCalledWith(
      [
        { role: 'user', content: expect.stringContaining('## Attached record — Feedback ticket #9') },
        { role: 'user', content: 'hello' },
      ],
      'm1',
      expect.not.stringContaining('## Attached record'),
    );
    expect(auditLaunch).toHaveBeenCalledOnce();
  });

  it('builds the ask-mode page preload with the lookup profile, not the Agent coding seeds', async () => {
    await service.chat([{ role: 'user', content: 'hello' }], 'm1');

    expect(buildPreload).toHaveBeenCalledWith(undefined, '', 'ask_lookup');
  });
});
