import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const updateNavigationManifest = vi.fn();

vi.mock('../../platform/navigationManifest.service', () => ({
  updateNavigationManifest: (...args: unknown[]) => updateNavigationManifest(...args),
}));

vi.mock('../../../core/platform-registry/PlatformRegistryFileStore', () => ({
  readNavigationFile: vi.fn(() => ({
    id: 'studio',
    portalSegment: 'studio',
    groups: [
      {
        heading: 'Poll',
        items: [{ pageKey: 'poll-polls', label: 'Poll' }],
      },
    ],
  })),
}));

describe('uninstallPackageNavigationPatch', () => {
  let tempRoot = '';
  let previousStorageRoot: string | undefined;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'nav-patch-uninstall-'));
    previousStorageRoot = process.env.PACKAGE_STORAGE_ROOT;
    process.env.PACKAGE_STORAGE_ROOT = tempRoot;
    fs.mkdirSync(path.join(tempRoot, 'installed'), { recursive: true });
    updateNavigationManifest.mockReset();
  });

  afterEach(() => {
    if (previousStorageRoot === undefined) {
      delete process.env.PACKAGE_STORAGE_ROOT;
    } else {
      process.env.PACKAGE_STORAGE_ROOT = previousStorageRoot;
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('keeps the sidecar when navigation manifest update fails', async () => {
    const patchRecord = {
      schema: 'package-navigation-patch',
      schemaVersion: '1.0.0',
      packageId: 'shop',
      navigationId: 'studio',
      heading: 'Poll',
      groupCreatedByUs: true,
      itemPageKeys: ['poll-polls'],
      patchedAt: new Date().toISOString(),
    };
    const sidecarPath = path.join(tempRoot, 'installed', 'shop.navigation-patch.json');
    fs.writeFileSync(sidecarPath, JSON.stringify(patchRecord), 'utf8');

    updateNavigationManifest.mockResolvedValue({
      ok: false,
      statusCode: 400,
      error: 'Invalid navigation manifest.',
    });

    const { uninstallPackageNavigationPatch } = await import('../packageNavigationPatch.service');
    await expect(uninstallPackageNavigationPatch('shop')).rejects.toThrow('navigation.uninstall:');
    expect(fs.existsSync(sidecarPath)).toBe(true);
  });

  it('removes the sidecar when navigation manifest update succeeds', async () => {
    const patchRecord = {
      schema: 'package-navigation-patch',
      schemaVersion: '1.0.0',
      packageId: 'shop',
      navigationId: 'studio',
      heading: 'Poll',
      groupCreatedByUs: true,
      itemPageKeys: ['poll-polls'],
      patchedAt: new Date().toISOString(),
    };
    const sidecarPath = path.join(tempRoot, 'installed', 'shop.navigation-patch.json');
    fs.writeFileSync(sidecarPath, JSON.stringify(patchRecord), 'utf8');

    updateNavigationManifest.mockResolvedValue({
      ok: true,
      manifest: { id: 'studio' },
    });

    const { uninstallPackageNavigationPatch } = await import('../packageNavigationPatch.service');
    await uninstallPackageNavigationPatch('shop');
    expect(fs.existsSync(sidecarPath)).toBe(false);
  });
});