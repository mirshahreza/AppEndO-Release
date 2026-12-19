import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('adoptLivePackageInstallState', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'adopt-pkg-'));
    vi.resetModules();
    process.env.APPENDO_PACKAGE_STORAGE_ROOT = tmpDir;
  });

  afterEach(() => {
    delete process.env.APPENDO_PACKAGE_STORAGE_ROOT;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('writes installed state without running lifecycle', async () => {
    const { adoptLivePackageInstallState } = await import('../adoptLivePackageInstallState');
    const { readInstallStateV1 } = await import('../installStateRepository');

    const state = adoptLivePackageInstallState({
      packageId: 'poll',
      version: '0.1.0',
      requestedBy: 'test',
      pluginKind: 'extension',
      deploymentStatus: 'applied',
    });

    expect(state.status).toBe('installed');
    expect(state.activeVersion).toBe('0.1.0');
    expect(readInstallStateV1('poll')?.enabled).toBe(true);
  });
});