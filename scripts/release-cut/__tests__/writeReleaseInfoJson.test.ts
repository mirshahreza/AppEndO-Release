import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { IS_APPENDO_PLATFORM_REPO } from '../../../src/config/appEndoPlatformRepo';
import { buildReleaseInfoFile, writeReleaseInfoJson } from '../writeReleaseInfoJson';

const tempRoots: string[] = [];

afterEach(() => {
  for (const root of tempRoots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function miniRepo(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-release-info-'));
  tempRoots.push(root);
  fs.mkdirSync(path.join(root, 'scripts', 'release-cut'), { recursive: true });
  fs.mkdirSync(path.join(root, 'src', 'config'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'scripts', 'release-cut', 'releaseCutVersions.json'),
    JSON.stringify({ platform: '0.0.3', packages: { 'private-vertical': '0.3.9' } }, null, 2),
  );
  fs.writeFileSync(
    path.join(root, 'src', 'config', 'projectStandards.ts'),
    "export const PROJECT_STANDARDS = { version: '1.2.3' };\n",
  );
  return root;
}

describe('writeReleaseInfoJson', () => {
  it('builds sanitized release info without paths', () => {
    const root = miniRepo();
    const info = buildReleaseInfoFile(root, 'abc1234567890', '2026-01-01T00:00:00.000Z');
    expect(info.releaseTag).toBe('release/v0.0.3');
    expect(info.verticalProductPackageVersion).toBe(IS_APPENDO_PLATFORM_REPO ? '' : '0.3.9');
    expect(info.standardsVersion).toBe('1.2.3');
    expect(info.commitSha).toBe('abc1234567890');
    expect(JSON.stringify(info)).not.toMatch(/path|connection|dsn/i);
  });

  it.skipIf(IS_APPENDO_PLATFORM_REPO)('stamps the private-vertical content hash when package sources exist', () => {
    const root = miniRepo();
    fs.mkdirSync(path.join(root, 'src', 'domain', 'vertical'), { recursive: true });
    fs.writeFileSync(path.join(root, 'src', 'domain', 'vertical', 'marker.ts'), 'export const marker = 1;\n');
    const info = buildReleaseInfoFile(root, 'abc1234567890', '2026-01-01T00:00:00.000Z');
    expect(info.verticalProductPackageVersion).toMatch(/^0\.3\.9\+[0-9a-f]{12}$/);
  });

  it('writes public/release-info.json', () => {
    const root = miniRepo();
    const rel = writeReleaseInfoJson(root, 'deadbeef', '2026-01-02T00:00:00.000Z');
    expect(rel).toBe(path.join('public', 'release-info.json'));
    const parsed = JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
    expect(parsed.platformVersion).toBe('0.0.3');
  });
});