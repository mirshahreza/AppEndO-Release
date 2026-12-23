import fs from 'fs';
import path from 'path';
import { IS_APPENDO_PLATFORM_REPO } from '../../../config/appEndoPlatformRepo';
import { builderAreaForPath, builderAreaRefusal } from '../../../server/services/settings/builderAreaGate';
import { getRepoRoot, isDeniedPath, matchGlobPattern, normalizeRelativePath } from './pathAllowlist';

const PLATFORM_ALLOWED_ENDO_PACKAGE_IDS = new Set([
  'git',
  'crm',
  'demo',
]);

/**
 * #201 hard rule — EndO must never be able to modify the platform core.
 *
 * Writable areas (everything else is platform core and is refused):
 * - package-owned code: `packages/<id>/**` plus the `sources` globs of each package manifest
 *   (`packages/<id>/package.appendo.json`); a new package is created under `packages/<new-id>/`;
 * - product files: `products/**`;
 * - runtime app content: `workspace/server-functions/**`, `workspace/designer/**`.
 * Plans are GitHub issues (AGENTS.md rule 16), so no plan folder is writable.
 *
 * The CORE paths below win over any package manifest, so a manifest that claims a core path
 * (for example by an edited `sources` list) can never open the core to the agent.
 * This module is the single guard used by draft_file_patch, the proposal validator and the
 * apply service.
 */

const CORE_PREFIXES = [
  'src/core/',
  'src/config/',
  'src/boot/',
  'src/app/',
  'src/server/services/',
  'src/server/http/',
  'src/server/setup/',
  'src/server/routes/',
  'src/server/controllers/',
  'src/server/config/',
  'src/server/utils/',
  'src/components/',
  'src/shared/api/',
  'src/shared/packages/',
  'scripts/ci/',
  'scripts/deploy/',
  'scripts/release-cut/',
  'tools/',
  'changes/',
  'runtime/',
  'environments/',
  '.github/',
  '.cursor/',
  '.specify/',
  'docs/standards/',
] as const;

const NON_PACKAGE_WRITABLE_PREFIXES = [
  'products/',
  'workspace/server-functions/',
  'workspace/designer/',
] as const;

const PACKAGES_ROOT = 'packages/';
export const PACKAGE_MANIFEST_FILE = 'package.appendo.json';
const PACKAGE_ID_PATTERN = /^[a-z][a-z0-9-]{1,63}$/;

export type EndoPackageScope = {
  id: string;
  version: string;
  manifestPath: string;
  globs: string[];
};

export type EndoWriteTarget =
  | { ok: true; area: 'package'; packageId: string; isManifest: boolean }
  | { ok: true; area: 'products' | 'workspace' }
  | { ok: false; reason: 'core' | 'denied' | 'invalid'; error: string };

let cachedScopes: { root: string; scopes: EndoPackageScope[] } | null = null;

/** Test hook — forget cached manifests. */
export const resetEndoPackageScopeCache = (): void => {
  cachedScopes = null;
};

export const listEndoPackageScopes = (): EndoPackageScope[] => {
  const root = path.resolve(getRepoRoot());
  if (cachedScopes?.root === root) return cachedScopes.scopes;
  const scopes: EndoPackageScope[] = [];
  const packagesDir = path.join(root, PACKAGES_ROOT);
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(packagesDir, { withFileTypes: true });
  } catch {
    entries = [];
  }
  entries.filter((entry) => entry.isDirectory()).forEach((entry) => {
    const manifestPath = `${PACKAGES_ROOT}${entry.name}/${PACKAGE_MANIFEST_FILE}`;
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(root, manifestPath), 'utf8')) as {
        id?: unknown;
        version?: unknown;
        sources?: unknown;
      };
      const sources = Array.isArray(manifest.sources)
        ? manifest.sources.filter((item): item is string => typeof item === 'string')
        : [];
      scopes.push({
        id: entry.name,
        version: typeof manifest.version === 'string' ? manifest.version : '0.0.0',
        manifestPath,
        globs: [`${PACKAGES_ROOT}${entry.name}/**`, ...sources.map((glob) => normalizeRelativePath(glob))],
      });
    } catch {
      // A folder without a readable manifest still owns packages/<id>/** (new package in progress).
      scopes.push({ id: entry.name, version: '0.0.0', manifestPath, globs: [`${PACKAGES_ROOT}${entry.name}/**`] });
    }
  });
  cachedScopes = { root, scopes };
  return scopes;
};

