import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { exportPublicCommand } from '../src/commands/dist';
import { spawnSync } from 'node:child_process';
import {
  assertPublicPushBranch,
  allowPlatformHostMarker,
  findPublicExportContentLeaks,
  isBlockedPublicExportPath,
  isExcludedPublicExportPath,
  isPreservedReleasePath,
  isPublicExportLeakPath,
  materializeReleaseWorktree,
  stagePublicExport,
} from '../src/publicExport';
import { retiredPackageSegments } from '../../../scripts/hygiene/extensionFootprintTokens.mjs';
import {
  tokenLegacyOptionalProductStem,
  tokenLegacyPrivateProductStem,
  tokenVpkgLegacyStem,
} from '../../../scripts/hygiene/verticalFootprintTokens.mjs';

describe('public export', () => {
  it('leaves out Electron, Docker, packages, and secrets', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'public-export-'));
    const source = path.join(root, 'source');
    const dest = path.join(root, 'dest');
    fs.mkdirSync(path.join(source, 'electron'), { recursive: true });
    fs.writeFileSync(path.join(source, 'electron', 'main.js'), 'electron\n');
    fs.writeFileSync(path.join(source, 'Dockerfile'), 'FROM scratch\n');
    fs.writeFileSync(path.join(source, 'settings.json'), '{}\n');
    fs.mkdirSync(path.join(source, 'package-staging', 'AppEndO-Pkg-Shop'), { recursive: true });
    fs.writeFileSync(path.join(source, 'package-staging', 'AppEndO-Pkg-Shop', 'app.ts'), 'export {}\n');
    fs.mkdirSync(path.join(source, 'src'), { recursive: true });
    fs.writeFileSync(path.join(source, 'src', 'app.ts'), 'export const app = 1;\n');
    fs.mkdirSync(path.join(source, '.github', 'workflows'), { recursive: true });
    fs.writeFileSync(path.join(source, '.github', 'workflows', 'ci.yml'), 'name: ci\n');
    const staged = stagePublicExport([
      { rel: 'electron/main.js', abs: path.join(source, 'electron', 'main.js') },
      { rel: 'Dockerfile', abs: path.join(source, 'Dockerfile') },
      { rel: 'settings.json', abs: path.join(source, 'settings.json') },
      { rel: 'package-staging/AppEndO-Pkg-Shop/app.ts', abs: path.join(source, 'package-staging', 'AppEndO-Pkg-Shop', 'app.ts') },
      { rel: '.github/workflows/ci.yml', abs: path.join(source, '.github', 'workflows', 'ci.yml') },
      { rel: 'src/app.ts', abs: path.join(source, 'src', 'app.ts') },
    ], dest);
    expect(staged.skipped).toEqual([
      'electron/main.js',
      'Dockerfile',
      'settings.json',
      'package-staging/AppEndO-Pkg-Shop/app.ts',
      '.github/workflows/ci.yml',
    ]);
    expect(fs.existsSync(path.join(dest, 'src', 'app.ts'))).toBe(true);
    expect(fs.existsSync(path.join(dest, 'Dockerfile'))).toBe(false);
    expect(fs.existsSync(path.join(dest, '.github', 'workflows', 'ci.yml'))).toBe(false);
    expect(isPreservedReleasePath('.github/ISSUE_TEMPLATE/bug_report.yml')).toBe(true);
    expect(isPreservedReleasePath('.github/PULL_REQUEST_TEMPLATE.md')).toBe(true);
    expect(isPreservedReleasePath('.github/workflows/ci.yml')).toBe(false);
    expect(isPreservedReleasePath('Dockerfile')).toBe(false);
    expect(isBlockedPublicExportPath('deploy/docker-compose.yml')).toBe(true);
    expect(isExcludedPublicExportPath('dist-staging/AppEndO-Shop-Dist/README.md')).toBe(true);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('fails the leak check for package names and package markers', () => {
    expect(isPublicExportLeakPath(`src/domain/${tokenVpkgLegacyStem()}/member.ts`)).toBe(true);
    for (const segment of retiredPackageSegments()) {
      expect(isPublicExportLeakPath(`src/server/services/${segment}/routes.ts`)).toBe(true);
    }
    expect(isPublicExportLeakPath(`src/server/services/${tokenLegacyPrivateProductStem()}Api/routes.ts`)).toBe(true);
    expect(isPublicExportLeakPath('src/server/services/git-workspace/runtime.ts')).toBe(true);
    expect(isPublicExportLeakPath(`src/server/services/${tokenLegacyOptionalProductStem()}/api.ts`)).toBe(true);
    expect(isPublicExportLeakPath('src/app/platform/main.ts')).toBe(false);
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'public-leak-'));
    const leaked = path.join(root, 'notes.txt');
    fs.writeFileSync(leaked, 'see package-staging/AppEndO-Pkg-Shop\n');
    expect(() => stagePublicExport([{ rel: 'notes.txt', abs: leaked }], path.join(root, 'dest'))).toThrow(/leak check failed/);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('guards the release branch and allows an explicit main confirm', () => {
    expect(() => assertPublicPushBranch('main', false)).toThrow(/confirm-main/);
    expect(() => assertPublicPushBranch('release-from-platform', false)).not.toThrow();
    expect(() => assertPublicPushBranch('main', true)).not.toThrow();
    expect(() => exportPublicCommand({
      positional: [],
      flags: { push: true, branch: 'main', source: '.', dest: os.tmpdir() },
    })).toThrow(/confirm-main/);
  });

  it('reports the file and line of a content leak', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'public-leak-line-'));
    const file = path.join(root, 'notes.txt');
    fs.writeFileSync(file, 'ok\nsee package-staging/AppEndO-Pkg-Shop\n');
    expect(findPublicExportContentLeaks(file, 'notes.txt')).toEqual([
      'notes.txt:2: contains package-staging/',
      'notes.txt:2: contains AppEndO-Pkg-',
    ]);
    expect(allowPlatformHostMarker('src/server/services/package-runtime/packageServerModuleHost.ts', 'appendo-host:')).toBe(true);
    expect(allowPlatformHostMarker('notes.txt', 'appendo-host:')).toBe(false);
    expect(allowPlatformHostMarker('src/server/services/package-runtime/packageServerModuleHost.ts', 'package-staging/')).toBe(false);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('checks origin/main out in a worktree and leaves the side branch in place', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'public-worktree-'));
    const bare = path.join(root, 'origin.git');
    const clone = path.join(root, 'clone');
    fs.mkdirSync(bare);
    const git = (cwd: string, args: string[]) => {
      const child = spawnSync('git', args, { cwd, encoding: 'utf8' });
      if (child.status !== 0) throw new Error(child.stderr || child.stdout);
    };
    git(bare, ['init', '--bare', '-b', 'main']);
    fs.mkdirSync(clone, { recursive: true });
    git(clone, ['init', '-b', 'main']);
    git(clone, ['config', 'user.email', 'cursoragent@cursor.com']);
    git(clone, ['config', 'user.name', 'Cursor Agent']);
    fs.writeFileSync(path.join(clone, 'app.ts'), 'export const n = 1;\n');
    git(clone, ['add', '-A']);
    git(clone, ['commit', '-m', 'main']);
    git(clone, ['remote', 'add', 'origin', bare]);
    git(clone, ['push', '-u', 'origin', 'main']);
    const mainSha = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: clone, encoding: 'utf8' }).stdout.trim();
    git(clone, ['checkout', '-b', 'side']);
    fs.writeFileSync(path.join(clone, 'side.ts'), 'export const side = 1;\n');
    git(clone, ['add', '-A']);
    git(clone, ['commit', '-m', 'side']);
    const tree = materializeReleaseWorktree(clone, 'origin/main', process.env);
    expect(tree.sha).toBe(mainSha);
    expect(fs.readFileSync(path.join(tree.dir, 'app.ts'), 'utf8')).toContain('n = 1');
    expect(fs.existsSync(path.join(tree.dir, 'side.ts'))).toBe(false);
    expect(spawnSync('git', ['branch', '--show-current'], { cwd: clone, encoding: 'utf8' }).stdout.trim()).toBe('side');
    tree.cleanup();
    expect(fs.existsSync(tree.dir)).toBe(false);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('pushes a child of the release branch tip and does not force', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'public-push-'));
    const bare = path.join(root, 'release.git');
    const seed = path.join(root, 'seed');
    const source = path.join(root, 'source');
    const dest = path.join(root, 'dest');
    fs.mkdirSync(bare, { recursive: true });
    const git = (cwd: string, args: string[]) => {
      const child = spawnSync('git', args, { cwd, encoding: 'utf8' });
      if (child.status !== 0) throw new Error(child.stderr || child.stdout);
    };
    git(bare, ['init', '--bare', '-b', 'release-from-platform']);
    fs.mkdirSync(seed, { recursive: true });
    git(seed, ['init', '-b', 'release-from-platform']);
    git(seed, ['config', 'user.email', 'ada@example.com']);
    git(seed, ['config', 'user.name', 'Ada Lovelace']);
    fs.writeFileSync(path.join(seed, 'app.ts'), 'export const n = 1;\n');
    git(seed, ['add', '-A']);
    git(seed, ['commit', '-m', 'old']);
    const parent = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: seed, encoding: 'utf8' }).stdout.trim();
    git(seed, ['remote', 'add', 'origin', bare]);
    git(seed, ['push', 'origin', 'HEAD']);
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(path.join(source, 'app.ts'), 'export const n = 2;\n');
    const code = exportPublicCommand(
      { positional: [], flags: { push: true, source, dest, branch: 'release-from-platform', author: 'Ada Lovelace <ada@example.com>' } },
      process.env,
      () => undefined,
      bare,
    );
    expect(code).toBe(0);
    const tip = spawnSync('git', ['rev-parse', 'release-from-platform'], { cwd: bare, encoding: 'utf8' }).stdout.trim();
    expect(spawnSync('git', ['rev-parse', `${tip}^`], { cwd: bare, encoding: 'utf8' }).stdout.trim()).toBe(parent);
    expect(spawnSync('git', ['log', '-1', '--format=%an', tip], { cwd: bare, encoding: 'utf8' }).stdout.trim()).toBe('Ada Lovelace');
    expect(exportPublicCommand(
      { positional: [], flags: { push: true, source, dest, branch: 'release-from-platform', author: 'Ada Lovelace <ada@example.com>' } },
      process.env,
      () => undefined,
      bare,
    )).toBe(0);
    expect(spawnSync('git', ['rev-parse', 'release-from-platform'], { cwd: bare, encoding: 'utf8' }).stdout.trim()).toBe(tip);
    fs.rmSync(root, { recursive: true, force: true });
  });
});
