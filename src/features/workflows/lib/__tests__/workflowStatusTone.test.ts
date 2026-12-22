import { describe, expect, it } from 'vitest';
import { workflowStatusToneClass } from '../workflowStatusTone';

describe('workflowStatusToneClass', () => {
  it('shows a running status as in progress, not as a success', () => {
    expect(workflowStatusToneClass('RUNNING')).toContain('blue');
    expect(workflowStatusToneClass('SUCCEEDED')).toContain('emerald');
  });

  it('is neutral for a status that needs no attention or is unknown', () => {
    expect(workflowStatusToneClass('CANCELLED')).toBe(workflowStatusToneClass('SOMETHING_NEW'));
  });
});
