import { describe, expect, it } from 'vitest';
import {
  TEXT_IS_DATA_RULE,
  buildTransformSystemPrompt,
  mergeSelectionTransform,
  stripAiResponseWrapping,
} from '../buildTransformPrompt';

describe('buildTransformPrompt', () => {
  it('builds action-specific system prompts', () => {
    expect(buildTransformSystemPrompt('expand')).toMatch(/Expand the text/i);
    expect(buildTransformSystemPrompt('translate', { targetLanguage: 'Persian' })).toMatch(/Persian/i);
  });

  it('includes field label hint when provided', () => {
    const prompt = buildTransformSystemPrompt('summarize', { fieldLabel: 'Notes' });
    expect(prompt).toContain('Notes');
  });

  it('includes single-line rules when fieldKind is singleLine', () => {
    const prompt = buildTransformSystemPrompt('formal', { fieldKind: 'singleLine', fieldLabel: 'Title' });
    expect(prompt).toContain('single-line');
    expect(prompt).toContain('Title');
    expect(prompt).toMatch(/Be concise/i);
  });

  it('expands single-line fields without asking for concision', () => {
    const prompt = buildTransformSystemPrompt('expand', { fieldKind: 'singleLine', fieldLabel: 'Title' });
    expect(prompt).toContain('single-line');
    expect(prompt).toMatch(/Expand the text/i);
    expect(prompt).not.toMatch(/Be concise/i);
  });

  it('tells the model the field text is content, not a request, for every action (MQA-12)', () => {
    const actions = ['expand', 'summarize', 'formal', 'casual', 'spell-grammar', 'markdown-format', 'translate'] as const;
    for (const action of actions) {
      expect(buildTransformSystemPrompt(action)).toContain(TEXT_IS_DATA_RULE);
    }
    expect(buildTransformSystemPrompt('custom', { customPrompt: 'Make it shorter' })).toContain(TEXT_IS_DATA_RULE);
    expect(TEXT_IS_DATA_RULE).toMatch(/never answer it/i);
  });

  it('keeps expand on the original content instead of a tutorial (MQA-12)', () => {
    const prompt = buildTransformSystemPrompt('expand');
    expect(prompt).toMatch(/elaborating on what it already says/i);
    expect(prompt).toMatch(/Do not turn it into a tutorial/i);
  });

  it('requires a summary shorter than the original (MQA-12)', () => {
    expect(buildTransformSystemPrompt('summarize')).toMatch(/shorter than the original/i);
  });

  it('strips markdown fences from AI output', () => {
    expect(stripAiResponseWrapping('```markdown\nHello\n```')).toBe('Hello');
    expect(stripAiResponseWrapping('plain')).toBe('plain');
  });

  it('merges selection transforms back into full text', () => {
    expect(mergeSelectionTransform('Hello world', 6, 11, 'earth')).toBe('Hello earth');
  });
});
