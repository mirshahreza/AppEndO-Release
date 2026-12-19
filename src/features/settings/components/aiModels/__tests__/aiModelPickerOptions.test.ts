import { describe, expect, it } from 'vitest';

import { buildAiModelPickerOptions } from '../aiModelPickerOptions';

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
    ]);

    const gpt4o = options.find((option) => option.id === 'gpt-4o');
    expect(gpt4o?.title).toBe('GPT-4o');
    expect(gpt4o?.metaLines.some((line) => line.includes('Flagship'))).toBe(true);
    expect(gpt4o?.metaLines.some((line) => line.includes('200,000'))).toBe(true);
    expect(gpt4o?.metaLines.some((line) => line.includes('Pricing'))).toBe(true);
  });

  it('lists presets when remote list is empty', () => {
    const options = buildAiModelPickerOptions('google-gemini', []);
    expect(options.some((option) => option.id === 'gemini-2.5-flash')).toBe(true);
  });
});