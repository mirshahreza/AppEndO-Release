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