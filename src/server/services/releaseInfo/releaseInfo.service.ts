import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PROJECT_STANDARDS } from '../../../config/projectStandards';
import type { ReleaseChangelogPayload, ReleaseInfoPayload } from '../../../shared/api/contracts/releaseInfo/types';
import { parseChangelogMarkdown } from '../../../shared/lib/releaseInfo/parseChangelogMarkdown';
import { readReleaseVersionsFile, resolveRepoRoot } from '../../../shared/lib/releaseInfo/readReleaseVersions';
import { readInstallStateV1 } from '../../domain/package-domain/installStateRepository';
import { legacyVerticalPackageManifestId } from '../../../config/verticalPackageRuntime';

type ReleaseInfoFile = {
  releaseTag: string;
  platformVersion: string;
  verticalProductPackageVersion: string;
  standardsVersion: string;
  buildDateUtc: string;
  commitSha: string;
};

const SENSITIVE_JSON_KEY = /(path|connection|secret|password|dsn|url)$/i;

function installedPackageVersion(packageId: string): string {
  const direct = readInstallStateV1(packageId)?.activeVersion?.trim() ?? '';
  if (direct) {
    return direct;
  }
  if (packageId === 'private-vertical') {
    return readInstallStateV1(legacyVerticalPackageManifestId())?.activeVersion?.trim() ?? '';
  }
  return '';
}

function readGitHeadSha(repoRoot: string): string {
  const child = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' });
  if (child.status !== 0) return '00000000';
  return (child.stdout ?? '').trim();
}

function readReleaseInfoFile(repoRoot: string): ReleaseInfoFile | null {
  const filePath = path.join(repoRoot, 'public', 'release-info.json');
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as ReleaseInfoFile;
    for (const [key, value] of Object.entries(raw)) {
      if (SENSITIVE_JSON_KEY.test(key)) {
        throw new Error(`release-info.json contains disallowed key: ${key}`);
      }
      if (typeof value !== 'string') {
        throw new Error(`release-info.json invalid field: ${key}`);
      }
    }
    return raw;
  } catch {
    return null;
  }
}

function fallbackReleaseInfo(repoRoot: string): ReleaseInfoFile {
  const versions = readReleaseVersionsFile(repoRoot);
  const platformVersion = versions?.platform ?? '0.0.0';
  const fromInstall = installedPackageVersion('private-vertical');
  const packageVersion = fromInstall || versions?.packages?.['private-vertical'] || '';
  return {
    releaseTag: `release/v${platformVersion}`,
    platformVersion,
    verticalProductPackageVersion: packageVersion,
    standardsVersion: PROJECT_STANDARDS.version,
    buildDateUtc: new Date().toISOString(),
    commitSha: readGitHeadSha(repoRoot),
  };
}

function toPayload(file: ReleaseInfoFile, repoRoot: string): ReleaseInfoPayload {
  void repoRoot;
  const fromInstall = installedPackageVersion('private-vertical');
  return {
    success: true,
    releaseTag: file.releaseTag,
    platformVersion: file.platformVersion,
    verticalProductPackageVersion: fromInstall || file.verticalProductPackageVersion,
    standardsVersion: file.standardsVersion,
    buildDateUtc: file.buildDateUtc,
    commitSha: file.commitSha,
    verticalProductUiArtifactDigest: null,
    verticalProductMembersAllLoaderRef: null,
  };
}

export class ReleaseInfoService {
  private readonly repoRoot: string;

  constructor(repoRoot = resolveRepoRoot()) {
    this.repoRoot = repoRoot;
  }

  getReleaseInfo(): ReleaseInfoPayload {
    const file = readReleaseInfoFile(this.repoRoot) ?? fallbackReleaseInfo(this.repoRoot);
    return toPayload(file, this.repoRoot);
  }

  getChangelog(): ReleaseChangelogPayload {
    const changelogPath = path.join(this.repoRoot, 'CHANGELOG.md');
    const sections = fs.existsSync(changelogPath)
      ? parseChangelogMarkdown(fs.readFileSync(changelogPath, 'utf8'))
      : [];
    return { success: true, sections };
  }
}