import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  findPreviousNodeModules,
  hashLockfile,
  installReleaseNodeModules,
  planReleaseNodeModules,
  writeInstalledLockSha,
  type CommandRunner,
} from '../../deploy/reuseReleaseNodeModules';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
  tempDirs.length = 0;
});

function parentPair(): { parent: string; previous: string; next: string } {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'nm-reuse-'));
  tempDirs.push(parent);
  const previous = path.join(parent, 'private-vertical-old');
  const next = path.join(parent, 'private-vertical-new');
  fs.mkdirSync(previous);
  fs.mkdirSync(next);
  return { parent, previous, next };
}

describe('planReleaseNodeModules', () => {
  const base = {
    installRoot: '/opt/appendo/current',
    lockSha256: 'abc',
    installedLockSha256: null as string | null,
    hasNodeModules: false,
    previousNodeModules: null as string | null,
    cacheDir: '/var/cache/appendo-npm',
  };

  it('skips when the installed tree already matches the lockfile', () => {
    expect(planReleaseNodeModules({ ...base, hasNodeModules: true, installedLockSha256: 'abc' })).toEqual({
      action: 'skip',
      reason: 'node_modules matches package-lock.json',
    });
  });

  it('updates an existing tree with npm install instead of npm ci', () => {
    const plan = planReleaseNodeModules({ ...base, hasNodeModules: true, installedLockSha256: 'old' });
    expect(plan.action).toBe('install');
    if (plan.action !== 'install') return;
    expect(plan.installArgs.slice(0, 3)).toEqual(['install', '--no-audit', '--prefer-offline']);
    expect(plan.installArgs).toContain('--cache');
    expect(plan.verifyArgs).toEqual(['ls', '--omit=dev']);
    expect(plan.seed).toBeUndefined();
  });

  it('seeds from the previous release, then uses the offline install', () => {
    const plan = planReleaseNodeModules({ ...base, previousNodeModules: '/opt/appendo/previous/node_modules' });
    expect(plan.action).toBe('install');
    if (plan.action !== 'install') return;
    expect(plan.seed).toEqual({
      from: '/opt/appendo/previous/node_modules',
      to: path.join('/opt/appendo/current', 'node_modules'),
    });
    expect(plan.installArgs[0]).toBe('install');
    expect(plan.installArgs).not.toContain('ci');
  });

  it('uses npm ci --prefer-offline only when nothing can be seeded', () => {
    const plan = planReleaseNodeModules(base);
    expect(plan.action).toBe('install');
    if (plan.action !== 'install') return;
    expect(plan.installArgs.slice(0, 2)).toEqual(['ci', '--prefer-offline']);
    expect(plan.verifyArgs).toEqual(['ls', '--omit=dev']);
  });
});

