import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
// Built into the server: a product slot has neither this file nor the @appendo/platform package beside it.
import releaseCutVersions from '../../../../scripts/release-cut/releaseCutVersions.json';
import { PROJECT_STANDARDS } from '../../../config/projectStandards';
import type { ReleaseChangelogPayload, ReleaseInfoDetails, ReleaseInfoPayload } from '../../../shared/api/contracts/releaseInfo/types';
import { parseChangelogMarkdown } from '../../../shared/lib/releaseInfo/parseChangelogMarkdown';
import { findInstalledPlatformPackage, readReleaseVersionsFile, resolveRepoRoot } from '../../../shared/lib/releaseInfo/readReleaseVersions';
import { buildPackageDisplayNameMap, buildPackagePortalSegmentOwnerMap, listDeploymentAppliedRecords, resolvePackageDisplayName } from '../../../core/packages/PackageFileStore';
import { isVerticalAppDeploymentApplied } from '../../../shared/api/contracts/package-manifest/deploymentApplied';
import { getEnabledInstalledVersionsMap, getInstalledVersionsMap } from '../../domain/package-domain/installStateRepository';

type ReleaseInfoFile = {
  releaseTag: string;
  platformVersion: string;
  verticalProductPackageVersion: string;
  standardsVersion: string;
  buildDateUtc: string;
  commitSha: string;
};

const SENSITIVE_JSON_KEY = /(path|connection|secret|password|dsn|url)$/i;

/** Version of the enabled package that serves a product portal, whatever its id (first by id when several do). */
function installedProductPackageVersion(): string {
  const enabled = getEnabledInstalledVersionsMap();
  const portalOwners = [
    ...listDeploymentAppliedRecords().filter(isVerticalAppDeploymentApplied).map((record) => record.packageId),
    ...buildPackagePortalSegmentOwnerMap().values(),
  ].sort();
  const owner = portalOwners.find((packageId) => enabled.has(packageId));
  return owner ? enabled.get(owner)!.trim() : '';
}

function readGitHeadSha(repoRoot: string): string {
  const child = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' });
  if (child.status !== 0) return '00000000';
  return (child.stdout ?? '').trim();
}

/**
 * Every field of the payload is a string, whatever the file holds. Hand-built deploy bundles
 * wrote `version` / `commit` / `builtAt` instead of the names below; the About dialog then got
 * `undefined` fields and crashed. Those names are accepted, and anything still missing is filled.
 */
function normalizeReleaseInfoFile(raw: Record<string, string>): ReleaseInfoFile {
  const pick = (...keys: string[]): string => {
    for (const key of keys) {
      const value = raw[key]?.trim();
      if (value) return value;
    }
    return '';
  };
  const platformVersion = pick('platformVersion', 'version') || '0.0.0';
  return {
    releaseTag: pick('releaseTag') || `release/v${platformVersion}`,
    platformVersion,
    verticalProductPackageVersion: pick('verticalProductPackageVersion'),
    standardsVersion: pick('standardsVersion') || PROJECT_STANDARDS.version,
    buildDateUtc: pick('buildDateUtc', 'builtAt'),
    commitSha: pick('commitSha', 'commit') || '00000000',
  };
}

function readReleaseInfoFile(filePath: string): ReleaseInfoFile | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
    for (const [key, value] of Object.entries(raw)) {
      if (SENSITIVE_JSON_KEY.test(key)) {
        throw new Error(`release-info.json contains disallowed key: ${key}`);
      }
      if (typeof value !== 'string') {
        throw new Error(`release-info.json invalid field: ${key}`);
      }
    }
    return normalizeReleaseInfoFile(raw as Record<string, string>);
  } catch {
    return null;
  }
}

/** A platform started from the @appendo/platform tarball has no public/ folder: its build is described in dist/. */
function readInstalledPlatformReleaseInfo(): ReleaseInfoFile | null {
  const installed = findInstalledPlatformPackage();
  if (!installed) return null;
  const file = readReleaseInfoFile(path.join(installed.dir, 'dist', 'release-info.json'));
  return file?.platformVersion === installed.version
    ? file
    : normalizeReleaseInfoFile({ platformVersion: installed.version });
}

function fallbackReleaseInfo(repoRoot: string): ReleaseInfoFile {
  const versions = readReleaseVersionsFile(repoRoot);
  const platformVersion = versions?.platform ?? '0.0.0';
  const fromInstall = installedProductPackageVersion();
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

function toPayload(file: ReleaseInfoFile, repoRoot: string): Omit<ReleaseInfoPayload, 'details'> {
  void repoRoot;
  const fromInstall = installedProductPackageVersion();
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

  getReleaseInfo(): Omit<ReleaseInfoPayload, 'details'> {
    const file = readReleaseInfoFile(path.join(this.repoRoot, 'public', 'release-info.json'))
      ?? readInstalledPlatformReleaseInfo()
      ?? fallbackReleaseInfo(this.repoRoot);
    return toPayload(file, this.repoRoot);
  }

  /** Never reads release-info.json: a product deploy may write its own install number there. */
  getDetails(): ReleaseInfoDetails {
    const names = buildPackageDisplayNameMap();
    return {
      runningPlatformVersion: findInstalledPlatformPackage()?.version
        ?? (releaseCutVersions.platform || null),
      packages: [...getInstalledVersionsMap()]
        .map(([id, version]) => ({ id, name: resolvePackageDisplayName(id, names), version }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  getChangelog(): ReleaseChangelogPayload {
    const changelogPath = path.join(this.repoRoot, 'CHANGELOG.md');
    const sections = fs.existsSync(changelogPath)
      ? parseChangelogMarkdown(fs.readFileSync(changelogPath, 'utf8'))
      : [];
    return { success: true, sections };
  }
}