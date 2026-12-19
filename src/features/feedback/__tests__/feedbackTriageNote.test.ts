import { describe, expect, it } from 'vitest';
import { triageQuestionsNote, triageQuestionsText } from '../lib/feedbackTriageNote';

describe('triage questions note (#443)', () => {
  it('lists the suggested questions one per line', () => {
    expect(triageQuestionsText(['Which browser?', 'Any error?'])).toBe('- Which browser?\n- Any error?');
  });

  it('drops blank lines from the edited text and is empty when nothing is left', () => {
    expect(triageQuestionsNote('- Which browser?\n\n   \n- Any error?  \n')).toBe('- Which browser?\n- Any error?');
    expect(triageQuestionsNote(' \n\n')).toBe('');
  });
});
