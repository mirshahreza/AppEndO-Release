import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { assertPublicOssReleaseScope, type PublicOssManifest } from '../assertPublicOssReleaseScope';
import { assertNoForbiddenReleaseArtifacts } from '../ossPublicForbiddenArtifacts';
import { bumpSemver, parseSemver } from '../semver';
import { planVersionBump } from '../versionManifest';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tempDirs.length = 0;
});

function makeOssDir(manifest: PublicOssManifest, zipNames: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-cut-oss-'));
  tempDirs.push(dir);
  fs.writeFileSync(path.join(dir, 'MANIFEST.json'), JSON.stringify(manifest, null, 2), 'utf8');
  const packagesDir = path.join(dir, 'packages');
  fs.mkdirSync(packagesDir, { recursive: true });
  for (const name of zipNames) {
    fs.writeFileSync(path.join(packagesDir, name), 'zip-bytes', 'utf8');
  }
  return dir;
}

describe('semver', () => {
  it('bumps patch minor major', () => {
    expect(bumpSemver('1.2.3', 'patch')).toBe('1.2.4');
    expect(bumpSemver('1.2.3', 'minor')).toBe('1.3.0');
    expect(bumpSemver('1.2.3', 'major')).toBe('2.0.0');
  });

  it('parses valid semver', () => {
    expect(parseSemver('0.3.5')).toEqual({ major: 0, minor: 3, patch: 5 });
  });
});

describe('planVersionBump', () => {
  it('bumps platform but keeps reused package versions', () => {
    const plan = planVersionBump({
      bump: 'patch',
      publishPackageIds: ['private-vertical'],
    });
    expect(plan.after.platform).not.toBe(plan.before.platform);
    expect(plan.after.packages['private-vertical']).toBe(plan.before.packages['private-vertical']);
    expect(plan.after.packages['optional-product']).toBe(plan.before.packages['optional-product']);
  });

  it('bumps only packages listed in buildPackageIds', () => {
    const plan = planVersionBump({
      bump: 'patch',
      publishPackageIds: ['private-vertical'],
      buildPackageIds: ['private-vertical'],
    });
    expect(plan.after.packages['private-vertical']).not.toBe(plan.before.packages['private-vertical']);
    expect(plan.after.packages['optional-product']).toBe(plan.before.packages['optional-product']);
  });
});

describe('assertPublicOssReleaseScope', () => {
  it('accepts a release with no bundled packages', () => {
    const manifest: PublicOssManifest = {
      platformVersion: '0.0.1',
      bundledPackageIds: [],
      packageArtifacts: [],
      createdAt: new Date().toISOString(),
    };
    const dir = makeOssDir(manifest, []);
    expect(() => assertPublicOssReleaseScope(dir)).not.toThrow();
  });

  it('rejects any package zip in public-oss', () => {
    const manifest: PublicOssManifest = {
      platformVersion: '0.0.1',
      bundledPackageIds: [],
      packageArtifacts: [],
      createdAt: new Date().toISOString(),
    };
    const dir = makeOssDir(manifest, ['pack-a-1.0.0.zip']);
    expect(() => assertPublicOssReleaseScope(dir)).toThrow(/forbidden zip/);
  });

  it('rejects private-vertical zip in public-oss', () => {
    const manifest: PublicOssManifest = {
      platformVersion: '0.0.1',
      bundledPackageIds: [],
      packageArtifacts: [],
      createdAt: new Date().toISOString(),
    };
    const dir = makeOssDir(manifest, ['private-vertical-0.3.5.zip']);
    expect(() => assertPublicOssReleaseScope(dir)).toThrow(/forbidden zip/);
  });

  it('rejects forbidden cookie jars anywhere in the tree', () => {
    const manifest: PublicOssManifest = {
      platformVersion: '0.0.1',
      bundledPackageIds: [],
      packageArtifacts: [],
      createdAt: new Date().toISOString(),
    };
    const dir = makeOssDir(manifest, []);
    fs.mkdirSync(path.join(dir, 'source', 'nested'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'source', 'nested', 'tmp-api-talk-cookies.txt'), 'access_token=abc', 'utf8');
    expect(() => assertPublicOssReleaseScope(dir)).toThrow(/forbidden release artifacts/);
  });

  it('rejects files containing session token material', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-cut-forbidden-'));
    tempDirs.push(dir);
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'refresh_token="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.fake"', 'utf8');
    expect(() => assertNoForbiddenReleaseArtifacts(dir)).toThrow(/forbidden release artifacts/);
  });

  it('rejects any bundledPackageIds', () => {
    const manifest: PublicOssManifest = {
      platformVersion: '0.0.1',
      bundledPackageIds: ['pack-a'],
      packageArtifacts: [],
      createdAt: new Date().toISOString(),
    };
    const dir = makeOssDir(manifest, []);
    expect(() => assertPublicOssReleaseScope(dir)).toThrow(/bundledPackageIds/);
  });
});
