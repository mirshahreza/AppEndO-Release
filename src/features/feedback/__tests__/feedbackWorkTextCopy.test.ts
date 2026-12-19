import { describe, expect, it } from 'vitest';
import { formatWorkTextForCopy } from '../lib/feedbackWorkTextCopy';

describe('formatWorkTextForCopy (#440)', () => {
  it('joins title, description and one bullet per non-empty criterion line', () => {
    expect(formatWorkTextForCopy(
      { title: ' Title ', description: 'Body', criteria: 'First\n\n  Second  ' },
      'Acceptance criteria',
    )).toBe('Title\n\nBody\n\nAcceptance criteria:\n- First\n- Second');
  });

  it('leaves the criteria block out when there are none', () => {
    expect(formatWorkTextForCopy({ title: 'T', description: 'D', criteria: ' \n' }, 'AC')).toBe('T\n\nD');
  });
});
