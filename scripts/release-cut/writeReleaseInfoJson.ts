import fs from 'node:fs';
import path from 'node:path';
import { IS_APPENDO_PLATFORM_REPO } from '../../src/config/appEndoPlatformRepo';
import { privateMonorepoReleaseTagName, type ReleaseCutVersionsFile } from './versionManifest';

export type ReleaseInfoFile = {
  releaseTag: string;
  platformVersion: string;
  verticalProductPackageVersion: string;
  standardsVersion: string;
  buildDateUtc: string;
  commitSha: string;
};

function readStandardsVersion(repoRoot: string): string {
  const filePath = path.join(repoRoot, 'src/config/projectStandards.ts');
  const source = fs.readFileSync(filePath, 'utf8');
  const match = /version:\s*'([^']+)'/.exec(source);
  return match?.[1] ?? 'unknown';
}

function readVersionsForRepo(repoRoot: string): ReleaseCutVersionsFile {
  const filePath = path.join(repoRoot, 'scripts', 'release-cut', 'releaseCutVersions.json');
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as ReleaseCutVersionsFile;
}

export function buildReleaseInfoFile(repoRoot: string, commitSha: string, buildDateUtc: string): ReleaseInfoFile {
  const versions = readVersionsForRepo(repoRoot);
  const platformVersion = versions.platform;
  const productBase = versions.packages['private-vertical'] ?? '0.0.0';
  const verticalProductPackageVersion = IS_APPENDO_PLATFORM_REPO ? '' : productBase;
  return {
    releaseTag: privateMonorepoReleaseTagName(platformVersion),
    platformVersion,
    verticalProductPackageVersion,
    standardsVersion: readStandardsVersion(repoRoot),
    buildDateUtc,
    commitSha,
  };
}

export function writeReleaseInfoJson(repoRoot: string, commitSha: string, buildDateUtc = new Date().toISOString()): string {
  const payload = buildReleaseInfoFile(repoRoot, commitSha, buildDateUtc);
  const relPath = path.join('public', 'release-info.json');
  const absPath = path.join(repoRoot, relPath);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return relPath;
}