import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CliError, flagString, type Args } from '../util';
import { stampPlatformVersion } from '../publishPlatform';
import { deployFromDistOrSsh } from '../distDeploy';
import {
  PUBLIC_EXPORT_DEFAULT_BRANCH,
  PUBLIC_EXPORT_DEFAULT_REF,
  PUBLIC_EXPORT_RELEASE_OWNED,
  PUBLIC_EXPORT_REPO,
  assertPublicPushBranch,
  authorEnv,
  gitEnvWithToken,
  listSourceFiles,
  materializeReleaseWorktree,
  resolveGitAuthor,
  runGit,
  sourceRevision,
  isPreservedReleasePath,
  stagePublicExport,
  summarizeTreeDiff,
} from '../publicExport';
import { repoRoot as findRepoRoot } from '../util';

/** Local directories stand in for the Dist repo and the server. Nothing is deployed remotely. */
export function deployDistCommand(args: Args): number {
  const product = args.positional[0];
  const dist = flagString(args, 'dist');
  const server = flagString(args, 'server');
  if (!product || !dist || !server) {
    throw new CliError('Usage: appendo deploy-dist <product> --dist <dist-dir> --server <server-dir> [--apply] [--ssh-source <dir>]');
  }
  if (args.flags.apply !== true) {
    console.log(`Deploy plan for ${product} (not applied).`);
    console.log(`Dist: ${dist}`);
    console.log(`Server: ${server}`);
    console.log('Release is a separate step. This command only places files that are already built.');
    console.log('One active version. Persistent uploads, packages-storage, and settings stay.');
    console.log('SSH is the fallback when the Dist directory is missing. Pass --apply to run against these local directories.');
    return 0;
  }
  const version = flagString(args, 'version');
  if (!version) throw new CliError('--apply requires --version.');
  const sshSource = flagString(args, 'ssh-source') ?? dist;
  const result = deployFromDistOrSsh({
    distRoot: path.resolve(dist),
    serverRoot: path.resolve(server),
    version,
    sshSource: path.resolve(sshSource),
  });
  fs.mkdirSync(path.resolve(server), { recursive: true });
  console.log(JSON.stringify({ product, ...result }));
  return result.result === 'success' ? 0 : 1;
}

const RELEASE_OWNED = new Set<string>(PUBLIC_EXPORT_RELEASE_OWNED);

function listFiles(root: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(root)) return out;
  const walk = (dir: string) => {
    for (const name of fs.readdirSync(dir)) {
      if (name === '.git') continue;
      const abs = path.join(dir, name);
      if (fs.statSync(abs).isDirectory()) walk(abs);
      else out.push(path.relative(root, abs).split(path.sep).join('/'));
    }
  };
  walk(root);
  return out.sort();
}

