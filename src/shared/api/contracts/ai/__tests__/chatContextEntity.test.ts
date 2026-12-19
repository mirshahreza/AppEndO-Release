import { describe, expect, it } from 'vitest';
import {
  normalizeAiChatContextEntityRef,
  normalizeAiChatLaunchDescriptor,
  toAiChatContextEntityRef,
} from '../chatContextEntity';
import {
  isChatContextResourceAvailable,
  normalizeChatContextResourceIds,
  resolveChatContextResources,
} from '../chatContextResources';

describe('CACL-0-1 launch contract', () => {
  it('accepts only a known entity type with a positive integer id', () => {
    expect(normalizeAiChatContextEntityRef({ type: 'feedback', id: 31 })).toEqual({ type: 'feedback', id: 31 });
    expect(normalizeAiChatContextEntityRef({ type: 'feedback', id: ' 31 ' })).toEqual({ type: 'feedback', id: 31 });
    expect(normalizeAiChatContextEntityRef({ type: 'feedback', id: 0 })).toBeUndefined();
    expect(normalizeAiChatContextEntityRef({ type: 'feedback', id: 1.5 })).toBeUndefined();
    expect(normalizeAiChatContextEntityRef({ type: 'feedback', id: '31; drop' })).toBeUndefined();
    expect(normalizeAiChatContextEntityRef({ type: 'users', id: 1 })).toBeUndefined();
    expect(normalizeAiChatContextEntityRef({ type: 'work-item', id: '42' })).toEqual({ type: 'work-item', id: 42 });
    expect(normalizeAiChatContextEntityRef({ type: 'task', id: 1 })).toBeUndefined();
    expect(normalizeAiChatContextEntityRef('feedback:31')).toBeUndefined();
    expect(normalizeAiChatContextEntityRef(null)).toBeUndefined();
  });

  it('drops any extra fields: only type and id ever reach the server', () => {
    expect(normalizeAiChatContextEntityRef({ type: 'feedback', id: 7, body: 'secret', title: 'x' }))
      .toEqual({ type: 'feedback', id: 7 });
  });

  it('normalizes a launch descriptor and needs a title', () => {
    const descriptor = normalizeAiChatLaunchDescriptor({
      source: 'feedback-inbox',
      entityType: 'feedback',
      entityId: 31,
      title: ' Ticket #31 ',
      suggestedPrompt: 'Summarize this ticket.',
    });
    expect(descriptor).toEqual({
      source: 'feedback-inbox',
      entityType: 'feedback',
      entityId: 31,
      title: 'Ticket #31',
      suggestedPrompt: 'Summarize this ticket.',
    });
    expect(toAiChatContextEntityRef(descriptor!)).toEqual({ type: 'feedback', id: 31 });
    expect(normalizeAiChatLaunchDescriptor({ entityType: 'feedback', entityId: 31, title: '' })).toBeNull();
    expect(normalizeAiChatLaunchDescriptor({ entityType: 'task', entityId: 31, title: 'x' })).toBeNull();
  });

  it('the entity resource exists only while a record is attached', () => {
    const contextEntity = { type: 'feedback' as const, id: 31 };
    expect(normalizeChatContextResourceIds(['page', 'entity', 'entity'])).toEqual(['page', 'entity']);
    expect(isChatContextResourceAvailable('entity')).toBe(false);
    expect(isChatContextResourceAvailable('entity', undefined, { contextEntity })).toBe(true);
    expect(resolveChatContextResources('ask', ['entity'], undefined, {})).not.toContain('entity');
    expect(resolveChatContextResources('ask', ['entity'], undefined, { contextEntity })).toContain('entity');
    expect(resolveChatContextResources('agent', ['entity'], undefined, { contextEntity })).toContain('entity');
  });
});
