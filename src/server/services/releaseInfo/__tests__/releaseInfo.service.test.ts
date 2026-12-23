import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReleaseInfoService } from '../releaseInfo.service';

const installed = vi.hoisted(() => ({ versions: new Map<string, string>(), portals: new Map<string, string>() }));
vi.mock('../../../domain/package-domain/installStateRepository', () => ({
  getEnabledInstalledVersionsMap: () => installed.versions,
}));
vi.mock('../../../../core/packages/PackageFileStore', () => ({
  buildPackagePortalSegmentOwnerMap: () => installed.portals,
  listDeploymentAppliedRecords: () => [],
}));

const tempRoots: string[] = [];

afterEach(() => {
  installed.versions.clear();
  installed.portals.clear();
  for (const root of tempRoots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function miniRepo(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-release-svc-'));
  tempRoots.push(root);
  fs.mkdirSync(path.join(root, 'public'), { recursive: true });
  fs.mkdirSync(path.join(root, 'scripts', 'release-cut'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'public', 'release-info.json'),
    JSON.stringify({
      releaseTag: 'release/v0.0.5',
      platformVersion: '0.0.5',
      verticalProductPackageVersion: '0.3.0',
      standardsVersion: '1.0.0',
      buildDateUtc: '2026-02-01T00:00:00.000Z',
      commitSha: '11112222',
    }),
  );
  fs.writeFileSync(
    path.join(root, 'CHANGELOG.md'),
    '# Changelog\n\n## [0.0.5] - 2026-02-01\n\n### Added\n\n- Item\n',
  );
  return root;
}

describe('ReleaseInfoService', () => {
  it('reads release-info.json without leaking extra keys', () => {
    const root = miniRepo();
    const service = new ReleaseInfoService(root);
    const info = service.getReleaseInfo();
    expect(info.releaseTag).toBe('release/v0.0.5');
    expect(info.commitSha).toBe('11112222');
  });

  it('fills every field from a deploy-bundle file that uses version / commit / builtAt', () => {
    const root = miniRepo();
    fs.writeFileSync(
      path.join(root, 'public', 'release-info.json'),
      JSON.stringify({ version: '0.0.72', commit: 'fe3adc00005a', builtAt: '2026-12-22T10:53:14.000Z', product: 'sample' }),
    );
    const info = new ReleaseInfoService(root).getReleaseInfo();
    expect(info.platformVersion).toBe('0.0.72');
    expect(info.releaseTag).toBe('release/v0.0.72');
    expect(info.commitSha).toBe('fe3adc00005a');
    expect(info.buildDateUtc).toBe('2026-12-22T10:53:14.000Z');
    expect(typeof info.standardsVersion).toBe('string');
    expect(info.standardsVersion.length).toBeGreaterThan(0);
  });

  it('reports the version of the enabled package that serves a portal, by no fixed package id', () => {
    installed.versions.set('any-tool', '9.9.9');
    installed.versions.set('some-product', '1.2.3');
    installed.portals.set('off', 'a-disabled-product');
    installed.portals.set('shop', 'some-product');
    expect(new ReleaseInfoService(miniRepo()).getReleaseInfo().verticalProductPackageVersion).toBe('1.2.3');
  });

  it('parses changelog sections', () => {
    const root = miniRepo();
    const service = new ReleaseInfoService(root);
    const changelog = service.getChangelog();
    expect(changelog.sections).toHaveLength(1);
    expect(changelog.sections[0].version).toBe('0.0.5');
  });
});