import { describe, expect, it } from 'vitest';
import {
  MAX_CHAT_CONTEXT_ENTITY_BLOCK_CHARS,
  truncateChatContextEntityBlock,
} from '../chatContextEntityLimits';

describe('truncateChatContextEntityBlock (CACL-Q11)', () => {
  it('passes through short blocks', () => {
    const block = 'short attached record';
    expect(truncateChatContextEntityBlock(block)).toEqual({ text: block, truncated: false });
  });

  it('truncates long blocks under the cap', () => {
    const block = 'x'.repeat(MAX_CHAT_CONTEXT_ENTITY_BLOCK_CHARS + 500);
    const result = truncateChatContextEntityBlock(block);
    expect(result.truncated).toBe(true);
    expect(result.text.length).toBeLessThanOrEqual(MAX_CHAT_CONTEXT_ENTITY_BLOCK_CHARS);
    expect(result.text).toContain('[Attached record truncated');
  });
});