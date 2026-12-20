import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  resolveAppRepoRoot,
  resolveAppRepoRootFromCwd,
  resolvePlatformVersion,
} from '../readReleaseVersions';

describe('resolvePlatformVersion', () => {
  const origCwd = process.cwd();
  let tmpDir = '';

  afterEach(() => {
    process.chdir(origCwd);
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = '';
    }
  });

  it('finds the appendo repo root when cwd is an isolated temp directory', () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-version-'));
    process.chdir(tmpDir);
    expect(resolveAppRepoRootFromCwd()).toBe(path.resolve(tmpDir));
    expect(resolveAppRepoRoot()).toBe(resolveAppRepoRoot(origCwd));
    const version = resolvePlatformVersion();
    expect(version).not.toBe('0.0.0');
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
describe('readInstalledPlatformPackageVersion (#111)', () => {
  it('reads the version of the @appendo/platform package that holds the server bundle', async () => {
    const fsMod = await import('node:fs');
    const osMod = await import('node:os');
    const pathMod = await import('node:path');
    const { readInstalledPlatformPackageVersion } = await import('../readReleaseVersions');
    const root = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'platform-pkg-'));
    fsMod.mkdirSync(pathMod.join(root, 'dist'));
    fsMod.writeFileSync(pathMod.join(root, 'package.json'), JSON.stringify({ name: '@appendo/platform', version: '0.0.28' }));
    expect(readInstalledPlatformPackageVersion(pathMod.join(root, 'dist', 'server.cjs'))).toBe('0.0.28');
    fsMod.writeFileSync(pathMod.join(root, 'package.json'), JSON.stringify({ name: 'appendo', version: '0.0.50' }));
    expect(readInstalledPlatformPackageVersion(pathMod.join(root, 'dist', 'server.cjs'))).toBeNull();
    fsMod.rmSync(root, { recursive: true, force: true });
  });
});
