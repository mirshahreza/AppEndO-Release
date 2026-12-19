import { describe, expect, it } from 'vitest';
import { githubActionsApi, githubToken } from '../src/gitTarget';

const noGh = () => '';

describe('GitHub token for following runs (issue #200)', () => {
  it('prefers APPENDO_GITHUB_TOKEN, then GH_TOKEN, then GITHUB_TOKEN', () => {
    expect(githubToken({ APPENDO_GITHUB_TOKEN: 'a', GH_TOKEN: 'b', GITHUB_TOKEN: 'c' }, noGh)).toBe('a');
    expect(githubToken({ GH_TOKEN: 'b', GITHUB_TOKEN: 'c' }, noGh)).toBe('b');
    expect(githubToken({ GITHUB_TOKEN: 'c' }, () => 'gh')).toBe('c');
  });

  it('falls back to the gh login only when no variable is set', () => {
    expect(githubToken({}, () => 'from-gh')).toBe('from-gh');
    expect(githubToken({}, noGh)).toBeNull();
    expect(githubToken({}, () => {
      throw new Error('gh missing');
    })).toBeNull();
  });

  it('has no Actions client without any token', () => {
    expect(githubActionsApi({}, noGh)).toBeNull();
    expect(githubActionsApi({}, () => 'from-gh')).not.toBeNull();
  });
});
