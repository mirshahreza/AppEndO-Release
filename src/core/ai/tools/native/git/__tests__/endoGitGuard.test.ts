import { describe, expect, it } from 'vitest';
import { checkEndoGitArgs, checkEndoGitOperation } from '../endoGitGuard';

/** #201 hard rule — EndO's git access never touches platform core files. */
describe('checkEndoGitArgs (#201)', () => {
  it.each([
    [['status', '--porcelain=v2']],
    [['diff', '--cached', '--name-only']],
    [['log', '-n', '5']],
    [['add', '--', 'packages/demo/notes.md']],
    [['commit', '-m', 'demo: notes']],
    [['branch', 'feature-x']],
    [['branch', '-d', 'feature-x']],
    [['reset', '--mixed', 'abcdef1']],
  ])('allows %j', (args) => {
    expect(checkEndoGitArgs(args).ok).toBe(true);
  });

  it.each([
    [['checkout', 'main']],
    [['checkout', '--', 'src/core/ai/constants.ts']],
    [['switch', 'main']],
    [['restore', 'src/core/ai/constants.ts']],
    [['restore', '.']],
    [['stash']],
    [['stash', 'pop']],
    [['reset', '--hard', 'HEAD']],
    [['reset', 'HEAD~1']],
    [['clean', '-fd']],
    [['add', '-A']],
    [['add', '.']],
    [['add', '--', 'src/core/ai/constants.ts']],
    [['add', '--', ':(glob)**']],
    [['add', '--', 'packages/*']],
    [['commit', '-am', 'x']],
    [['commit', '--amend', '-m', 'x']],
    [['rm', 'src/core/x.ts']],
    [['mv', 'a', 'b']],
    [['apply', 'patch.diff']],
    [['merge', 'main']],
    [['rebase', 'main']],
    [['cherry-pick', 'abc']],
    [['pull']],
    [['push']],
    [['worktree', 'add', '../x']],
    [['-c', 'core.hooksPath=/tmp', 'status']],
    [['diff', '--output=src/core/x.ts']],
    [['branch', '-f', 'main', 'HEAD~3']],
  ])('refuses %j', (args) => {
    expect(checkEndoGitArgs(args).ok).toBe(false);
  });
});

describe('checkEndoGitOperation (#201)', () => {
  it('allows a commit of explicit package paths', () => {
    expect(checkEndoGitOperation({ operation: 'commit', paths: ['packages/demo/notes.md'] }).ok).toBe(true);
  });

  it('refuses stage-all, missing paths, core paths, checkout and branch checkout', () => {
    expect(checkEndoGitOperation({ operation: 'commit', stageAll: true }).ok).toBe(false);
    expect(checkEndoGitOperation({ operation: 'commit' }).ok).toBe(false);
    expect(checkEndoGitOperation({ operation: 'commit', paths: ['src/core/ai/constants.ts'] }).ok).toBe(false);
    expect(checkEndoGitOperation({ operation: 'checkout' }).ok).toBe(false);
    expect(checkEndoGitOperation({ operation: 'branch', checkout: true }).ok).toBe(false);
    expect(checkEndoGitOperation({ operation: 'branch' }).ok).toBe(false);
    expect(checkEndoGitOperation({ operation: 'branch', checkout: false }).ok).toBe(true);
    expect(checkEndoGitOperation({ operation: 'reset' }).ok).toBe(false);
  });
});
