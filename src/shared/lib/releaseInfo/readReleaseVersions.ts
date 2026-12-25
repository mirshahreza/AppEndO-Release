import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RELEASE_INFO_MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));

type ReleaseVersionsFile = {
  platform: string;
  packages: Record<string, string>;
};

export function resolveRepoRoot(cwd = process.cwd()): string {
  return cwd;
}

/** Walk parents from startDir until the AppEndO root package.json (name appendo) is found. */
export function resolveAppRepoRoot(startDir = RELEASE_INFO_MODULE_DIR): string {
  let dir = path.resolve(startDir);
  for (let depth = 0; depth < 32; depth += 1) {
    const pkgPath = path.join(dir, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { name?: string };
        if (parsed.name === 'appendo') {
          return dir;
        }
      } catch {
        // ignore invalid package.json
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return path.resolve(startDir);
}

export function resolveAppRepoRootFromCwd(cwd = process.cwd()): string {
  return resolveAppRepoRoot(cwd);
}

function readPackageJsonPlatformVersion(repoRoot: string): string | null {
  const pkgPath = path.join(repoRoot, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    return null;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
    const version = String(parsed.version ?? '').trim();
    return version || null;
  } catch {
    return null;
  }
}

function readReleaseInfoPlatformVersion(repoRoot: string): string | null {
  const filePath = path.join(repoRoot, 'public', 'release-info.json');
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as { platformVersion?: string };
    const version = String(raw.platformVersion ?? '').trim();
    return version || null;
  } catch {
    return null;
  }
}

/**
 * The installed @appendo/platform tarball the server runs from: the folder of the package.json named
 * @appendo/platform above the running server bundle (dist/server.cjs). Null when running from a checkout.
 */
export function findInstalledPlatformPackage(entryScript = process.argv[1]): { dir: string; version: string } | null {
  if (!entryScript) return null;
  let dir = path.dirname(path.resolve(entryScript));
  for (let depth = 0; depth < 4; depth += 1) {
    const pkgPath = path.join(dir, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { name?: string; version?: string };
        const version = String(parsed.version ?? '').trim();
        if (parsed.name === '@appendo/platform' && version) return { dir, version };
      } catch {
        return null;
      }
      return null;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

export function readInstalledPlatformPackageVersion(entryScript = process.argv[1]): string | null {
  return findInstalledPlatformPackage(entryScript)?.version ?? null;
}

/** Running platform semver for package install gates (independent of process.chdir for storage tests). */
export function resolvePlatformVersion(): string {
  // A platform started from the @appendo/platform tarball is that package's version (#111).
  const fromInstalledPackage = readInstalledPlatformPackageVersion();
  if (fromInstalledPackage) {
    return fromInstalledPackage;
  }
  const repoRoot = resolveAppRepoRoot();
  const fromReleaseCut = readReleaseVersionsFile(repoRoot)?.platform?.trim();
  if (fromReleaseCut) {
    return fromReleaseCut;
  }
  const fromReleaseInfo = readReleaseInfoPlatformVersion(repoRoot);
  if (fromReleaseInfo) {
    return fromReleaseInfo;
  }
  const fromPackageJson = readPackageJsonPlatformVersion(repoRoot);
  if (fromPackageJson) {
    return fromPackageJson;
  }
  return '0.0.0';
}

export function readReleaseVersionsFile(repoRoot: string): ReleaseVersionsFile | null {
  const filePath = path.join(repoRoot, 'scripts', 'release-cut', 'releaseCutVersions.json');
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as ReleaseVersionsFile;
    if (typeof raw.platform !== 'string') return null;
    return raw;
  } catch {
    return null;
  }
}