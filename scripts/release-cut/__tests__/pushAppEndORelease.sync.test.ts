import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { sha256ExportTree } from '../artifacts';
import {
  INTERNAL_DEPLOY_REQUIRED_FILES,
} from '../assertDeployStagingComplete';
import {
  syncStagingToClone,
  syncStagingToCloneFull,
} from '../pushAppEndORelease';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
  tempDirs.length = 0;
});

function initGitRepo(root: string): void {
  spawnSync('git', ['init'], { cwd: root, encoding: 'utf8' });
  spawnSync('git', ['config', 'user.email', 'test@example.com'], { cwd: root, encoding: 'utf8' });
  spawnSync('git', ['config', 'user.name', 'Test'], { cwd: root, encoding: 'utf8' });
}

const REQUIRED_PACKAGE_ZIPS = [
  'private-vertical-0.3.31.zip',
] as const;

const INTERNAL_REQUIRED_REL_PATHS = [
  ...INTERNAL_DEPLOY_REQUIRED_FILES,
  'packages/',
  ...REQUIRED_PACKAGE_ZIPS.map((name) => `packages/${name}`),
] as const;

function seedStagingTree(stagingDir: string): void {
  fs.mkdirSync(path.join(stagingDir, 'source', 'src'), { recursive: true });
  fs.mkdirSync(path.join(stagingDir, 'packages'), { recursive: true });
  fs.mkdirSync(path.join(stagingDir, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(stagingDir, 'README.md'), '# release\n');
  fs.writeFileSync(path.join(stagingDir, 'MANIFEST.json'), '{}\n');
  fs.writeFileSync(path.join(stagingDir, 'DEPLOY.md'), '# deploy\n');
  fs.writeFileSync(path.join(stagingDir, 'deploy-hooks.json'), '{}\n');
  fs.writeFileSync(path.join(stagingDir, 'deploy.target.example.json'), '{}\n');
  fs.writeFileSync(path.join(stagingDir, 'dist', 'server.cjs'), 'module.exports = {};\n');
  for (const name of REQUIRED_PACKAGE_ZIPS) {
    fs.writeFileSync(path.join(stagingDir, 'packages', name), `zip:${name}\n`);
  }
  fs.writeFileSync(path.join(stagingDir, 'source', 'src', 'keep.ts'), 'export const ok = 1;\n');
  fs.writeFileSync(path.join(stagingDir, 'source', 'settings.recommended.json'), '{}\n');
  fs.writeFileSync(path.join(stagingDir, 'source', 'CLONE_PROFILE.md'), '# profile\n');
  fs.writeFileSync(path.join(stagingDir, 'source', 'CLONE_PROFILE.json'), '{}\n');
  fs.writeFileSync(path.join(stagingDir, 'source', '.gitignore'), '# clone\n');
}

describe('syncStagingToClone incremental export', () => {
  it('matches the full wipe/copy tree hash on a cold clone', () => {
    const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-staging-'));
    const fullClone = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-full-'));
    const incrClone = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-incr-'));
    tempDirs.push(stagingDir, fullClone, incrClone);
    seedStagingTree(stagingDir);
    initGitRepo(fullClone);
    initGitRepo(incrClone);

    const opts = { skipRemotePrepare: true as const };
    syncStagingToCloneFull(stagingDir, fullClone, opts);
    syncStagingToClone(stagingDir, incrClone, opts);

    expect(sha256ExportTree(fullClone)).toBe(sha256ExportTree(incrClone));
  });

  it('copies only changed files on a second sync', () => {
    const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-staging2-'));
    const clonePath = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-clone2-'));
    tempDirs.push(stagingDir, clonePath);
    seedStagingTree(stagingDir);
    initGitRepo(clonePath);

    const opts = { skipRemotePrepare: true as const };
    syncStagingToClone(stagingDir, clonePath, opts);
    const before = fs.readFileSync(path.join(clonePath, 'source', 'src', 'keep.ts'), 'utf8');

    fs.writeFileSync(path.join(stagingDir, 'source', 'src', 'keep.ts'), 'export const ok = 2;\n');
    syncStagingToClone(stagingDir, clonePath, opts);

    const after = fs.readFileSync(path.join(clonePath, 'source', 'src', 'keep.ts'), 'utf8');
    expect(before).toBe('export const ok = 1;\n');
    expect(after).toBe('export const ok = 2;\n');
    expect(fs.existsSync(path.join(clonePath, 'source', 'src', 'keep.ts'))).toBe(true);
  });

  it('removes clone files that left the staging tree', () => {
    const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-staging3-'));
    const clonePath = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-clone3-'));
    tempDirs.push(stagingDir, clonePath);
    seedStagingTree(stagingDir);
    initGitRepo(clonePath);

    const opts = { skipRemotePrepare: true as const };
    syncStagingToClone(stagingDir, clonePath, opts);
    fs.writeFileSync(path.join(clonePath, 'orphan.txt'), 'drop me\n');

    fs.rmSync(path.join(stagingDir, 'README.md'), { force: true });
    syncStagingToClone(stagingDir, clonePath, opts);

    expect(fs.existsSync(path.join(clonePath, 'orphan.txt'))).toBe(false);
    expect(fs.existsSync(path.join(clonePath, 'README.md'))).toBe(false);
    expect(fs.existsSync(path.join(clonePath, 'MANIFEST.json'))).toBe(true);
  });

  it('includes deploy metadata and package zips in the incremental tree hash', () => {
    const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-staging-req-'));
    const fullClone = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-full-req-'));
    const incrClone = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-incr-req-'));
    tempDirs.push(stagingDir, fullClone, incrClone);
    seedStagingTree(stagingDir);
    initGitRepo(fullClone);
    initGitRepo(incrClone);

    const opts = { skipRemotePrepare: true as const, requiredRelPaths: INTERNAL_REQUIRED_REL_PATHS };
    syncStagingToCloneFull(stagingDir, fullClone, { skipRemotePrepare: true });
    syncStagingToClone(stagingDir, incrClone, opts);

    expect(sha256ExportTree(fullClone)).toBe(sha256ExportTree(incrClone));
    for (const rel of INTERNAL_REQUIRED_REL_PATHS) {
      if (rel.endsWith('/')) continue;
      expect(fs.existsSync(path.join(incrClone, rel)), rel).toBe(true);
    }
  });

  it('refuses a partial staging tree and leaves the clone unchanged', () => {
    const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-staging-part-'));
    const clonePath = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-clone-part-'));
    tempDirs.push(stagingDir, clonePath);
    seedStagingTree(stagingDir);
    initGitRepo(clonePath);

    const opts = { skipRemotePrepare: true as const, requiredRelPaths: INTERNAL_REQUIRED_REL_PATHS };
    syncStagingToClone(stagingDir, clonePath, opts);
    const before = sha256ExportTree(clonePath);

    fs.rmSync(path.join(stagingDir, 'packages'), { recursive: true, force: true });
    fs.mkdirSync(path.join(stagingDir, 'packages'), { recursive: true });
    fs.rmSync(path.join(stagingDir, 'DEPLOY.md'), { force: true });
    fs.rmSync(path.join(stagingDir, 'MANIFEST.json'), { force: true });
    fs.rmSync(path.join(stagingDir, 'README.md'), { force: true });
    fs.rmSync(path.join(stagingDir, 'deploy-hooks.json'), { force: true });
    fs.rmSync(path.join(stagingDir, 'deploy.target.example.json'), { force: true });

    expect(() => syncStagingToClone(stagingDir, clonePath, opts)).toThrow(/Incomplete deploy staging/);
    expect(sha256ExportTree(clonePath)).toBe(before);
    expect(fs.existsSync(path.join(clonePath, 'packages', 'private-vertical-0.3.31.zip'))).toBe(true);
    expect(fs.existsSync(path.join(clonePath, 'DEPLOY.md'))).toBe(true);
  });
});