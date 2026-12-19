/**
 * #31 Phase 2 (decision 13) — install and reinstall refuse a package whose operations fall short of
 * the chat description bar, before anything changes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import AdmZip from 'adm-zip';
import { computePackageArtifactHashFromZip } from '../packageArtifactHash';
import { buildPackageZipBuffer, type PackageZipSpec } from '../testkit/packageZipBuilder';

let tmpDir = '';
let origCwd = '';

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-description-bar-'));
  origCwd = process.cwd();
  process.chdir(tmpDir);
  vi.resetModules();
});

afterEach(async () => {
  process.chdir(origCwd);
  try {
    const lifecycleModule = await import('../../../server/services/package-runtime/packageLifecycle.service');
    lifecycleModule.resetDefaultPackageLifecycleCoordinator();
  } catch {
    // module may not be loaded
  }
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  } catch {
    // Windows may briefly lock package-storage handles
  }
  vi.resetModules();
});

const SPEC: PackageZipSpec = {
  packageId: 'bar-demo',
  name: 'Bar Demo',
  version: '1.0.0',
  apiCatalog: { operationId: 'health', routeMethod: 'GET', routePath: '/api/packages/bar-demo/health' },
};

/** The testkit package without its Persian culture file (the builder itself refuses to build it). */
function underDescribedZip(): Buffer {
  const zip = new AdmZip(buildPackageZipBuffer(SPEC));
  zip.deleteFile('culture/ir.json');
  const manifest = JSON.parse(zip.readAsText('package.json')) as { integrity: { artifactHash: string } };
  zip.deleteFile('package.json');
  manifest.integrity.artifactHash = computePackageArtifactHashFromZip(zip);
  zip.addFile('package.json', Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'));
  return zip.toBuffer();
}

describe('package install refuses an under-described operation', () => {
  it('refuses the install with an operationId: problem listing and installs nothing', async () => {
    const artifact = await import('../PackageArtifactService');
    const lifecycleModule = await import('../../../server/services/package-runtime/packageLifecycle.service');
    lifecycleModule.resetDefaultPackageLifecycleCoordinator();
    const coordinator = lifecycleModule.getDefaultPackageLifecycleCoordinator();
    const { operationRegistry } = await import('../../../server/services/api-catalog/operationRegistry');

    const upload = await artifact.uploadPackageArtifact(underDescribedZip(), 'bar-demo.zip', 'admin');
    expect(upload.success, (upload as { error?: string }).error).toBe(true);

    const install = await coordinator.install('bar-demo', 'admin@example.com');
    expect(install.success).toBe(false);
    if (install.success) return;
    expect(install.code).toBe('invalid_manifest');
    expect(install.error).toContain('without a full chat description');
    expect(install.details).toEqual([
      'bar-demo.health: title missing in fa',
      'bar-demo.health: examples missing in fa',
      'bar-demo.health: fewer than two Persian examples',
    ]);
    expect(operationRegistry.get('bar-demo.health')).toBeUndefined();

    const { readInstallStateV1 } = await import('../../../server/domain/package-domain/installStateRepository');
    expect(readInstallStateV1('bar-demo')?.status).not.toBe('installed');

    const reinstall = await coordinator.reinstall('bar-demo', 'admin@example.com');
    expect(reinstall).toMatchObject({ success: false, code: 'invalid_manifest', operation: 'reinstall' });
  });
});
