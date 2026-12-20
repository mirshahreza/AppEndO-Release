import fs from 'node:fs';
import path from 'node:path';
import type { ReleaseCutCloneProfileId } from './releaseCutCloneProfiles';
import { cloneProfileFor } from './releaseCutCloneProfiles';
import { copyFileEnsured, listGitTrackedFiles, normalizeExportedTreeModes } from './artifacts';
import { isOssPrivateVerticalPath } from './ossExcludedModuleStubs';
import {
  materializeCloneProfileInSourceRoot,
  materializeCloneRepoRootGitignore,
} from './materializeCloneProfileArtifacts';
import { assertReleaseCutSourceSnapshotSanitized } from './releaseCutSnapshotSanitize';
import { isOssRuntimeResiduePath } from './ossPublicSnapshotGuard';
import { applyOssSourcePostSanitize, isExcludedOssSourceRel } from './sanitizeOssSourceSnapshot';
import { isVerticalProductExcludedVerticalRel, sanitizeVerticalProductSourceTree } from './verticalProductSourceExclusion';

export const SOURCE_SNAPSHOT_SKIP_DIR_NAMES = new Set([
  'node_modules',
  '.git',
  'dist',
  'coverage',
  'agent-transcripts',
  '.cursor',
  '.claude',
  'terminals',
  'releases',
  'release',
  '.appendo-release-staging',
  '.appendo-private-vertical-staging',
  '.appendo-deploy-staging',
  '.release-cut-runs',
  '.appendo-clone-work',
  // .NET build output embeds the machine path that produced it.
  'obj',
  'bin',
]);

/** private-vertical paths must not appear in public OSS source snapshots */
/** Volatile or machine-local paths — never ship in clone snapshots (mirrors key .gitignore rules). */
export const SOURCE_SNAPSHOT_EXCLUDE_DIR_SEGMENTS = [
  `${path.sep}workspace${path.sep}endo${path.sep}agent-operational-state${path.sep}`,
  `${path.sep}workspace${path.sep}endo${path.sep}agent-runtime-events${path.sep}`,
  `${path.sep}workspace${path.sep}models${path.sep}`,
];

export const OSS_SOURCE_EXCLUDE_SEGMENTS = [
  `${path.sep}src${path.sep}server${path.sep}domain${path.sep}vertical${path.sep}`,
  `${path.sep}src${path.sep}domain${path.sep}vertical${path.sep}`,
  `${path.sep}src${path.sep}features${path.sep}vertical-`,
  `${path.sep}src${path.sep}core${path.sep}packages${path.sep}private-vertical`,
  `${path.sep}src${path.sep}shared${path.sep}packages${path.sep}private-vertical`,
  `${path.sep}src${path.sep}shared${path.sep}packages${path.sep}private-vertical`,
  `${path.sep}scripts${path.sep}private-vertical-pack${path.sep}`,
  `${path.sep}scripts${path.sep}vertical-`,
  `${path.sep}scripts${path.sep}vertical-etl${path.sep}`,
  `${path.sep}scripts${path.sep}release-cut${path.sep}`,
  `${path.sep}runtime${path.sep}package-artifacts${path.sep}private-vertical${path.sep}`,
  `${path.sep}dist${path.sep}release-cut${path.sep}`,
  `${path.sep}plans${path.sep}packages${path.sep}todo${path.sep}private-vertical-package${path.sep}`,
  `${path.sep}docs${path.sep}standards${path.sep}package-private-vertical`,
];

/** Operator-local files that must never ship in a clone snapshot (repo root only). */
export function isExcludedLocalRuntimeFile(relFile: string): boolean {
  const norm = relFile.replace(/\\/g, '/');
  if (!norm.includes('/')) {
    if (norm === 'settings.json' || norm.startsWith('settings.json.')) return true;
    if (norm === '.env' || (norm.startsWith('.env.') && norm !== '.env.example')) return true;
    if (norm.startsWith('tmp-')) return true;
    if (norm === 'eua-usage.jsonl' || norm.startsWith('knip-')) return true;
    if (/^t[0-9]\.png$/i.test(norm) || /^repair-.*\.log$/i.test(norm)) return true;
  }
  const base = path.posix.basename(norm);
  if (base === 'cookies.txt') return true;
  if (base.endsWith('-cookies.txt')) return true;
  if (base.endsWith('.cookies')) return true;
  return false;
}

/**
 * Machine-local package catalog. Shipping these makes a fresh database look
 * like packages are already installed, or blocks a clean zip upload.
 */
export function isExcludedDeployRuntimeResidue(relFile: string): boolean {
  const norm = relFile.replace(/\\/g, '/');
  if (norm === 'packages-storage/index.json') return true;
  if (norm === 'packages-storage/deploy-bootstrap.json') return true;
  if (norm.startsWith('packages-storage/installed/')) return true;
  return false;
}

