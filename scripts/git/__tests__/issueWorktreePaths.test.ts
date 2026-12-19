import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { issueWorktreePath, parseIssueWorktreeDirName } from '../issueWorktreePaths';

describe('issueWorktreePaths', () => {
  it('parses AppEndO-wt-<N> directory names', () => {
    expect(parseIssueWorktreeDirName('AppEndO-wt-680')).toBe(680);
    expect(parseIssueWorktreeDirName('appendo-wt-1')).toBeNull();
    expect(parseIssueWorktreeDirName('AppEndO-wt-')).toBeNull();
    expect(parseIssueWorktreeDirName('AppEndO-optional-product-e2e')).toBeNull();
  });

  it('resolves sibling worktree path next to the primary clone', () => {
    const root = path.resolve('C:/Workspace/Projects/AppEndO');
    expect(issueWorktreePath(root, 42)).toBe(path.resolve('C:/Workspace/Projects/AppEndO-wt-42'));
  });
});