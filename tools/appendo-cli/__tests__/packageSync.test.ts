import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { pinnedPlatformAssetUrls, syncAllCommand, syncPackageCommand } from '../src/commands/sync';
import { assertKnownFlags, main } from '../src/main';
import { CliError, formatGitFailure } from '../src/util';
import {
  assertNotDistTarget,
  isPackageImplementationShim,
  loadPackageRepos,
  packageJsonPinsPlatform,
  planPackageSync,
  refreshEtlFromPlatform,
} from '../src/packageSync';
import { applyPlatformDependency, checkPlatformUpdate, formatCheck } from '../../platform-package/bin/platform-update.mjs';

function git(cwd: string, args: string[]): void {
  const child = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (child.status !== 0) throw new Error(child.stderr || child.stdout);
}

const EXAMPLE_REPOS = path.resolve(__dirname, '../package-repos.example.json');

describe('package sync', () => {
  it('maps each package to its dev branch and, with --main, to main', () => {
    const packages = loadPackageRepos(EXAMPLE_REPOS);
    expect(packages.map((entry) => entry.id)).toEqual([
      'shop',
      'blog',
    ]);
    expect(packages.some((entry) => entry.id === 'shop-etl' || entry.repo.includes('AppEndO-Pkg-Shop-Etl'))).toBe(false);
    const shop = planPackageSync(packages, 'shop', false);
    expect(shop).toEqual([
      expect.objectContaining({
        repo: 'mirshahreza/AppEndO-Pkg-Shop',
        branch: 'shop-dev-mohsen',
        stagingDir: 'package-staging/AppEndO-Pkg-Shop',
      }),
    ]);
    const withMain = planPackageSync(packages, 'shop', true);
    expect(withMain.map((target) => target.branch)).toEqual(['shop-dev-mohsen', 'main']);
    expect(() => planPackageSync(packages, 'shop-etl', false)).toThrow(/Unknown package/);
  });

  it('says how to create the local package list when it is missing', () => {
    expect(() => loadPackageRepos(path.join(os.tmpdir(), 'no-such-dir', 'package-repos.json'))).toThrow(/package-repos\.example\.json/);
  });

  it('refuses Dist repos and Dist names', () => {
    expect(() => assertNotDistTarget('mirshahreza/AppEndO-Shop-Dist')).toThrow(/Dist/);
    expect(() => assertNotDistTarget('mirshahreza/AppEndO-Forum-Dist')).toThrow(/Dist/);
    expect(() => syncPackageCommand({ positional: ['shop-dist'], flags: {} }, { configPath: EXAMPLE_REPOS })).toThrow(/Dist/);
    expect(() => planPackageSync([{
      id: 'shop',
      repo: 'mirshahreza/AppEndO-Pkg-Shop',
      devBranch: 'shop-dev-mohsen',
      stagingDir: 'package-staging/AppEndO-Pkg-Shop',
    }], 'all', false).map((target) => assertNotDistTarget(target.repo))).not.toThrow();
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-dist-config-'));
    const config = path.join(root, 'package-repos.json');
    fs.writeFileSync(config, JSON.stringify({
      packages: [{
        id: 'shop',
        repo: 'mirshahreza/AppEndO-Shop-Dist',
        devBranch: 'shop-dev-mohsen',
        stagingDir: 'package-staging/AppEndO-Pkg-Shop',
      }],
    }));
    expect(() => loadPackageRepos(config)).toThrow(/Dist/);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('dry-run prints the file count and does not push', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-sync-'));
    const bare = path.join(root, 'bare.git');
    const seed = path.join(root, 'seed');
    const repo = path.join(root, 'platform');
    fs.mkdirSync(path.join(repo, 'package-staging/AppEndO-Pkg-Shop'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'package-staging/AppEndO-Pkg-Shop/README.md'), 'staged\n');
    fs.writeFileSync(path.join(repo, 'package-staging/AppEndO-Pkg-Shop/keep.txt'), 'new\n');
    fs.mkdirSync(bare, { recursive: true });
    git(bare, ['init', '--bare']);
    fs.mkdirSync(seed);
    git(seed, ['init', '-b', 'shop-dev-mohsen']);
    git(seed, ['config', 'user.email', 'cursoragent@cursor.com']);
    git(seed, ['config', 'user.name', 'Cursor Agent']);
    fs.writeFileSync(path.join(seed, 'README.md'), 'old\n');
    git(seed, ['add', '-A']);
    git(seed, ['commit', '-m', 'old']);
    git(seed, ['remote', 'add', 'origin', bare]);
    git(seed, ['push', 'origin', 'HEAD:refs/heads/shop-dev-mohsen']);
    const before = spawnSync('git', ['rev-parse', 'shop-dev-mohsen'], { cwd: bare, encoding: 'utf8' }).stdout.trim();
    const lines: string[] = [];
    const code = syncPackageCommand(
      { positional: ['shop'], flags: { 'initial-setup': true, 'dry-run': true, main: true } },
      {
        repoRoot: repo,
        log: (line) => lines.push(line),
        remoteUrl: () => bare,
        packages: [{
          id: 'shop',
          repo: 'mirshahreza/AppEndO-Pkg-Shop',
          devBranch: 'shop-dev-mohsen',
          stagingDir: 'package-staging/AppEndO-Pkg-Shop',
        }],
      },
    );
    expect(code).toBe(0);
    expect(lines.join('\n')).toContain('2 file(s)');
    expect(lines.join('\n')).toContain('1 added');
    expect(lines.join('\n')).toMatch(/repo\|branch\|old sha\|new sha/);
    expect(lines.join('\n')).toContain(`mirshahreza/AppEndO-Pkg-Shop|shop-dev-mohsen|${before}|dry-run`);
    expect(lines.join('\n')).toContain('mirshahreza/AppEndO-Pkg-Shop|main|missing|dry-run');
    expect(lines.join('\n')).toContain('Dry run. Not pushed.');
    const after = spawnSync('git', ['rev-parse', 'shop-dev-mohsen'], { cwd: bare, encoding: 'utf8' }).stdout.trim();
    expect(after).toBe(before);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('pushes one commit to the dev branch and to main', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-sync-push-'));
    const bare = path.join(root, 'bare.git');
    const repo = path.join(root, 'platform');
    fs.mkdirSync(path.join(repo, 'package-staging/AppEndO-Pkg-Blog'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'package-staging/AppEndO-Pkg-Blog/README.md'), 'blog\n');
    git(repo, ['init', '-b', 'main']);
    git(repo, ['config', 'user.email', 'cursoragent@cursor.com']);
    git(repo, ['config', 'user.name', 'Cursor Agent']);
    git(repo, ['add', '-A']);
    git(repo, ['commit', '-m', 'platform']);
    const sha = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).stdout.trim();
    fs.mkdirSync(bare, { recursive: true });
    git(bare, ['init', '--bare']);
    syncPackageCommand(
      { positional: ['blog'], flags: { 'initial-setup': true, main: true } },
      {
        repoRoot: repo,
        log: () => undefined,
        remoteUrl: () => bare,
        packages: [{
          id: 'blog',
          repo: 'mirshahreza/AppEndO-Pkg-Blog',
          devBranch: 'blog-dev-mohsen',
          stagingDir: 'package-staging/AppEndO-Pkg-Blog',
        }],
      },
    );
    const dev = spawnSync('git', ['rev-parse', 'blog-dev-mohsen'], { cwd: bare, encoding: 'utf8' }).stdout.trim();
    const main = spawnSync('git', ['rev-parse', 'main'], { cwd: bare, encoding: 'utf8' }).stdout.trim();
    expect(dev).toBe(main);
    expect(dev).toMatch(/^[0-9a-f]{40}$/);
    const message = spawnSync('git', ['log', '-1', '--format=%B', dev], { cwd: bare, encoding: 'utf8' }).stdout;
    expect(message).toContain(sha);
    expect(message).toContain('[skip ci]');
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('refreshes Shop ETL from non-shim platform sources', () => {
    expect(isPackageImplementationShim('/** Implementation lives in the Shop ETL package. */\nexport * from "./x";\n')).toBe(true);
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'etl-refresh-'));
    fs.mkdirSync(path.join(root, 'scripts/shop-etl'), { recursive: true });
    fs.writeFileSync(path.join(root, 'scripts/shop-etl/live.sql'), 'select 1;\n');
    fs.writeFileSync(path.join(root, 'scripts/shop-etl/shim.ts'), '/** Implementation lives in the Shop ETL package. */\n');
    const staged = path.join(root, 'staged');
    fs.mkdirSync(path.join(staged, 'impl/scripts/shop-etl'), { recursive: true });
    fs.writeFileSync(path.join(staged, 'impl/scripts/shop-etl/live.sql'), 'select 0;\n');
    const copied = refreshEtlFromPlatform(root, staged, {
      platformDir: 'scripts/shop-etl',
      packageDir: 'impl/scripts/shop-etl',
    });
    expect(copied).toEqual(['live.sql']);
    expect(fs.readFileSync(path.join(staged, 'impl/scripts/shop-etl/live.sql'), 'utf8')).toBe('select 1;\n');
    expect(fs.existsSync(path.join(staged, 'impl/scripts/shop-etl/shim.ts'))).toBe(false);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('dry-runs sync-all without calling a Dist repo', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-all-'));
    const bare = path.join(root, 'bare.git');
    const repo = path.join(root, 'platform');
    fs.mkdirSync(path.join(repo, 'package-staging/AppEndO-Pkg-Git/src'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'package-staging/AppEndO-Pkg-Git/src/index.ts'), 'export {}\n');
    fs.mkdirSync(bare, { recursive: true });
    git(bare, ['init', '--bare']);
    const seen: string[] = [];
    const lines: string[] = [];
    const code = await syncAllCommand(
      { positional: [], flags: { 'dry-run': true, main: true, 'confirm-main': true } },
      {
        repoRoot: repo,
        releaseTags: async () => ['v0.0.24'],
        log: (line) => lines.push(line),
        remoteUrl: (remote) => {
          seen.push(remote);
          return bare;
        },
        packages: [{
          id: 'git',
          repo: 'mirshahreza/AppEndO-Pkg-Git',
          devBranch: 'git-dev-mohsen',
          stagingDir: 'package-staging/AppEndO-Pkg-Git',
        }],
        exportPublic: (args, _env, log) => {
          const branch = String(args.flags.branch);
          log?.(`SYNC\tmirshahreza/AppEndO-Release\t${branch}\told\tdry-run\t3`);
          expect(branch).toBe('main');
          expect(args.flags['confirm-main']).toBe(true);
          expect(args.flags.push).toBeUndefined();
          expect(args.flags.source).toBeUndefined();
          expect(args.flags['release-ref']).toBe('origin/main');
          return 0;
        },
        publishPlatform: (_args, _env, log) => {
          log('PUBLISH\t0.0.25\tappendo-platform-0.0.25.tgz');
          return 0;
        },
      },
    );
    expect(code).toBe(0);
    expect(seen).toEqual([]);
    expect(seen.some((remote) => /dist/i.test(remote))).toBe(false);
    const text = lines.join('\n');
    expect(text).not.toContain('AppEndO-Pkg-Git');
    expect(text).toContain('Package repos are not updated');
    expect(text).toContain('PUBLISH\t0.0.25');
    expect(text).toContain('mirshahreza/AppEndO-Release|main|old|dry-run');
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('keeps the summary when the public export fails its leak check', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-all-fail-'));
    const repo = path.join(root, 'platform');
    fs.mkdirSync(path.join(repo, 'package-staging/AppEndO-Pkg-Git'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'package-staging/AppEndO-Pkg-Git/README.md'), 'git\n');
    const lines: string[] = [];
    const code = await syncAllCommand(
      { positional: [], flags: { 'dry-run': true, 'confirm-main': true } },
      {
        repoRoot: repo,
        releaseTags: async () => ['v0.0.24'],
        log: (line) => lines.push(line),
        remoteUrl: () => path.join(root, 'missing.git'),
        packages: [{
          id: 'git',
          repo: 'mirshahreza/AppEndO-Pkg-Git',
          devBranch: 'git-dev-mohsen',
          stagingDir: 'package-staging/AppEndO-Pkg-Git',
        }],
        exportPublic: () => {
          throw new CliError('Public export leak check failed');
        },
        publishPlatform: (_args, _env, log) => {
          log('PUBLISH\t0.0.25\tappendo-platform-0.0.25.tgz');
          return 0;
        },
      },
    );
    expect(code).toBe(1);
    const text = lines.join('\n');
    expect(text).toContain('Failures:');
    expect(text).not.toContain('AppEndO-Pkg-Git');
    expect(text).not.toContain('release-from-platform');
    expect(text).toContain('mirshahreza/AppEndO-Release|main|not-run|failed');
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('commits on the branch tip, skips an unchanged tree, and fast-forwards main', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-history-'));
    const bare = path.join(root, 'bare.git');
    const seed = path.join(root, 'seed');
    const repo = path.join(root, 'platform');
    fs.mkdirSync(bare, { recursive: true });
    git(bare, ['init', '--bare', '-b', 'main']);
    fs.mkdirSync(seed, { recursive: true });
    git(seed, ['init', '-b', 'shop-dev-mohsen']);
    git(seed, ['config', 'user.email', 'ada@example.com']);
    git(seed, ['config', 'user.name', 'Ada Lovelace']);
    fs.writeFileSync(path.join(seed, 'README.md'), 'old\n');
    git(seed, ['add', '-A']);
    git(seed, ['commit', '-m', 'old']);
    const parent = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: seed, encoding: 'utf8' }).stdout.trim();
    git(seed, ['remote', 'add', 'origin', bare]);
    git(seed, ['push', 'origin', 'HEAD:refs/heads/shop-dev-mohsen']);
    git(seed, ['push', 'origin', 'HEAD:refs/heads/main']);
    fs.mkdirSync(path.join(repo, 'package-staging/AppEndO-Pkg-Shop'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'package-staging/AppEndO-Pkg-Shop/README.md'), 'new\n');
    git(repo, ['init', '-b', 'main']);
    git(repo, ['config', 'user.email', 'ada@example.com']);
    git(repo, ['config', 'user.name', 'Ada Lovelace']);
    git(repo, ['add', '-A']);
    git(repo, ['commit', '-m', 'platform']);
    const code = syncPackageCommand(
      { positional: ['shop'], flags: { 'initial-setup': true, main: true } },
      {
        repoRoot: repo,
        releaseTags: async () => ['v0.0.24'],
        log: () => undefined,
        remoteUrl: () => bare,
        packages: [{
          id: 'shop',
          repo: 'mirshahreza/AppEndO-Pkg-Shop',
          devBranch: 'shop-dev-mohsen',
          stagingDir: 'package-staging/AppEndO-Pkg-Shop',
        }],
      },
    );
    expect(code).toBe(0);
    const dev = spawnSync('git', ['rev-parse', 'shop-dev-mohsen'], { cwd: bare, encoding: 'utf8' }).stdout.trim();
    const mainSha = spawnSync('git', ['rev-parse', 'main'], { cwd: bare, encoding: 'utf8' }).stdout.trim();
    expect(dev).toBe(mainSha);
    expect(spawnSync('git', ['rev-parse', `${dev}^`], { cwd: bare, encoding: 'utf8' }).stdout.trim()).toBe(parent);
    expect(spawnSync('git', ['log', '-1', '--format=%an', dev], { cwd: bare, encoding: 'utf8' }).stdout.trim()).toBe('Ada Lovelace');
    const again = syncPackageCommand(
      { positional: ['shop'], flags: { 'initial-setup': true, main: true } },
      {
        repoRoot: repo,
        releaseTags: async () => ['v0.0.24'],
        log: () => undefined,
        remoteUrl: () => bare,
        packages: [{
          id: 'shop',
          repo: 'mirshahreza/AppEndO-Pkg-Shop',
          devBranch: 'shop-dev-mohsen',
          stagingDir: 'package-staging/AppEndO-Pkg-Shop',
        }],
      },
    );
    expect(again).toBe(0);
    expect(spawnSync('git', ['rev-parse', 'shop-dev-mohsen'], { cwd: bare, encoding: 'utf8' }).stdout.trim()).toBe(dev);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('gives diverged main its own parent and repairs a parentless tip only with --confirm-force', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-repair-'));
    const bare = path.join(root, 'bare.git');
    const repo = path.join(root, 'platform');
    fs.mkdirSync(bare, { recursive: true });
    git(bare, ['init', '--bare', '-b', 'main']);
    git(bare, ['config', 'uploadpack.allowAnySHA1InWant', 'true']);
    const devSeed = path.join(root, 'dev');
    const mainSeed = path.join(root, 'main-seed');
    fs.mkdirSync(devSeed, { recursive: true });
    git(devSeed, ['init', '-b', 'blog-dev-mohsen']);
    git(devSeed, ['config', 'user.email', 'ada@example.com']);
    git(devSeed, ['config', 'user.name', 'Ada Lovelace']);
    fs.writeFileSync(path.join(devSeed, 'README.md'), 'dev-old\n');
    git(devSeed, ['add', '-A']);
    git(devSeed, ['commit', '-m', 'dev']);
    const devParent = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: devSeed, encoding: 'utf8' }).stdout.trim();
    git(devSeed, ['remote', 'add', 'origin', bare]);
    git(devSeed, ['push', 'origin', 'HEAD:refs/heads/blog-dev-mohsen']);
    fs.mkdirSync(mainSeed, { recursive: true });
    git(mainSeed, ['init', '-b', 'main']);
    git(mainSeed, ['config', 'user.email', 'ada@example.com']);
    git(mainSeed, ['config', 'user.name', 'Ada Lovelace']);
    fs.writeFileSync(path.join(mainSeed, 'README.md'), 'main-old\n');
    git(mainSeed, ['add', '-A']);
    git(mainSeed, ['commit', '-m', 'main']);
    const mainParent = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: mainSeed, encoding: 'utf8' }).stdout.trim();
    git(mainSeed, ['remote', 'add', 'origin', bare]);
    git(mainSeed, ['push', 'origin', 'HEAD:refs/heads/main']);
    fs.mkdirSync(path.join(repo, 'package-staging/AppEndO-Pkg-Blog'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'package-staging/AppEndO-Pkg-Blog/README.md'), 'shared\n');
    git(repo, ['init', '-b', 'main']);
    git(repo, ['config', 'user.email', 'ada@example.com']);
    git(repo, ['config', 'user.name', 'Ada Lovelace']);
    git(repo, ['add', '-A']);
    git(repo, ['commit', '-m', 'platform']);
    const packages = [{
      id: 'blog',
      repo: 'mirshahreza/AppEndO-Pkg-Blog',
      devBranch: 'blog-dev-mohsen',
      stagingDir: 'package-staging/AppEndO-Pkg-Blog',
    }];
    expect(syncPackageCommand(
      { positional: ['blog'], flags: { 'initial-setup': true, main: true } },
      { repoRoot: repo, log: () => undefined, remoteUrl: () => bare, packages },
    )).toBe(0);
    const dev = spawnSync('git', ['rev-parse', 'blog-dev-mohsen'], { cwd: bare, encoding: 'utf8' }).stdout.trim();
    const mainSha = spawnSync('git', ['rev-parse', 'main'], { cwd: bare, encoding: 'utf8' }).stdout.trim();
    expect(dev).not.toBe(mainSha);
    expect(spawnSync('git', ['rev-parse', `${dev}^`], { cwd: bare, encoding: 'utf8' }).stdout.trim()).toBe(devParent);
    expect(spawnSync('git', ['rev-parse', `${mainSha}^`], { cwd: bare, encoding: 'utf8' }).stdout.trim()).toBe(mainParent);
    expect(spawnSync('git', ['rev-parse', `${dev}^{tree}`], { cwd: bare, encoding: 'utf8' }).stdout.trim())
      .toBe(spawnSync('git', ['rev-parse', `${mainSha}^{tree}`], { cwd: bare, encoding: 'utf8' }).stdout.trim());

    const orphan = path.join(root, 'orphan');
    fs.mkdirSync(orphan, { recursive: true });
    git(orphan, ['init', '-b', 'orphan']);
    git(orphan, ['config', 'user.email', 'ada@example.com']);
    git(orphan, ['config', 'user.name', 'Ada Lovelace']);
    fs.writeFileSync(path.join(orphan, 'README.md'), 'shared\n');
    git(orphan, ['add', '-A']);
    git(orphan, ['commit', '-m', 'orphan']);
    git(orphan, ['remote', 'add', 'origin', bare]);
    git(orphan, ['push', '--force', 'origin', 'HEAD:refs/heads/blog-dev-mohsen']);
    const wiped = spawnSync('git', ['rev-parse', 'blog-dev-mohsen'], { cwd: bare, encoding: 'utf8' }).stdout.trim();
    expect(spawnSync('git', ['rev-parse', `${wiped}^`], { cwd: bare, encoding: 'utf8' }).status).not.toBe(0);
    expect(() => syncPackageCommand(
      { positional: ['blog'], flags: { 'initial-setup': true, 'repair-history': `blog-dev-mohsen=${devParent}` } },
      { repoRoot: repo, log: () => undefined, remoteUrl: () => bare, packages },
    )).toThrow(/confirm-force/);
    expect(spawnSync('git', ['rev-parse', 'blog-dev-mohsen'], { cwd: bare, encoding: 'utf8' }).stdout.trim()).toBe(wiped);
    fs.writeFileSync(path.join(repo, 'package-staging/AppEndO-Pkg-Blog/README.md'), 'different\n');
    const refused = syncPackageCommand(
      { positional: ['blog'], flags: { 'initial-setup': true, 'repair-history': `blog/blog-dev-mohsen=${devParent}`, 'confirm-force': true } },
      { repoRoot: repo, log: () => undefined, remoteUrl: () => bare, packages },
    );
    expect(refused).toBe(1);
    expect(spawnSync('git', ['rev-parse', 'blog-dev-mohsen'], { cwd: bare, encoding: 'utf8' }).stdout.trim()).toBe(wiped);
    fs.writeFileSync(path.join(repo, 'package-staging/AppEndO-Pkg-Blog/README.md'), 'shared\n');
    expect(syncPackageCommand(
      { positional: ['blog'], flags: { 'initial-setup': true, 'repair-history': `blog/blog-dev-mohsen=${devParent}`, 'confirm-force': true } },
      { repoRoot: repo, log: () => undefined, remoteUrl: () => bare, packages },
    )).toBe(0);
    const repaired = spawnSync('git', ['rev-parse', 'blog-dev-mohsen'], { cwd: bare, encoding: 'utf8' }).stdout.trim();
    expect(repaired).not.toBe(wiped);
    expect(spawnSync('git', ['rev-parse', `${repaired}^`], { cwd: bare, encoding: 'utf8' }).stdout.trim()).toBe(devParent);
    expect(spawnSync('git', ['rev-parse', `${repaired}^{tree}`], { cwd: bare, encoding: 'utf8' }).stdout.trim())
      .toBe(spawnSync('git', ['rev-parse', `${wiped}^{tree}`], { cwd: bare, encoding: 'utf8' }).stdout.trim());
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('refuses package writes without --initial-setup and does not overwrite an existing consumer', () => {
    expect(packageJsonPinsPlatform(JSON.stringify({
      devDependencies: { '@appendo/platform': 'https://github.com/mirshahreza/AppEndO-Release/releases/download/v0.0.25/appendo-platform-0.0.25.tgz' },
    }))).toBe(true);
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-once-'));
    const bare = path.join(root, 'bare.git');
    const repo = path.join(root, 'platform');
    fs.mkdirSync(bare, { recursive: true });
    git(bare, ['init', '--bare', '-b', 'main']);
    const seed = path.join(root, 'seed');
    fs.mkdirSync(seed, { recursive: true });
    git(seed, ['init', '-b', 'git-dev-mohsen']);
    git(seed, ['config', 'user.email', 'ada@example.com']);
    git(seed, ['config', 'user.name', 'Ada Lovelace']);
    fs.writeFileSync(path.join(seed, 'package.json'), `${JSON.stringify({
      devDependencies: { '@appendo/platform': 'https://github.com/mirshahreza/AppEndO-Release/releases/download/v0.0.20/appendo-platform-0.0.20.tgz' },
    }, null, 2)}\n`);
    fs.writeFileSync(path.join(seed, 'later.txt'), 'package change\n');
    git(seed, ['add', '-A']);
    git(seed, ['commit', '-m', 'consumer']);
    git(seed, ['remote', 'add', 'origin', bare]);
    git(seed, ['push', 'origin', 'HEAD:refs/heads/git-dev-mohsen']);
    git(seed, ['push', 'origin', 'HEAD:refs/heads/main']);
    const before = spawnSync('git', ['rev-parse', 'git-dev-mohsen'], { cwd: bare, encoding: 'utf8' }).stdout.trim();
    fs.mkdirSync(path.join(repo, 'package-staging/AppEndO-Pkg-Git'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'package-staging/AppEndO-Pkg-Git/package.json'), `${JSON.stringify({
      devDependencies: { '@appendo/platform': 'https://github.com/mirshahreza/AppEndO-Release/releases/download/v0.0.25/appendo-platform-0.0.25.tgz' },
    })}\n`);
    fs.writeFileSync(path.join(repo, 'package-staging/AppEndO-Pkg-Git/README.md'), 'replacement\n');
    const packages = [{
      id: 'git',
      repo: 'mirshahreza/AppEndO-Pkg-Git',
      devBranch: 'git-dev-mohsen',
      stagingDir: 'package-staging/AppEndO-Pkg-Git',
    }];
    const lines: string[] = [];
    expect(syncPackageCommand(
      { positional: ['git'], flags: { main: true, 'dry-run': true } },
      { repoRoot: repo, log: (line) => lines.push(line), remoteUrl: () => bare, packages },
    )).toBe(1);
    expect(lines.join('\n')).toContain('Refusing to change package repos');
    expect(spawnSync('git', ['rev-parse', 'git-dev-mohsen'], { cwd: bare, encoding: 'utf8' }).stdout.trim()).toBe(before);
    const again = syncPackageCommand(
      { positional: ['git'], flags: { 'initial-setup': true, main: true } },
      { repoRoot: repo, log: () => undefined, remoteUrl: () => bare, packages, assetExists: () => true },
    );
    expect(again).toBe(0);
    expect(spawnSync('git', ['rev-parse', 'git-dev-mohsen'], { cwd: bare, encoding: 'utf8' }).stdout.trim()).toBe(before);
    expect(spawnSync('git', ['show', 'git-dev-mohsen:later.txt'], { cwd: bare, encoding: 'utf8' }).stdout).toBe('package change\n');
    const report = checkPlatformUpdate({
      devDependencies: { '@appendo/platform': 'https://github.com/mirshahreza/AppEndO-Release/releases/download/v0.0.20/appendo-platform-0.0.20.tgz' },
      dependencies: { left: '1.0.0' },
    }, ['v0.0.24', 'v0.0.18']);
    expect(formatCheck(report)).toContain('update available');
    const updated = applyPlatformDependency({
      name: 'pkg',
      dependencies: { left: '1.0.0' },
      devDependencies: { '@appendo/platform': 'https://github.com/mirshahreza/AppEndO-Release/releases/download/v0.0.20/appendo-platform-0.0.20.tgz', other: '1' },
    }, '0.0.25');
    expect(updated.dependencies).toEqual({ left: '1.0.0' });
    expect(updated.devDependencies.other).toBe('1');
    expect(updated.devDependencies['@appendo/platform']).toContain('v0.0.25/appendo-platform-0.0.25.tgz');
    const blocked: string[] = [];
    expect(syncPackageCommand(
      { positional: ['git'], flags: { 'initial-setup': true, 'dry-run': true, main: true } },
      {
        repoRoot: repo,
        releaseTags: async () => ['v0.0.24'],
        log: (line) => blocked.push(line),
        remoteUrl: () => bare,
        packages,
        assetExists: () => false,
      },
    )).toBe(1);
    expect(blocked.join('\n')).toContain('not published yet');
    expect(blocked.join('\n')).toContain('Nothing was pushed');
    expect(spawnSync('git', ['rev-parse', 'git-dev-mohsen'], { cwd: bare, encoding: 'utf8' }).stdout.trim()).toBe(before);
    expect(pinnedPlatformAssetUrls(fs.readFileSync(path.join(repo, 'package-staging/AppEndO-Pkg-Git/package.json'), 'utf8'))[0]).toContain('appendo-platform-0.0.25.tgz');
    const unseen: string[] = [];
    expect(syncPackageCommand(
      { positional: ['git'], flags: { 'initial-setup': true, 'dry-run': true } },
      {
        repoRoot: repo,
        releaseTags: async () => ['v0.0.24'],
        log: (line) => unseen.push(line),
        remoteUrl: () => path.join(root, 'missing.git'),
        packages,
        assetExists: () => true,
      },
    )).toBe(1);
    expect(unseen.join('\n')).toContain('GITHUB_APPENDO_TOKEN');
    expect(unseen.join('\n')).toContain('Nothing was pushed');
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('prints help and rejects an unknown flag before doing work', async () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (line?: unknown) => { lines.push(String(line)); };
    try {
      expect(await main(['sync-all', '--help'])).toBe(0);
      expect(await main(['export-public', '-h'])).toBe(0);
    } finally {
      console.log = original;
    }
    expect(lines.join('\n')).toContain('sync-all');
    expect(lines.join('\n')).toContain('--repair-history');
    expect(() => assertKnownFlags({ 'not-a-flag': true })).toThrow(/Unknown flag --not-a-flag/);
    await expect(main(['sync-package', '--not-a-flag'])).rejects.toThrow(/Unknown flag --not-a-flag/);
  });

  it('explains a workflow-scope push rejection', () => {
    const message = formatGitFailure(
      'push',
      'refusing to allow a Personal Access Token to create or update workflow `.github/workflows/ci.yml` without `workflow` scope',
      '',
    );
    expect(message).toContain('workflow scope');
    expect(message).toContain('workflow file was kept');
  });
});
