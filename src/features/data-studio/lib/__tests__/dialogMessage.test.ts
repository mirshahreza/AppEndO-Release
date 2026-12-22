import { describe, expect, it } from 'vitest';
import { MutationRefusedError } from '../../../../shared/api/mutationErrorMessage';
import { formatActionError } from '../dialogMessage';

const t = (key: string) => `t:${key}`;

describe('formatActionError', () => {
  it.each([
    'Request failed.',
    'Request failed (500)',
    'Failed to load object dependencies (HTTP 500).',
    'Failed to add foreign-key constraint (HTTP 500).',
    'Internal Server Error',
  ])('shows the translated sentence instead of "%s"', (message) => {
    expect(formatActionError(new Error(message), t, 'x.failed')).toBe('t:x.failed');
  });

  it('keeps the reason the server gave', () => {
    expect(formatActionError(new Error('Column "city" is in use.'), t, 'x.failed')).toBe('Column "city" is in use.');
    expect(formatActionError(new MutationRefusedError('Name is taken.', 'Request failed.'), t, 'x.failed')).toBe('Name is taken.');
    expect(formatActionError(new MutationRefusedError(null, 'Failed to save.'), t, 'x.failed')).toBe('t:x.failed');
  });
});
