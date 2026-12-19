import { describe, expect, it } from 'vitest';
import { DEFAULT_MAX_TOKENS_PER_RUN, resolveRunTokenBudget } from '../runTokenBudget';

describe('resolveRunTokenBudget', () => {
  it('caps the default budget at a smaller model window (200k budget on a 128k model)', () => {
    expect(resolveRunTokenBudget(undefined, 128_000)).toBe(128_000);
  });

  it('caps a configured budget at the model window', () => {
    expect(resolveRunTokenBudget(300_000, 200_000)).toBe(200_000);
  });

  it('keeps a configured budget that already fits the window', () => {
    expect(resolveRunTokenBudget(64_000, 128_000)).toBe(64_000);
  });

  it('uses the default budget for large-window models', () => {
    expect(resolveRunTokenBudget(undefined, 1_048_576)).toBe(DEFAULT_MAX_TOKENS_PER_RUN);
  });

  it('ignores a missing or invalid window', () => {
    expect(resolveRunTokenBudget(undefined, undefined)).toBe(DEFAULT_MAX_TOKENS_PER_RUN);
    expect(resolveRunTokenBudget(0, 0)).toBe(DEFAULT_MAX_TOKENS_PER_RUN);
  });
});
