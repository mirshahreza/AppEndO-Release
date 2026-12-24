import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { exportPublicCommand } from './dist';
import {
  formatSyncTable,
  gitEnvForSync,
  loadPackageRepos,
  parseRepairHistory,
  planPackageSync,
  platformSha,
  publishPreparedTree,
  stagePackageTree,
  type PackageRepoEntry,
  type SyncRow,
} from '../packageSync';
import { PUBLIC_EXPORT_DEFAULT_REF, PUBLIC_EXPORT_REPO, resolveGitAuthor } from '../publicExport';
import { CliError, flagString, repoRoot as findRepoRoot, type Args } from '../util';

export type SyncCommandDeps = {
  repoRoot?: string;
  configPath?: string;
  env?: NodeJS.ProcessEnv;
  log?: (line: string) => void;
  remoteUrl?: (repo: string) => string;
  packages?: readonly PackageRepoEntry[];
  exportPublic?: typeof exportPublicCommand;
  publishPlatform?: (args: Args, env: NodeJS.ProcessEnv, log: (line: string) => void) => number | Promise<number>;
  assetExists?: (url: string) => boolean;
  releaseTags?: (repo: string, token?: string) => Promise<string[]>;
};

function defaultRemote(repo: string): string {
  return `https://github.com/${repo}.git`;
}

