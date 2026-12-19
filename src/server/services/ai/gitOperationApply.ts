import type { GitOperationChangeSet } from '../../../shared/api/contracts/ai/agentTypes';
import {
  formatGitToolResult,
  getGitCurrentBranch,
  getGitHeadHash,
  gitBranchExists,
  validateGitBranchName,
  validateGitPath,
  validateGitRef,
} from '../../../core/ai/tools/native/git/gitRunner';
import {
  checkEndoGitOperation,
  findStagedPlatformCorePaths,
  runEndoGit as runGit,
} from '../../../core/ai/tools/native/git/endoGitGuard';

export type GitOperationBeforeSnapshot = {
  branch: string;
  headHash: string | null;
  branchExisted?: boolean;
  createdBranch?: string;
};

// A function declaration (not an arrow) so TypeScript narrows after a call.
function failApply(summary: string): never {
  throw new Error(summary);
}

const assertGitSuccess = (result: Awaited<ReturnType<typeof runGit>>, action: string): void => {
  if (!result.ok) {
    failApply(result.summary || `Git ${action} failed.`);
  }
};

export const applyGitOperationChangeSet = async (
  changeSet: GitOperationChangeSet,
): Promise<{ target: string; before: GitOperationBeforeSnapshot }> => {
  // #201 hard rule — git operations never touch platform core files.
  const allowed = checkEndoGitOperation(changeSet);
  if (allowed.ok === false) {
    failApply(allowed.error);
  }

  const branch = await getGitCurrentBranch();
  const headHash = await getGitHeadHash();

  switch (changeSet.operation) {
    case 'commit':
      return applyGitCommit(changeSet, { branch, headHash });
    case 'branch':
      return applyGitBranch(changeSet, { branch, headHash });
    default:
      failApply(`Unsupported git operation "${String(changeSet.operation)}".`);
  }
};

const applyGitCommit = async (
  changeSet: GitOperationChangeSet,
  before: GitOperationBeforeSnapshot,
): Promise<{ target: string; before: GitOperationBeforeSnapshot }> => {
  const message = changeSet.message?.trim();
  if (!message) {
    failApply('Git commit requires a message.');
  }

  const stagedPaths: string[] = [];
  (changeSet.paths ?? []).forEach((entry) => {
    const pathResult = validateGitPath(entry);
    if (!pathResult.ok) {
      failApply(pathResult.error);
    }
    stagedPaths.push(pathResult.relativePath);
  });
  if (stagedPaths.length === 0) {
    failApply('EndO git commit needs explicit package paths.');
  }
  assertGitSuccess(await runGit(['add', '--', ...stagedPaths]), 'add');

  // Anything already staged by someone else must not ride along into an EndO commit.
  const stagedCore = await findStagedPlatformCorePaths();
  if (!stagedCore.ok) {
    failApply(stagedCore.error);
  }
  if (stagedCore.paths.length > 0) {
    failApply(`Staged changes include platform core files (${stagedCore.paths.slice(0, 5).join(', ')}); EndO will not commit them.`);
  }

  const commitResult = await runGit(['commit', '-m', message]);
  const formatted = formatGitToolResult(commitResult, 'Git commit applied.');
  if (!formatted.ok) {
    failApply(formatted.summary);
  }

  return {
    target: `commit:${message.slice(0, 48)}`,
    before,
  };
};

const applyGitBranch = async (
  changeSet: GitOperationChangeSet,
  before: GitOperationBeforeSnapshot,
): Promise<{ target: string; before: GitOperationBeforeSnapshot }> => {
  const branchName = validateGitBranchName(changeSet.branchName ?? '');
  if (!branchName) {
    failApply('Git branch requires a valid branch name.');
  }

  const branchExisted = await gitBranchExists(branchName);
  const branchArgs = ['branch', branchName];
  if (changeSet.startPoint) {
    const startPoint = validateGitRef(changeSet.startPoint);
    if (!startPoint) {
      failApply('Invalid git branch start point.');
    }
    branchArgs.push(startPoint);
  }

  if (!branchExisted) {
    assertGitSuccess(await runGit(branchArgs), 'branch');
  }

  return {
    target: `branch:${branchName}`,
    before: {
      ...before,
      branchExisted,
      createdBranch: branchExisted ? undefined : branchName,
    },
  };
};

export const rollbackGitOperationSnapshot = async (
  before: GitOperationBeforeSnapshot,
  target: string,
): Promise<void> => {
  // #201 — EndO never checks out, so rollback only moves the ref/index back (never the tree).
  if (target.startsWith('commit:') && before.headHash) {
    await runGit(['reset', '--mixed', before.headHash]);
    return;
  }

  if (target.startsWith('branch:') && before.createdBranch && before.branchExisted === false) {
    await runGit(['branch', '-d', before.createdBranch]);
  }
};
