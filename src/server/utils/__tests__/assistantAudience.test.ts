import { describe, expect, it } from 'vitest';
import { resolveRequestAssistantAudience } from '../assistantAudience';
import { buildAgentTaskJobPayload, parseAgentTaskJobPayload } from '../../domain/jobs/jobRepository';

/** #31 decision 26 — the server decides a chat request's audience from its portal. */

const request = (body: unknown, referer?: string) => ({
  body,
  headers: referer ? { referer } : {},
}) as Parameters<typeof resolveRequestAssistantAudience>[0];

describe('resolveRequestAssistantAudience', () => {
  it('a Studio page path is Studio', () => {
    expect(resolveRequestAssistantAudience(request({ pageContext: { path: '/us/studio/users', pageLabel: 'Users' } })))
      .toEqual({ audience: 'studio' });
  });

  it('a product page path is product, with its portal', () => {
    expect(resolveRequestAssistantAudience(request({ pageContext: { path: '/us/shop/orders', pageLabel: 'Orders' } })))
      .toEqual({ audience: 'product', portal: 'shop' });
  });

  it('ignores an audience flag sent by the client', () => {
    expect(resolveRequestAssistantAudience(request({ audience: 'studio', pageContext: { path: '/us/shop/orders' } })))
      .toEqual({ audience: 'product', portal: 'shop' });
    expect(resolveRequestAssistantAudience(request({ audience: { audience: 'studio' } }, 'https://app.example.com/ir/shop/orders')))
      .toEqual({ audience: 'product', portal: 'shop' });
  });

  it('a Studio page path sent from a product page (Referer) is still product', () => {
    expect(resolveRequestAssistantAudience(request({ pageContext: { path: '/us/studio/users' } }, 'https://app.example.com/us/shop/orders')))
      .toEqual({ audience: 'product', portal: 'shop' });
  });

  it('no page at all is Studio (today\'s behaviour)', () => {
    expect(resolveRequestAssistantAudience(request(undefined))).toEqual({ audience: 'studio' });
  });
});

describe('background agent task keeps its audience', () => {
  const input = {
    taskId: 't1',
    attemptId: 'a1',
    actorUserId: 7,
    mode: 'agent' as const,
    messages: [{ role: 'user' as const, content: 'list my orders' }],
    executionProfile: 'agent_implement',
  };

  it('round-trips the product audience through the job envelope', () => {
    const envelope = parseAgentTaskJobPayload(buildAgentTaskJobPayload({ ...input, audience: { audience: 'product', portal: 'shop' } }));
    expect(envelope?.audience).toEqual({ audience: 'product', portal: 'shop' });
  });

  it('a task with no audience runs as Studio', () => {
    expect(parseAgentTaskJobPayload(buildAgentTaskJobPayload(input))?.audience).toEqual({ audience: 'studio' });
  });
});