describe('installReleaseNodeModules', () => {
  it.skipIf(process.platform === 'win32')('hardlinks the previous node_modules and verifies the production tree', () => {
    const { previous, next } = parentPair();
    fs.writeFileSync(path.join(previous, 'MANIFEST.json'), '{}\n');
    fs.writeFileSync(path.join(next, 'package-lock.json'), '{"name":"appendo","lockfileVersion":3}\n');
    const pkgDir = path.join(previous, 'node_modules', 'left-pad');
    fs.mkdirSync(pkgDir, { recursive: true });
    const sourceFile = path.join(pkgDir, 'index.js');
    fs.writeFileSync(sourceFile, 'module.exports = 1;\n');
    const calls: string[][] = [];
    const runCommand: CommandRunner = (cwd, command, args) => {
      calls.push([command, ...args]);
      if (command === 'cp') {
        const child = spawnSync(command, args, { cwd, encoding: 'utf8' });
        return { status: child.status, stdout: child.stdout ?? '', stderr: child.stderr ?? '' };
      }
      return { status: 0, stdout: '', stderr: '' };
    };
    const result = installReleaseNodeModules({ deployRoot: next, runCommand });
    expect(result.action).toBe('installed');
    const copied = path.join(next, 'node_modules', 'left-pad', 'index.js');
    expect(fs.readFileSync(copied, 'utf8')).toContain('module.exports');
    expect(fs.statSync(copied).nlink).toBeGreaterThanOrEqual(2);
    expect(fs.statSync(sourceFile).ino).toBe(fs.statSync(copied).ino);
    const npm = calls.find((call) => call[0] === 'npm');
    expect(npm?.slice(1, 4)).toEqual(['install', '--no-audit', '--prefer-offline']);
    expect(calls.some((call) => call[0] === 'npm' && call[1] === 'ls' && call.includes('--omit=dev'))).toBe(true);
    expect(calls.some((call) => call[1] === 'ci')).toBe(false);
  });

  it.skipIf(process.platform === 'win32')('finds the previous release and links source/node_modules at the deploy root', () => {
    const { previous, next } = parentPair();
    fs.writeFileSync(path.join(previous, 'MANIFEST.json'), '{}\n');
    fs.mkdirSync(path.join(next, 'source'), { recursive: true });
    fs.writeFileSync(path.join(next, 'source', 'package-lock.json'), '{"lock":true}\n');
    fs.mkdirSync(path.join(previous, 'source', 'node_modules', 'pkg'), { recursive: true });
    fs.writeFileSync(path.join(previous, 'source', 'node_modules', 'pkg', 'index.js'), 'ok\n');
    expect(findPreviousNodeModules(next, path.join(next, 'source'))).toBe(
      path.join(previous, 'source', 'node_modules'),
    );
    const runCommand: CommandRunner = (_cwd, command, args) => {
      if (command === 'cp') {
        const child = spawnSync(command, args, { encoding: 'utf8' });
        return { status: child.status, stdout: child.stdout ?? '', stderr: child.stderr ?? '' };
      }
      return { status: 0, stdout: '', stderr: '' };
    };
    installReleaseNodeModules({ deployRoot: next, runCommand });
    const link = fs.lstatSync(path.join(next, 'node_modules'));
    expect(link.isSymbolicLink()).toBe(true);
  });

  it('does not call npm when the lockfile hash is unchanged', () => {
    const { next } = parentPair();
    const lock = '{"same":true}\n';
    fs.writeFileSync(path.join(next, 'package-lock.json'), lock);
    fs.mkdirSync(path.join(next, 'node_modules'));
    writeInstalledLockSha(next, hashLockfile(path.join(next, 'package-lock.json')));
    const runCommand: CommandRunner = () => {
      throw new Error('npm should not run');
    };
    expect(installReleaseNodeModules({ deployRoot: next, runCommand }).action).toBe('skip');
  });

  it('restores package-lock.json when npm tries to rewrite it', () => {
    const { next } = parentPair();
    const original = '{"name":"appendo","lockfileVersion":3}\n';
    fs.writeFileSync(path.join(next, 'package-lock.json'), original);
    const runCommand: CommandRunner = (cwd, command, args) => {
      if (command === 'npm' && args[0] === 'ci') {
        fs.writeFileSync(path.join(cwd, 'package-lock.json'), '{"rewritten":true}\n');
      }
      return { status: 0, stdout: '', stderr: '' };
    };
    expect(() => installReleaseNodeModules({ deployRoot: next, runCommand })).toThrow(/package-lock\.json/);
    expect(fs.readFileSync(path.join(next, 'package-lock.json'), 'utf8')).toBe(original);
  });

  it('fails closed when npm ls --omit=dev fails', () => {
    const { next } = parentPair();
    fs.writeFileSync(path.join(next, 'package-lock.json'), '{}\n');
    const runCommand: CommandRunner = (_cwd, command, args) => {
      if (command === 'npm' && args[0] === 'ls') return { status: 1, stdout: '', stderr: 'missing pkg' };
      return { status: 0, stdout: '', stderr: '' };
    };
    expect(() => installReleaseNodeModules({ deployRoot: next, runCommand })).toThrow(/npm ls --omit=dev/);
  });
});