export const isPlatformCorePath = (relativePath: string): boolean => {
  const normalized = normalizeRelativePath(relativePath);
  if (!normalized.includes('/')) return true; // root files: package.json, tsconfig, AGENTS.md, ...
  return CORE_PREFIXES.some((prefix) => normalized.startsWith(prefix));
};

/** Decide whether EndO may write `relativePath`. Default is deny (platform core). */
export const resolveEndoWriteTarget = (input: string): EndoWriteTarget => {
  const relativePath = normalizeRelativePath(input);
  if (!relativePath || path.isAbsolute(relativePath) || /^[a-zA-Z]:/.test(relativePath)
    || relativePath.split('/').some((segment) => segment === '..' || segment === '')) {
    return { ok: false, reason: 'invalid', error: `Invalid path "${input}".` };
  }
  if (isDeniedPath(relativePath)) {
    return { ok: false, reason: 'denied', error: `Path "${relativePath}" is denied (secrets/settings).` };
  }
  if (isPlatformCorePath(relativePath)) {
    return {
      ok: false,
      reason: 'core',
      error: `Path "${relativePath}" is platform core. EndO can only change packages, products and workspace app content.`,
    };
  }

  const areaRefusal = builderAreaRefusal(builderAreaForPath(relativePath));
  if (areaRefusal) {
    return { ok: false, reason: 'denied', error: areaRefusal };
  }

  if (relativePath.startsWith(PACKAGES_ROOT)) {
    const packageId = relativePath.slice(PACKAGES_ROOT.length).split('/')[0] ?? '';
    if (!PACKAGE_ID_PATTERN.test(packageId) || relativePath === `${PACKAGES_ROOT}${packageId}`) {
      return { ok: false, reason: 'invalid', error: `Invalid package path "${relativePath}".` };
    }
    if (IS_APPENDO_PLATFORM_REPO && !PLATFORM_ALLOWED_ENDO_PACKAGE_IDS.has(packageId)) {
      return {
        ok: false,
        reason: 'denied',
        error: `Package "${packageId}" is not shipped from AppEndO-Platform.`,
      };
    }
    return {
      ok: true,
      area: 'package',
      packageId,
      isManifest: relativePath === `${PACKAGES_ROOT}${packageId}/${PACKAGE_MANIFEST_FILE}`,
    };
  }

  const owner = listEndoPackageScopes().find((scope) => (
    scope.globs.some((glob) => matchGlobPattern(glob, relativePath))
  ));
  if (owner) {
    return { ok: true, area: 'package', packageId: owner.id, isManifest: false };
  }

  if (relativePath.startsWith('products/')) return { ok: true, area: 'products' };
  if (relativePath.startsWith('workspace/')
    && NON_PACKAGE_WRITABLE_PREFIXES.some((prefix) => relativePath.startsWith(prefix))) {
    return { ok: true, area: 'workspace' };
  }

  return {
    ok: false,
    reason: 'core',
    error: `Path "${relativePath}" is platform core (not owned by any package). EndO can only change packages, products and workspace app content.`,
  };
};

/** `1.2.3` → `1.2.4` (pre-release/build suffixes dropped). */
export const bumpPatchVersion = (version: string): string => {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version.trim());
  if (!match) return '0.0.1';
  return `${match[1]}.${match[2]}.${Number(match[3]) + 1}`;
};

export const compareVersions = (left: string, right: string): number => {
  const parse = (value: string) => (/^(\d+)\.(\d+)\.(\d+)/.exec(value.trim()) ?? [])
    .slice(1).map((part) => Number(part));
  const a = parse(left);
  const b = parse(right);
  for (let index = 0; index < 3; index += 1) {
    const diff = (a[index] ?? 0) - (b[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
};

export const readManifestVersionFromContent = (content: string): string | null => {
  try {
    const parsed = JSON.parse(content) as { version?: unknown };
    return typeof parsed.version === 'string' ? parsed.version : null;
  } catch {
    return null;
  }
};
