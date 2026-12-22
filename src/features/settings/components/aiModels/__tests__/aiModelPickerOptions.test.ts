import { describe, expect, it } from 'vitest';

import { buildAiModelPickerOptions } from '../aiModelPickerOptions';

const META_TEXT = {
  contextWindow: (tokens: number) => `Context window: ${tokens.toLocaleString('en-US')}`,
  pricing: (value: string) => `Pricing: ${value}`,
};

describe('buildAiModelPickerOptions', () => {
  it('merges preset catalog entries with remote provider metadata', () => {
    const options = buildAiModelPickerOptions('openai', [
      {
        id: 'gpt-4o',
        name: 'GPT-4o',
        description: 'Flagship multimodal model',
        contextLength: 200_000,
        pricingPrompt: '$2.50',
        pricingCompletion: '$10.00',
      },
    ], META_TEXT);

    const gpt4o = options.find((option) => option.id === 'gpt-4o');
    expect(gpt4o?.title).toBe('GPT-4o');
    expect(gpt4o?.metaLines.some((line) => line.includes('Flagship'))).toBe(true);
    expect(gpt4o?.metaLines.some((line) => line.includes('200,000'))).toBe(true);
    expect(gpt4o?.metaLines.some((line) => line.includes('Pricing'))).toBe(true);
  });

  it('lists presets when remote list is empty', () => {
    const options = buildAiModelPickerOptions('google-gemini', [], META_TEXT);
    const flash = options.find((option) => option.id === 'gemini-2.5-flash');
    expect(flash?.metaLines).toEqual(['Context window: 1,048,576']);
  });
});