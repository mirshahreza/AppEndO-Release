/**
 * Close a GitHub issue from Cloud Agent or local CLI.
 *
 * 1. If already closed → exit 0
 * 2. If GH_TOKEN (or GITHUB_TOKEN) is set, or the default gh auth can write issues → gh issue close
 * 3. Otherwise → housekeeping PR with Closes #N (squash merge); push/merge use the App token
 *
 * Usage:
 *   npm run git:issue-close -- <issueNumber> [optional comment]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const USAGE = `Usage:
  npm run git:issue-close -- <issueNumber> [comment]

Closes the issue on the current clone's GitHub origin (AppEndO-Platform: mirshahreza/AppEndO-Platform). With Cloud Agent's default token, step 2 fails;
this script then opens and squash-merges a small PR (Closes #N). Add GH_TOKEN to environment
secrets (Issues: Read and write) for direct close — see .cursor/CLOUD-AGENT.md.`;

function run(
  cmd: string,
  args: string[],
  opts: { cwd?: string; stdio?: 'pipe' | 'inherit'; allowFail?: boolean } = {},
): string {
  try {
    return execFileSync(cmd, args, {
      cwd: opts.cwd ?? process.cwd(),
      encoding: 'utf8',
      stdio: opts.stdio ?? 'pipe',
    }).trim();
  } catch (err) {
    if (opts.allowFail) {
      return '';
    }
    throw err;
  }
}

function repoSlug(): string {
  const url = run('git', ['remote', 'get-url', 'origin']);
  const m = url.match(/github\.com[:/]([^/]+)\/([^/.]+)/);
  if (!m) {
    throw new Error(`Could not parse GitHub owner/repo from origin: ${url}`);
  }
  return `${m[1]}/${m[2].replace(/\.git$/, '')}`;
}

function issueState(slug: string, n: number): 'OPEN' | 'CLOSED' | null {
  const out = run('gh', ['issue', 'view', String(n), '--repo', slug, '--json', 'state'], {
    allowFail: true,
  });
  if (!out) return null;
  try {
    const parsed = JSON.parse(out) as { state?: string };
    return parsed.state === 'CLOSED' ? 'CLOSED' : 'OPEN';
  } catch {
    return null;
  }
}

function tryDirectClose(slug: string, n: number, comment: string | undefined): boolean {
  const args = ['issue', 'close', String(n), '--repo', slug];
  if (comment) {
    args.push('--comment', comment);
  }
  try {
    run('gh', args, { stdio: 'inherit' });
    return true;
  } catch {
    return false;
  }
}

function closeViaHousekeepingPr(slug: string, n: number, comment: string | undefined): void {
  const root = path.resolve(run('git', ['rev-parse', '--show-toplevel']));
  const suffix = Date.now().toString(36);
  const branch = `cursor/close-issue-${n}-${suffix}`;

  run('git', ['fetch', 'origin', 'main'], { cwd: root, stdio: 'inherit' });
  run('git', ['checkout', 'main'], { cwd: root, stdio: 'inherit' });
  run('git', ['pull', 'origin', 'main'], { cwd: root, stdio: 'inherit' });
  run('git', ['checkout', '-b', branch], { cwd: root, stdio: 'inherit' });
  run(
    'git',
    ['commit', '--allow-empty', '-m', `chore: close issue #${n} [skip ci]`],
    { cwd: root, stdio: 'inherit' },
  );
  run('git', ['push', '-u', 'origin', branch], { cwd: root, stdio: 'inherit' });

  const bodyLines = [`Closes #${n}`, ''];
  if (comment) {
    bodyLines.push(comment, '');
  }
  bodyLines.push(
    'Housekeeping close via `npm run git:issue-close` (Cloud Agent App token has no Issues write).',
  );
  const body = bodyLines.join('\n');
  const prUrl = run(
    'gh',
    [
      'pr',
      'create',
      '--repo',
      slug,
      '--base',
      'main',
      '--head',
      branch,
      '--title',
      `[GrokBot] Close issue #${n}`,
      '--body',
      body,
    ],
    { cwd: root, stdio: 'pipe' },
  );
  const prNumber = prUrl.replace(/.*\/pull\//, '').replace(/\D/g, '');
  if (!prNumber) {
    throw new Error(`Could not parse PR number from: ${prUrl}`);
  }
  run(
    'gh',
    [
      'pr',
      'merge',
      prNumber,
      '--repo',
      slug,
      '--squash',
      '--subject',
      `chore: close issue #${n} [skip ci]`,
      '--body',
      `Closes #${n}`,
    ],
    { cwd: root, stdio: 'inherit' },
  );
  console.log(`[git:issue-close] Closed #${n} via PR #${prNumber}`);
}

function main(): void {
  const issueArg = process.argv[2];
  const comment = process.argv.slice(3).join(' ').trim() || undefined;
  if (!issueArg || !/^\d+$/.test(issueArg)) {
    console.error(USAGE);
    process.exit(1);
  }
  const n = Number(issueArg);
  const slug = repoSlug();

  const state = issueState(slug, n);
  if (state === 'CLOSED') {
    console.log(`[git:issue-close] #${n} is already closed.`);
    return;
  }

  if (tryDirectClose(slug, n, comment)) {
    console.log(`[git:issue-close] Closed #${n} via gh issue close.`);
    return;
  }

  const hasPat = Boolean(process.env.GH_TOKEN || process.env.GITHUB_TOKEN);
  if (!hasPat) {
    console.warn(
      '[git:issue-close] Direct close failed (403 without GH_TOKEN). Using PR housekeeping fallback…',
    );
    console.warn('  Add GH_TOKEN to Cloud Agent secrets to close without an empty PR — .cursor/CLOUD-AGENT.md');
  }

  closeViaHousekeepingPr(slug, n, comment);
}

main();