function isPackageInstallStateDir(absPath: string): boolean {
  const norm = absPath.replace(/\//g, path.sep);
  return norm.endsWith(`${path.sep}packages-storage${path.sep}installed`)
    || norm.includes(`${path.sep}packages-storage${path.sep}installed${path.sep}`);
}

/** feedback-attachments: runtime write + read of operator uploads only — not shipped in snapshots. */
const SOURCE_SNAPSHOT_EXCLUDE_REL_PREFIXES = [
  'workspace/feedback-attachments/',
  'workspace/qa-artifacts/',
  'workspace/ui-visual-pass/',
  'workspace/ui-responsive-pass/',
  'trace-out/',
] as const;

const SOURCE_SNAPSHOT_EXCLUDE_REL_FILES = new Set([
  'stats.html',
  'stats-data.json',
  'trace-out',
]);

/** Heavy dev-only trees and server sourcemaps must not ship in clone snapshots. */
export function isExcludedSnapshotRelPath(relFile: string): boolean {
  const norm = relFile.replace(/\\/g, '/');
  const lower = norm.toLowerCase();
  if (SOURCE_SNAPSHOT_EXCLUDE_REL_FILES.has(norm) || SOURCE_SNAPSHOT_EXCLUDE_REL_FILES.has(lower)) {
    return true;
  }
  if (SOURCE_SNAPSHOT_EXCLUDE_REL_PREFIXES.some((prefix) => {
    const p = prefix.endsWith('/') ? prefix : `${prefix}/`;
    return lower === prefix.toLowerCase() || lower.startsWith(p.toLowerCase());
  })) {
    return true;
  }
  if (/^dist\/server[^/]*\.map$/i.test(norm)) return true;
  return false;
}

export function isExcludedSnapshotBlob(relFile: string): boolean {
  if (isExcludedLocalRuntimeFile(relFile)) return true;
  if (isExcludedDeployRuntimeResidue(relFile)) return true;
  if (isExcludedSnapshotRelPath(relFile)) return true;
  const norm = relFile.replace(/\\/g, '/').toLowerCase();
  if (norm.endsWith('.onnx')) return true;
  return false;
}

function trackedPathSkipped(
  rel: string,
  options: {
    mode: 'oss' | 'full';
    repoRoot: string;
    profileExtraSegments: string[];
  },
): boolean {
  const abs = path.join(options.repoRoot, rel);
  const norm = abs.replace(/\//g, path.sep);
  if (shouldSkipDirectoryEntry({
    mode: options.mode,
    absPath: abs,
    repoRoot: options.repoRoot,
    profileExtraSegments: options.profileExtraSegments,
  })) {
    return true;
  }
  const parts = rel.split('/');
  if (parts.some((part) => SOURCE_SNAPSHOT_SKIP_DIR_NAMES.has(part))) return true;
  return false;
}

function shouldExcludeOssSourcePath(absPath: string): boolean {
  const norm = absPath.replace(/\//g, path.sep);
  if (norm.includes(`${path.sep}private-vertical-`) && norm.endsWith('.zip')) return true;
  return OSS_SOURCE_EXCLUDE_SEGMENTS.some((seg) => norm.includes(seg));
}

function ossPathSegmentForbidden(absPath: string): boolean {
  return isOssPrivateVerticalPath(absPath);
}

function shouldSkipDirectoryEntry(options: {
  mode: 'oss' | 'full';
  absPath: string;
  repoRoot: string;
  profileExtraSegments: string[];
}): boolean {
  const norm = options.absPath.replace(/\//g, path.sep);
  const rel = path.relative(options.repoRoot, options.absPath);
  if (SOURCE_SNAPSHOT_EXCLUDE_DIR_SEGMENTS.some((seg) => norm.includes(seg))) return true;
  if (isPackageInstallStateDir(norm)) return true;
  if (options.mode === 'oss' && rel && isOssRuntimeResiduePath(rel)) return true;
  if (options.mode === 'oss' && shouldExcludeOssSourcePath(norm)) return true;
  if (options.mode === 'oss' && ossPathSegmentForbidden(norm)) return true;
  return options.profileExtraSegments.some((seg) => norm.includes(seg));
}

export type CopySourceSnapshotOptions = {
  repoRoot: string;
  destRoot: string;
  mode: 'oss' | 'full';
  cloneProfileId: ReleaseCutCloneProfileId;
  sourceReadmeLines: string[];
};

export function copyReleaseCutSourceSnapshot(options: CopySourceSnapshotOptions): void {
  const { repoRoot, destRoot, mode, cloneProfileId, sourceReadmeLines } = options;
  const profile = cloneProfileFor(cloneProfileId);
  const sourceRoot = path.join(destRoot, 'source');
  fs.mkdirSync(sourceRoot, { recursive: true });

  const profileExtraSegments = profile.sourcePathExcludeSegments ?? [];

  for (const rel of listGitTrackedFiles(repoRoot)) {
    if (!rel || trackedPathSkipped(rel, { mode, repoRoot, profileExtraSegments })) continue;
    if (isExcludedSnapshotBlob(rel)) continue;
    if (mode === 'oss' && isExcludedOssSourceRel(rel)) continue;
    if (cloneProfileId === 'private-vertical' && isVerticalProductExcludedVerticalRel(rel)) continue;
    const full = path.join(repoRoot, rel);
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) continue;
    copyFileEnsured(full, path.join(sourceRoot, rel));
  }

  const readmeName = mode === 'oss' ? 'PUBLIC_SOURCE_README.txt' : 'DEPLOY_SOURCE_README.txt';
  fs.writeFileSync(path.join(sourceRoot, readmeName), `${sourceReadmeLines.join('\n')}\n`, 'utf8');

  materializeCloneProfileInSourceRoot(sourceRoot, cloneProfileId);
  materializeCloneRepoRootGitignore(destRoot);
  if (mode === 'oss') {
    applyOssSourcePostSanitize(sourceRoot, repoRoot);
  }
  if (cloneProfileId === 'private-vertical') {
    sanitizeVerticalProductSourceTree(sourceRoot);
  }
  assertReleaseCutSourceSnapshotSanitized(sourceRoot);
  normalizeExportedTreeModes(destRoot);
}
