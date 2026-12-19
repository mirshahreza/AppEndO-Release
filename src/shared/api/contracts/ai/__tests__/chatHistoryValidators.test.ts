import { describe, expect, it } from 'vitest';
import { normalizeStoredMessages } from '../chatHistoryValidators';

describe('chatHistoryValidators', () => {
  it('keeps a user message\'s files as File Store references and drops anything else', () => {
    const fileId = '0b6f3c1e-7d2a-4c5b-9e8f-1a2b3c4d5e6f';
    const messages = normalizeStoredMessages([{
      role: 'user',
      content: 'hello',
      attachments: [
        { fileId, name: 'photo.png', mimeType: 'image/png', kind: 'image', size: 6, previewUrl: 'data:image/png;base64,abc' },
        { id: 'att-1', name: 'old.png', mimeType: 'image/png', kind: 'image', previewUrl: 'data:image/png;base64,abc', size: 3 },
      ],
    }]);

    expect(messages).toEqual([{
      role: 'user',
      content: 'hello',
      attachments: [{ fileId, name: 'photo.png', mimeType: 'image/png', kind: 'image', size: 6 }],
    }]);
  });

  it('does not sanitize assistant generated image content', () => {
    const previewUrl = 'data:image/png;base64,abc123';
    const content = `generated\n\n![image](${previewUrl})`;

    expect(normalizeStoredMessages([{ role: 'assistant', content }])[0]?.content).toBe(content);
  });

  it('preserves assistant token usage on stored messages', () => {
    const messages = normalizeStoredMessages([
      { role: 'user', content: 'Hi' },
      {
        role: 'assistant',
        content: 'Hello',
        tokenUsage: { inputTokens: 12, outputTokens: 8 },
      },
    ]);

    expect(messages[1]?.tokenUsage).toEqual({ inputTokens: 12, outputTokens: 8 });
  });

  it('keeps an assistant proposal card, its validation and applied state (MQA-5 reload)', () => {
    const changeSet = {
      id: 'cs-1',
      kind: 'function_source_patch',
      title: 'Server function: greet',
      functionId: 'wf4qa.greet',
      patch: { source: 'export {}', operation: 'create' },
    };
    const [stored] = normalizeStoredMessages([{
      role: 'assistant',
      content: 'Drafted.',
      vibeProposal: { proposalId: 'p-1', changeSets: [changeSet] },
      vibeValidation: { ok: true, violations: [] },
      vibeApplied: true,
    }]);
    expect(stored.vibeProposal).toEqual({ proposalId: 'p-1', changeSets: [changeSet] });
    expect(stored.vibeValidation).toEqual({ ok: true, violations: [] });
    expect(stored.vibeApplied).toBe(true);
  });

  it('drops a malformed proposal and proposal fields on user messages', () => {
    const [assistant, user] = normalizeStoredMessages([
      { role: 'assistant', content: 'x', vibeProposal: { proposalId: 'p-1', changeSets: [{ kind: 'file_patch' }] }, vibeApplied: true },
      { role: 'user', content: 'y', vibeProposal: { proposalId: 'p-2', changeSets: [{ id: 'cs', kind: 'file_patch' }] } },
    ]);
    expect(assistant.vibeProposal).toBeUndefined();
    expect(assistant.vibeApplied).toBeUndefined();
    expect((user as { vibeProposal?: unknown }).vibeProposal).toBeUndefined();
  });
});
