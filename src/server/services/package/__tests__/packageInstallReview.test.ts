import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPackageZipBuffer, REFERENCE_PACKAGE_SPECS } from '../../../../core/packages/testkit/packageZipBuilder';

const spec = REFERENCE_PACKAGE_SPECS[1];

/** Each test has its own package storage. */
describe('assertPackageInstallReviewed (#327 P5)', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-review-'));
    vi.stubEnv('PACKAGE_STORAGE_ROOT', root);
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(root, { recursive: true, force: true });
  });

  const upload = async (catalogSha256: string | null) => {
    const { uploadPackageArtifact } = await import('../../../../core/packages/PackageArtifactService');
    const { packageDirs } = await import('../../../../core/packages/PackageFileStore');
    const zip = new AdmZip(buildPackageZipBuffer(spec));
    const manifest = JSON.parse(zip.readAsText('package.json'));
    manifest.libraries = [{ name: 'xlsx', versionRange: '^0.18.5' }];
    zip.updateFile('package.json', Buffer.from(JSON.stringify(manifest)));
    const result = await uploadPackageArtifact(zip.toBuffer(), 'x.zip', 'admin', { catalogSha256 });
    if (result.success === false) throw new Error([result.error, ...(result.details ?? [])].join(' '));
    const { assertPackageInstallReviewed } = await import('../packageInstallReview');
    const check = (reviewedSha256?: unknown) => assertPackageInstallReviewed({
      packageId: result.packageId, version: result.version, reviewedSha256, actor: 'admin',
    });
    return { result, check, packageDirs };
  };
  const caught = (run: () => void): { statusCode?: number; body?: Record<string, unknown> } | null => {
    try {
      run();
      return null;
    } catch (error) {
      return error as { statusCode?: number; body?: Record<string, unknown> };
    }
  };

  it('answers 409 with what an unsigned package brings until its sha256 is sent back', async () => {
    const { result, check, packageDirs } = await upload(null);
    for (const wrong of [undefined, '', true, 'f'.repeat(64)]) {
      expect(caught(() => check(wrong))).toMatchObject({
        statusCode: 409,
        body: {
          code: 'package_review_required',
          review: { sha256: result.artifactSha256, libraries: [{ name: 'xlsx', versionRange: '^0.18.5' }] },
        },
      });
    }
    expect(caught(() => check(result.artifactSha256))).toBeNull();
    const events = fs.readdirSync(packageDirs.events).map((name) => fs.readFileSync(path.join(packageDirs.events, name), 'utf8')).join('');
    expect(events).toContain('package.install.unsigned_reviewed');
  });

  it('asks nothing for a package of the signed catalog', async () => {
    const { check } = await upload('c'.repeat(64));
    expect(caught(() => check())).toBeNull();
  });

  it('refuses a stored file that was changed after its upload', async () => {
    const { result, check, packageDirs } = await upload('c'.repeat(64));
    fs.appendFileSync(path.join(packageDirs.root, 'artifacts', result.packageId, `${result.version}.zip`), 'x');
    expect(caught(() => check())).toMatchObject({ statusCode: 409, body: { code: 'package_file_changed' } });
  });
});