function replaceTree(cloneDir: string, stagedDir: string): string[] {
  const existing = listFiles(cloneDir);
  const kept = existing.filter((rel) => isPreservedReleasePath(rel));
  const keep = new Set(kept);
  for (const rel of existing) {
    if (keep.has(rel)) continue;
    fs.rmSync(path.join(cloneDir, rel), { force: true });
  }
  for (const rel of listFiles(stagedDir)) {
    if (keep.has(rel)) continue;
    const from = path.join(stagedDir, rel);
    const to = path.join(cloneDir, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
  }
  return kept;
}

export function exportPublicCommand(
  args: Args,
  env: NodeJS.ProcessEnv = process.env,
  log: (line: string) => void = (line) => console.log(line),
  remote = `https://github.com/${PUBLIC_EXPORT_REPO}.git`,
): number {
  const branch = flagString(args, 'branch') ?? PUBLIC_EXPORT_DEFAULT_BRANCH;
  const confirmMain = args.flags['confirm-main'] === true;
  const dryRun = args.flags['dry-run'] === true;
  const push = args.flags.push === true;
  if (push || dryRun) assertPublicPushBranch(branch, confirmMain);
  const dest = flagString(args, 'dest');
  const source = flagString(args, 'source');
  const releaseRef = flagString(args, 'release-ref') ?? PUBLIC_EXPORT_DEFAULT_REF;
  if (!source && !dest && !dryRun && !push) {
    log(`Public export for ${PUBLIC_EXPORT_REPO}.`);
    log(`Default branch: ${PUBLIC_EXPORT_DEFAULT_BRANCH}. main needs --branch main --confirm-main.`);
    log(`The tree is built from ${PUBLIC_EXPORT_DEFAULT_REF} (override with --release-ref), not from the working tree.`);
    log('Pass --dry-run to compare, or --push to publish that branch.');
    return 0;
  }
  if (!source && !dryRun && !push) {
    throw new CliError('Usage: appendo export-public [--dry-run|--push] [--release-ref origin/main] [--dest <dir>] [--branch name]');
  }
  const tokenEnv = flagString(args, 'token-env') ?? 'GITHUB_TOKEN';
  const gitEnv = gitEnvWithToken(env, tokenEnv);
  let sourceDir = source ? path.resolve(source) : '';
  let releaseSha = '';
  let cleanupSource = (): void => undefined;
  if (!source) {
    const materialized = materializeReleaseWorktree(findRepoRoot(), releaseRef, gitEnv);
    sourceDir = materialized.dir;
    releaseSha = materialized.sha;
    cleanupSource = materialized.cleanup;
    log(`Release source: ${releaseRef} ${materialized.sha}`);
  }
  const ownsDest = !dest;
  const destDir = dest ? path.resolve(dest) : fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-public-'));
  try {
  const files = listSourceFiles(sourceDir);
  fs.rmSync(destDir, { recursive: true, force: true });
  const staged = stagePublicExport(files, destDir);
  const platformVersion = flagString(args, 'platform-version');
  if (platformVersion) stampPlatformVersion(destDir, platformVersion);
  const sha = releaseSha || sourceRevision(sourceDir);
  log(`Public tree: ${staged.copied.length} file(s), skipped ${staged.skipped.length}.`);
  log(`Source revision: ${sha}`);
  if (!dryRun && !push) {
    log(`Staged at ${destDir}. Not pushed.`);
    return 0;
  }
  const clone = fs.mkdtempSync(path.join(path.dirname(destDir), 'appendo-release-clone-'));
  try {
    runGit(clone, ['init'], gitEnv);
    runGit(clone, ['remote', 'add', 'origin', remote], gitEnv);
    const fetched = spawnFetch(clone, branch, gitEnv);
    const before = fetched.ok ? listFiles(clone) : [];
    const kept = replaceTree(clone, destDir);
    kept.push(...fillReleaseOwnedFromMain(clone, gitEnv, new Set(kept)));
    const after = listFiles(clone);
    const summary = summarizeTreeDiff(before, after);
    log(`Diff against ${branch}: ${summary.added} added, ${summary.removed} removed, ${summary.changed} already present, ${summary.fileCount} files in the new tree.`);
    log(`Kept from ${PUBLIC_EXPORT_REPO}: ${kept.length > 0 ? kept.join(', ') : '(none; the branch has no release-owned files yet)'}.`);
    log('Docker files and .github/workflows are not in the public tree.');
    log(`Old sha: ${fetched.sha}`);
    if (!fetched.ok && fetched.sha === 'not-fetched') {
      throw new CliError(`Could not fetch ${PUBLIC_EXPORT_REPO} ${branch}. Nothing was pushed.`);
    }
    runGit(clone, ['add', '-A'], gitEnv);
    const nextTree = runGit(clone, ['write-tree'], gitEnv);
    const sameTree = fetched.ok && runGit(clone, ['rev-parse', 'HEAD^{tree}'], gitEnv) === nextTree;
    if (sameTree) {
      log('Tree unchanged. No commit.');
      log(`New sha: ${fetched.sha}`);
      log(`SYNC\t${PUBLIC_EXPORT_REPO}\t${branch}\t${fetched.sha}\t${fetched.sha}\t${summary.fileCount}`);
      if (dryRun || !push) log('Dry run. Not pushed.');
      return 0;
    }
    if (dryRun || !push) {
      log(`New sha: dry-run`);
      log(`SYNC\t${PUBLIC_EXPORT_REPO}\t${branch}\t${fetched.sha}\tdry-run\t${summary.fileCount}`);
      log('Dry run. Not pushed.');
      return 0;
    }
    const author = resolveGitAuthor(findRepoRoot(), flagString(args, 'author'));
    const commitEnv = authorEnv(gitEnv, author);
    runGit(clone, ['-c', `user.name=${author.name}`, '-c', `user.email=${author.email}`, 'commit', '-q', '-m', `Publish platform ${sha}\n\n[skip ci]`], commitEnv);
    runGit(clone, ['push', '-q', 'origin', `HEAD:refs/heads/${branch}`], commitEnv);
    const pushed = runGit(clone, ['rev-parse', 'HEAD'], gitEnv);
    log(`New sha: ${pushed}`);
    log(`SYNC\t${PUBLIC_EXPORT_REPO}\t${branch}\t${fetched.sha}\t${pushed}\t${summary.fileCount}`);
    log(`Pushed ${PUBLIC_EXPORT_REPO} ${branch} ${pushed}`);
    return 0;
  } finally {
    fs.rmSync(clone, { recursive: true, force: true });
  }
  } finally {
    if (ownsDest) fs.rmSync(destDir, { recursive: true, force: true });
    cleanupSource();
  }
}

function fillReleaseOwnedFromMain(clone: string, env: NodeJS.ProcessEnv, already: Set<string>): string[] {
  const fetched = spawnSyncGit(clone, ['fetch', '--depth', '1', 'origin', 'main'], env);
  if (fetched !== 0) return [];
  const added: string[] = [];
  for (const name of RELEASE_OWNED) {
    if (already.has(name)) continue;
    const child = spawnSync('git', ['show', `FETCH_HEAD:${name}`], { cwd: clone, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (child.status !== 0 || !child.stdout) continue;
    fs.writeFileSync(path.join(clone, name), child.stdout);
    added.push(name);
  }
  return added;
}

function spawnSyncGit(cwd: string, args: readonly string[], env: NodeJS.ProcessEnv): number {
  return spawnSync('git', args, { cwd, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).status ?? 1;
}

function spawnFetch(clone: string, branch: string, env: NodeJS.ProcessEnv): { ok: boolean; sha: string } {
  const child = spawnSync('git', ['fetch', '-q', 'origin', branch], { cwd: clone, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if ((child.status ?? 1) !== 0) {
    const detail = `${child.stderr || ''} ${child.stdout || ''}`;
    const missing = /couldn't find remote ref|remote ref .* not found|not our ref/i.test(detail);
    return { ok: false, sha: missing ? 'missing' : 'not-fetched' };
  }
  runGit(clone, ['checkout', '-B', branch, 'FETCH_HEAD'], env);
  return { ok: true, sha: runGit(clone, ['rev-parse', 'HEAD'], env) };
}
