import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bumpSemver, type SemverBump } from './semver';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MANIFEST_PATH = path.join(REPO_ROOT, 'scripts/release-cut/releaseCutVersions.json');

export type ReleaseCutVersionsFile = {
  platform: string;
  packages: Record<string, string>;
  publicOssPackageIds: string[];
  defaultPublishPackageIds: string[];
};

export function releaseCutRepoRoot(): string {
  return REPO_ROOT;
}

export function releaseCutVersionsPath(): string {
  return MANIFEST_PATH;
}

export function readReleaseCutVersions(): ReleaseCutVersionsFile {
  const raw = fs.readFileSync(MANIFEST_PATH, 'utf8');
  return JSON.parse(raw) as ReleaseCutVersionsFile;
}

export function writeReleaseCutVersions(data: ReleaseCutVersionsFile): void {
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

export type VersionBumpPlan = {
  before: ReleaseCutVersionsFile;
  after: ReleaseCutVersionsFile;
  bump: SemverBump;
};

export function planVersionBump(options: {
  bump: SemverBump;
  publishPackageIds: string[];
  bumpPlatform?: boolean;
  /**
   * Only these package ids are version-bumped (the --build-packages set).
   * Reused packages keep their current version so the existing zip still matches.
   * Default: bump no package versions.
   */
  buildPackageIds?: readonly string[];
}): VersionBumpPlan {
  const before = readReleaseCutVersions();
  const after: ReleaseCutVersionsFile = structuredClone(before);
  const publishIds = new Set(options.publishPackageIds);
  for (const packageId of publishIds) {
    if (!before.packages[packageId]) {
      throw new Error(`Unknown packageId in bump plan: ${packageId}`);
    }
  }

  if (options.bumpPlatform !== false) {
    after.platform = bumpSemver(before.platform, options.bump);
  }

  for (const packageId of new Set(options.buildPackageIds ?? [])) {
    const current = before.packages[packageId];
    if (!current) {
      throw new Error(`Unknown packageId in bump plan: ${packageId}`);
    }
    after.packages[packageId] = bumpSemver(current, options.bump);
  }

  return { before, after, bump: options.bump };
}

function replaceConstVersion(filePath: string, constName: string, version: string): void {
  const abs = path.join(REPO_ROOT, filePath);
  let text = fs.readFileSync(abs, 'utf8');
  const re = new RegExp(
    `(export\\s+const\\s+${constName}\\s*=\\s*['"\`])([^'"\`]+)(['"\`];)`,
  );
  if (!re.test(text)) {
    throw new Error(`Could not find ${constName} in ${filePath}`);
  }
  text = text.replace(re, `$1${version}$3`);
  fs.writeFileSync(abs, text, 'utf8');
}

function syncPackageJsonPlatformVersion(version: string): void {
  const pkgPath = path.join(REPO_ROOT, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
  pkg.version = version;
  fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
}

/** Writes canonical manifest and syncs tracked version constants in the repo. */
export function applyReleaseCutVersions(data: ReleaseCutVersionsFile): void {
  writeReleaseCutVersions(data);
  syncPackageJsonPlatformVersion(data.platform);
  if (fs.existsSync(path.join(REPO_ROOT, 'src/core/packages/verticalProductPackage.ts'))) {
    replaceConstVersion('src/core/packages/verticalProductPackage.ts', 'VERTICAL_PRODUCT_PACKAGE_VERSION', data.packages['private-vertical'] ?? '');
  }
}

/** Annotated tag on the private monorepo after release cut (`release/vX.Y.Z`). */
export function privateMonorepoReleaseTagName(platformVersion: string): string {
  return `release/v${platformVersion}`;
}

/** Annotated tag on the public AppEndO-Release repository (`vX.Y.Z`). */
export function publicOssReleaseTagName(platformVersion: string): string {
  return `v${platformVersion}`;
}

/** @deprecated Use {@link privateMonorepoReleaseTagName}. */
export function platformReleaseTagName(platformVersion: string): string {
  return privateMonorepoReleaseTagName(platformVersion);
}

/**
 * Tags present on github.com/mirshahreza/AppEndO-Release (newest first).
 * Update after each public push for CHANGELOG compare links.
 */
export const PUBLISHED_PUBLIC_OSS_RELEASE_TAGS = [
  'v0.0.12',
  'v0.0.10',
  'v0.0.9',
  'v0.0.5',
  'v0.0.4',
  'v0.0.3',
  'v0.0.2',
  'v0.0.1',
] as const;

export function changelogCompareUrlForVersion(
  version: string,
  publishedTags: readonly string[] = PUBLISHED_PUBLIC_OSS_RELEASE_TAGS,
): string | null {
  const newTag = publicOssReleaseTagName(version);
  const ordered = [...publishedTags];
  const idx = ordered.indexOf(newTag);
  if (idx < 0) return null;
  const older = ordered[idx + 1];
  if (!older) {
    return `https://github.com/mirshahreza/AppEndO-Release/releases/tag/${newTag}`;
  }
  return `https://github.com/mirshahreza/AppEndO-Release/compare/${older}...${newTag}`;
}
