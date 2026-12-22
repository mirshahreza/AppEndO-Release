import { describe, expect, it } from 'vitest';
import { ApiError } from '../client';
import { SessionExpiredError } from '../authSession';
import { assertMutationAccepted, formatDeleteErrorMessage, refusedError } from '../mutationErrorMessage';

const t = (key: string) => key;
const caught = (run: () => void): unknown => {
  try {
    run();
  } catch (error) {
    return error;
  }
  return null;
};
const apiError = (status: number, cause?: unknown) => new ApiError(
  'Technical text.',
  { status, statusText: '', bodySnippet: 'Failed to fetch', path: '/x' },
  { cause },
);

describe('delete error messages', () => {
  it('accepts a successful reply and refuses a 400 or success:false', () => {
    expect(caught(() => assertMutationAccepted({ success: true }, { ok: true }, 'x'))).toBeNull();
    expect(caught(() => assertMutationAccepted({ success: true }, { ok: false }, 'x'))).toBeInstanceOf(Error);
    expect(caught(() => assertMutationAccepted({ success: false }, { ok: true }, 'x'))).toBeInstanceOf(Error);
  });

  it('shows the reason the server gave', () => {
    const error = caught(() => assertMutationAccepted({ success: false, error: 'In use.' }, { ok: false }, 'x'));
    expect(formatDeleteErrorMessage(error, t)).toBe('In use.');
  });

  it('uses the translated fallback when the server gave no reason', () => {
    const error = caught(() => assertMutationAccepted({ success: false }, { ok: false }, 'Delete failed.'));
    expect(formatDeleteErrorMessage(error, t)).toBe('confirmDelete.failed');
    expect(formatDeleteErrorMessage(error, t, 'confirmDelete.clearFailed')).toBe('confirmDelete.clearFailed');
  });

  it('never shows client-built technical text', () => {
    expect(formatDeleteErrorMessage(apiError(0), t)).toBe('confirmDelete.networkError');
    expect(formatDeleteErrorMessage(apiError(502), t)).toBe('confirmDelete.failed');
    const expired = apiError(401, new SessionExpiredError(new Response(null, { status: 401 })));
    expect(formatDeleteErrorMessage(expired, t)).toBe('confirmDelete.sessionExpired');
  });

  it('shows the fallback, not the developer text, when the server gave no reason', () => {
    expect(formatDeleteErrorMessage(refusedError({ success: false }, 'Failed to load roles.'), t, 'x.failed')).toBe('x.failed');
    expect(formatDeleteErrorMessage(refusedError({ error: 'No access.' }, 'Failed to load roles.'), t, 'x.failed')).toBe('No access.');
    expect(formatDeleteErrorMessage(new TypeError('Failed to fetch'), t, 'x.failed')).toBe('confirmDelete.networkError');
  });
});
