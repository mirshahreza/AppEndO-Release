import { beforeEach, describe, expect, it, vi } from 'vitest';

/** #31 decision 26 — the Ask chat in a product portal: product prompt, no Studio links in what streams. */

const seen = vi.hoisted(() => ({ systemContext: '' }));
vi.mock('../agentOverrides.service', () => ({ refreshAgentOverrides: async () => {} }));
vi.mock('../../../../core/ai/AiManager', () => ({
  aiManager: {
    getSettings: () => ({ enabled: true, defaultModelId: 'm', projectNotes: 'WORKSPACE NOTE' }),
    resolveModel: () => ({ entry: { capabilities: {} } }),
    processChatStream: async (_messages: unknown, _modelId: unknown, onDelta: (delta: string) => void, systemContext: string) => {
      seen.systemContext = systemContext;
      const deltas = ['Open [the users', ' list](/us/st', 'udio/users) now.'];
      deltas.forEach((delta) => onDelta(delta));
      return { text: deltas.join(''), modelId: 'm', streamed: true };
    },
    processChat: async () => 'See https://app.example.com/studio/settings for that.',
  },
}));

const { AiService } = await import('../../ai.service');

const messages = [{ role: 'user', content: 'how do I add a user?' }];
const pageContext = { path: '/us/shop/orders', pageLabel: 'Orders' };

describe('Ask chat by audience', () => {
  beforeEach(() => {
    seen.systemContext = '';
  });

  it('product: streams and returns text without Studio links, with the product prompt', async () => {
    const service = new AiService();
    const streamed: string[] = [];
    const result = await service.chatStream(messages, undefined, (delta) => streamed.push(delta), pageContext, ['notes'], {
      audience: { audience: 'product', portal: 'shop' },
    });
    expect(streamed.join('')).toBe('Open the users list now.');
    expect(result.body.text).toBe('Open the users list now.');
    expect(seen.systemContext).toContain('done in Studio by a developer');
    expect(seen.systemContext).not.toContain('WORKSPACE NOTE');
  });

  it('product: the non-streamed answer loses its Studio link too', async () => {
    const result = await new AiService().chat(messages, undefined, pageContext, [], { audience: { audience: 'product', portal: 'shop' } });
    expect(result.body.text).toBe('See  for that.');
  });

  it('Studio: text unchanged', async () => {
    const streamed: string[] = [];
    const result = await new AiService().chatStream(messages, undefined, (delta) => streamed.push(delta), { path: '/us/studio/users', pageLabel: 'Users' }, [], {
      audience: { audience: 'studio' },
    });
    expect(streamed.join('')).toBe('Open [the users list](/us/studio/users) now.');
    expect(result.body.text).toBe('Open [the users list](/us/studio/users) now.');
  });
});
