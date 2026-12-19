import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const runDeployBootstrap = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock('../../deploy/runDeployBootstrap', () => ({
  runDeployBootstrap,
}));

import { runDeployUpgradePackageSync } from '../../../src/server/setup/deployServerBoot';

const tempDirs: string[] = [];
const originalCwd = process.cwd();

afterEach(() => {
  process.chdir(originalCwd);
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tempDirs.length = 0;
  runDeployBootstrap.mockReset();
});

describe('runDeployUpgradePackageSync', () => {
  it('runs packagesOnly bootstrap from nested source cwd', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-upgrade-'));
    tempDirs.push(root);
    fs.mkdirSync(path.join(root, 'packages'), { recursive: true });
    fs.writeFileSync(path.join(root, 'MANIFEST.json'), '{"packageArtifacts":[]}\n');
    fs.mkdirSync(path.join(root, 'packages-storage'), { recursive: true });
    fs.mkdirSync(path.join(root, 'source'), { recursive: true });
    const settingsPath = path.join(root, 'source', 'settings.json');
    fs.writeFileSync(settingsPath, `${JSON.stringify({ install: { completedAt: '2026-01-01T00:00:00.000Z' } })}\n`);

    process.chdir(path.join(root, 'source'));

    await runDeployUpgradePackageSync(settingsPath);

    expect(runDeployBootstrap).toHaveBeenCalledTimes(1);
    const input = runDeployBootstrap.mock.calls[0][0];
    expect(input.deployRoot).toBe(root);
    expect(input.packagesOnly).toBe(true);
    expect(input.invokedFromServer).toBe(true);
  });
});