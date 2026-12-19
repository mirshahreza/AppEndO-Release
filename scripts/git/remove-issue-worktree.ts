/**
 * Remove a sibling issue worktree (../AppEndO-wt-<N>) from the primary clone.
 * Run on main in the primary AppEndO folder after the issue is closed.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { issueWorktreePath, listSiblingIssueWorktrees } from './issueWorktreePaths';

const USAGE = `Usage (from primary clone on main):
  npm run git:issue-worktree-remove -- <issueNumber> [--force]
  npm run git:issue-worktree-remove -- --prune-closed [--dry-run]

Removes ../AppEndO-wt-<N> via git worktree remove. Prune scans sibling folders and removes
those whose GitHub issue is CLOSED (needs gh authenticated).`;

function git(cwd: string, args: string[], opts: { stdio?: 'pipe' | 'inherit' } = {}) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', ...opts }).trim();
}

function repoRootFromCwd(cwd: string) {
  return path.resolve(git(cwd, ['rev-parse', '--show-toplevel']));
}

function mainRepoRoot(worktreePath: string) {
  const common = path.resolve(worktreePath, git(worktreePath, ['rev-parse', '--git-common-dir']));
  if (path.basename(common) !== '.git') return worktreePath;
  return path.dirname(common);
}

function ghIssueState(issueNumber: number): string | null {
  try {
    const out = execFileSync(
      'gh',
      ['issue', 'view', String(issueNumber), '--json', 'state', '-q', '.state'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    ).trim();
    return out || null;
  } catch {
    return null;
  }
}

function removeWorktree(
  primaryRoot: string,
  issueNumber: number,
  { force = false, dryRun = false }: { force?: boolean; dryRun?: boolean } = {},
) {
  const wtPath = issueWorktreePath(primaryRoot, issueNumber);
  if (!fs.existsSync(wtPath)) {
    console.log(`No worktree folder for #${issueNumber}: ${wtPath}`);
    git(primaryRoot, ['worktree', 'prune']);
    return 'missing';
  }

  const porcelain = git(primaryRoot, ['worktree', 'list', '--porcelain']);
  const registered = porcelain
    .split('\n')
    .some((line) => line.startsWith('worktree ') && path.resolve(line.slice(9)) === path.resolve(wtPath));
  if (!registered) {
    console.warn(`Folder exists but is not a registered worktree; removing directory only: ${wtPath}`);
    if (!dryRun) fs.rmSync(wtPath, { recursive: true, force: true });
    return 'orphan-dir';
  }

  if (dryRun) {
    console.log(`[dry-run] would remove worktree #${issueNumber}: ${wtPath}`);
    return 'dry-run';
  }

  const args = ['worktree', 'remove'];
  if (force) args.push('--force');
  args.push(wtPath);
  git(primaryRoot, args);
  console.log(`Removed worktree for issue #${issueNumber}: ${wtPath}`);
  git(primaryRoot, ['worktree', 'prune']);

  try {
    const branches = git(primaryRoot, ['branch', '--list', `issue/${issueNumber}-*`])
      .split('\n')
      .map((b) => b.replace(/^\*?\s*/, '').trim())
      .filter(Boolean);
    for (const branch of branches) {
      try {
        git(primaryRoot, ['branch', '-d', branch]);
        console.log(`Deleted merged local branch: ${branch}`);
      } catch {
        // branch not fully merged — keep
      }
    }
  } catch {
    // non-fatal
  }
  return 'removed';
}

function parseArgs(argv: string[]) {
  const flags = { pruneClosed: false, dryRun: false, force: false, help: false };
  const positionals: string[] = [];
  for (const arg of argv) {
    if (arg === '--prune-closed') flags.pruneClosed = true;
    else if (arg === '--dry-run') flags.dryRun = true;
    else if (arg === '--force') flags.force = true;
    else if (arg === '-h' || arg === '--help') flags.help = true;
    else positionals.push(arg);
  }
  return { flags, positionals };
}

function main() {
  const { flags, positionals } = parseArgs(process.argv.slice(2));
  if (flags.help) {
    console.log(USAGE);
    process.exit(0);
  }

  const cwd = process.cwd();
  const thisRoot = repoRootFromCwd(cwd);
  const primaryRoot = mainRepoRoot(thisRoot);

  if (flags.pruneClosed) {
    const siblings = listSiblingIssueWorktrees(primaryRoot);
    if (siblings.length === 0) {
      console.log('No AppEndO-wt-<N> sibling folders found.');
      return;
    }
    let removed = 0;
    for (const { issueNumber, dirPath } of siblings) {
      const state = ghIssueState(issueNumber);
      if (state !== 'CLOSED') {
        console.log(`Skip #${issueNumber} (${state ?? 'gh unavailable'}): ${dirPath}`);
        continue;
      }
      const result = removeWorktree(primaryRoot, issueNumber, { force: flags.force, dryRun: flags.dryRun });
      if (result === 'removed' || result === 'orphan-dir' || result === 'dry-run') removed += 1;
    }
    console.log(`Prune finished (${removed} worktree(s) processed).`);
    return;
  }

  if (positionals.length !== 1) {
    console.error(USAGE);
    process.exit(1);
  }

  const issueNumber = Number(positionals[0]);
  if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
    console.error(`Invalid issue number: ${positionals[0]}`);
    process.exit(1);
  }

  if (!flags.force) {
    const state = ghIssueState(issueNumber);
    if (state === 'OPEN') {
      console.error(`Issue #${issueNumber} is still OPEN. Close it first, or pass --force.`);
      process.exit(1);
    }
    if (state == null) {
      console.warn('Could not read issue state via gh; continuing (use --force to skip this check).');
    }
  }

  const branch = git(thisRoot, ['branch', '--show-current']);
  if (path.resolve(thisRoot) === path.resolve(primaryRoot) && branch !== 'main') {
    console.warn(`Primary clone is on "${branch}", not main — continuing.`);
  }
  if (
    path.resolve(thisRoot) !== path.resolve(primaryRoot) &&
    path.resolve(thisRoot) === path.resolve(issueWorktreePath(primaryRoot, issueNumber))
  ) {
    console.error('Run this command from the primary clone on main, not from inside the issue worktree you are removing.');
    process.exit(1);
  }

  removeWorktree(primaryRoot, issueNumber, { force: flags.force, dryRun: flags.dryRun });
}

main();