function defaultAssetExists(url: string): boolean {
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    const response = await fetch(process.argv[1], { method: 'HEAD', redirect: 'follow' });
    if (response.ok) process.exit(0);
    if (response.status === 405 || response.status === 501) {
      const get = await fetch(process.argv[1], { method: 'GET', redirect: 'follow' });
      process.exit(get.ok ? 0 : 1);
    }
    process.exit(1);
  `, url], { encoding: 'utf8' });
  return child.status === 0;
}

export function pinnedPlatformAssetUrls(packageJsonText: string): string[] {
  try {
    const pkg = JSON.parse(packageJsonText) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    const spec = pkg.devDependencies?.['@appendo/platform'] ?? pkg.dependencies?.['@appendo/platform'];
    if (typeof spec === 'string' && spec.includes('AppEndO-Release') && spec.includes('appendo-platform-')) return [spec];
  } catch {
    return [];
  }
  return [];
}

function logRow(log: (line: string) => void, row: SyncRow): void {
  log(`${row.repo} ${row.branch}: ${row.fileCount} file(s), ${row.added} added, ${row.removed} removed, ${row.changed} already present.`);
  if (row.note) log(row.note);
}

export function runPackageSync(args: Args, deps: SyncCommandDeps = {}): SyncRow[] {
  const selector = args.positional[0] ?? (args.flags.all === true ? '--all' : '');
  if (!selector) throw new CliError('Usage: appendo sync-package <name|--all> [--main] [--dry-run] [--token-env NAME]');
  const packages = deps.packages ?? loadPackageRepos(deps.configPath);
  const targets = planPackageSync(packages, selector, args.flags.main === true);
  const root = deps.repoRoot ?? findRepoRoot();
  const env = gitEnvForSync(deps.env ?? process.env, flagString(args, 'token-env') ?? 'GITHUB_TOKEN');
  const log = deps.log ?? ((line: string) => console.log(line));
  const remoteUrl = deps.remoteUrl ?? defaultRemote;
  const dryRun = args.flags['dry-run'] === true;
  const sha = platformSha(root);
  const repairSpec = flagString(args, 'repair-history');
  const repairParents = repairSpec ? parseRepairHistory(repairSpec, root) : undefined;
  const author = dryRun ? undefined : resolveGitAuthor(root, flagString(args, 'author'));
  const byRepo = new Map<string, typeof targets>();
  for (const target of targets) {
    const list = byRepo.get(target.repo) ?? [];
    list.push(target);
    byRepo.set(target.repo, list);
  }
  const rows: SyncRow[] = [];
  for (const group of byRepo.values()) {
    const staged = stagePackageTree(root, group[0], flagString(args, 'platform-version'));
    try {
      if (staged.refreshed.length > 0) {
        log(`Refreshed ${staged.refreshed.length} ETL file(s) from the platform tree into ${group[0].stagingDir}.`);
      }
      const published = publishPreparedTree({
        repo: group[0].repo,
        packageId: group[0].id,
        remote: remoteUrl(group[0].repo),
        branches: group.map((target) => target.branch),
        stagedDir: staged.dir,
        message: `Sync ${group[0].repo} from platform ${sha}\n\n[skip ci]`,
        dryRun,
        env,
        author,
        repairParents,
        confirmForce: args.flags['confirm-force'] === true,
        skipIfConsumingPlatform: args.flags['initial-setup'] === true,
      });
      for (const row of published) {
        logRow(log, row);
        rows.push(row);
      }
    } finally {
      fs.rmSync(staged.dir, { recursive: true, force: true });
    }
  }
  return rows;
}

function finishSync(rows: readonly SyncRow[], log: (line: string) => void, dryRun: boolean): number {
  log(formatSyncTable(rows));
  const failed = rows.filter((row) => !row.ok);
  if (dryRun) log('Dry run. Not pushed.');
  if (failed.length === 0) return 0;
  log('Failures:');
  for (const row of failed) log(`${row.repo} ${row.branch}: ${row.note || row.newSha}`);
  return 1;
}

export function syncPackageCommand(args: Args, deps: SyncCommandDeps = {}): number {
  const log = deps.log ?? ((line: string) => console.log(line));
  const selector = args.positional[0] ?? (args.flags.all === true ? '--all' : '');
  planPackageSync(deps.packages ?? loadPackageRepos(deps.configPath), selector, args.flags.main === true);
  if (args.flags['initial-setup'] !== true) {
    log('Refusing to change package repos. Initial setup is once, with --initial-setup. After that, only AppEndO-Release is updated.');
    return 1;
  }
  const root = deps.repoRoot ?? findRepoRoot();
  const packages = deps.packages ?? loadPackageRepos(deps.configPath);
  const urls = new Set<string>();
  for (const target of planPackageSync(packages, selector, args.flags.main === true)) {
    const file = path.join(root, target.stagingDir, 'package.json');
    if (!fs.existsSync(file)) continue;
    for (const url of pinnedPlatformAssetUrls(fs.readFileSync(file, 'utf8'))) urls.add(url);
  }
  const assetExists = deps.assetExists ?? defaultAssetExists;
  for (const url of urls) {
    if (assetExists(url)) continue;
    log(`Initial setup did not write package repos. @appendo/platform is not published yet: ${url}`);
    log('Run publish-platform first, then this command. Nothing was pushed.');
    return 1;
  }
  const rows = runPackageSync(args, { ...deps, log });
  return finishSync(rows, log, args.flags['dry-run'] === true);
}

export async function syncAllCommand(args: Args, deps: SyncCommandDeps = {}): Promise<number> {
  const log = deps.log ?? ((line: string) => console.log(line));
  const env = deps.env ?? process.env;
  const tokenEnv = flagString(args, 'token-env') ?? 'GITHUB_TOKEN';
  const releaseRef = flagString(args, 'release-ref') ?? PUBLIC_EXPORT_DEFAULT_REF;
  const dryRun = args.flags['dry-run'] === true;
  const confirmMain = args.flags['confirm-main'] === true;
  const rows: SyncRow[] = [];
  log(`AppEndO-Release is built from ${releaseRef}, not from this working tree.`);
  let releaseCommit = '';
  // One number for the public source and the tarball: chosen once, before the source is exported.
  const { fetchReleaseTags, nextPlatformVersion, readSourcePlatformVersion } = await import('../publishPlatform');
  const version = nextPlatformVersion(
    await (deps.releaseTags ?? fetchReleaseTags)(PUBLIC_EXPORT_REPO, env[tokenEnv]),
    readSourcePlatformVersion(deps.repoRoot ?? findRepoRoot()),
  );
  if (!confirmMain) {
    log(`${PUBLIC_EXPORT_REPO} main skipped. Pass --confirm-main to publish Release main.`);
    rows.push({
      repo: PUBLIC_EXPORT_REPO,
      branch: 'main',
      oldSha: 'skipped',
      newSha: 'skipped',
      fileCount: 0,
      added: 0,
      removed: 0,
      changed: 0,
      note: 'pass --confirm-main',
      ok: false,
    });
  } else {
    const exportPublic = deps.exportPublic ?? exportPublicCommand;
    const releaseLines: string[] = [];
    try {
      exportPublic({
        positional: [],
        flags: {
          branch: 'main',
          'token-env': tokenEnv,
          'release-ref': releaseRef,
          'confirm-main': true,
          'platform-version': version,
          ...(dryRun ? { 'dry-run': true } : { push: true }),
        },
      }, env, (line) => {
        log(line);
        if (line.startsWith('SYNC\t')) releaseLines.push(line);
      });
    } catch (error) {
      const message = error instanceof Error ? error.message.replace(/\s+/g, ' ').slice(0, 220) : String(error);
      log(`export-public main failed: ${message}`);
      rows.push({
        repo: PUBLIC_EXPORT_REPO,
        branch: 'main',
        oldSha: 'not-run',
        newSha: 'failed',
        fileCount: 0,
        added: 0,
        removed: 0,
        changed: 0,
        note: message,
        ok: false,
      });
    }
    for (const line of releaseLines) {
      const [, repo, branch, oldSha, newSha] = line.split('\t');
      if (newSha && newSha !== 'dry-run' && newSha !== 'failed') releaseCommit = newSha;
      rows.push({
        repo,
        branch,
        oldSha,
        newSha,
        fileCount: 0,
        added: 0,
        removed: 0,
        changed: 0,
        note: '',
        ok: newSha !== 'failed',
      });
    }
  }
  const publishLines: string[] = [];
  const publish = deps.publishPlatform ?? (async (publishArgs, publishEnv, publishLog) => {
    const { publishPlatformCommand } = await import('./publishPlatform');
    return publishPlatformCommand(publishArgs, { env: publishEnv, log: publishLog, repoRoot: deps.repoRoot });
  });
  try {
    await publish({
      positional: [],
      flags: {
        repo: PUBLIC_EXPORT_REPO,
        'token-env': tokenEnv,
        'release-ref': releaseRef,
        version,
        ...(releaseCommit ? { 'release-commit': releaseCommit } : {}),
        ...(dryRun ? { 'dry-run': true } : {}),
      },
    }, env, (line) => {
      log(line);
      publishLines.push(line);
    });
  } catch (error) {
    const message = error instanceof Error ? error.message.replace(/\s+/g, ' ').slice(0, 220) : String(error);
    log(`publish-platform failed: ${message}`);
    rows.push({
      repo: PUBLIC_EXPORT_REPO,
      branch: 'release',
      oldSha: 'not-run',
      newSha: 'failed',
      fileCount: 0,
      added: 0,
      removed: 0,
      changed: 0,
      note: message,
      ok: false,
    });
  }
  log('Package repos are not updated. Each package checks AppEndO-Release and upgrades @appendo/platform when it chooses.');
  log('summary');
  return finishSync(rows, log, dryRun);
}
