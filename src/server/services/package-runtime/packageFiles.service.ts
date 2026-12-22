import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import { packageDirs, readPackageIndex } from '../../../core/packages/PackageFileStore';

/**
 * A package version's files, read from its runtime folder `runtimes/<id>/<version>`.
 *
 * The zip in `artifacts/` is only the install medium: install extracts it whole into the runtime
 * folder, and every server runtime (server modules, culture, Data APIs, query surfaces, record
 * policies, workflows, DB scripts, install hooks) reads from that folder. A deploy may therefore ship
 * the runtime folder without the zip (copy-only deploys do), and the package still runs.
 *
 * An older install whose runtime folder holds only the UI entries is completed from the zip the
 * first time its files are opened.
 */

/** Written into the runtime folder after a full extraction: the zip's size and mtime. */
const FULL_EXTRACT_MARKER = '.appendo-package';

export type PackageFiles = {
  /** The runtime folder on disk. */
  root: string;
  /** Every file's path inside the package, `/`-separated (the marker left out). */
  list: () => string[];
  readBuffer: (entryPath: string) => Buffer | null;
  readText: (entryPath: string) => string | null;
  /** Parsed JSON, or null when the file is missing or is not valid JSON. */
  readJson: (entryPath: string) => unknown;
};

export function normalizePackageEntryPath(entryPath: string): string {
  return entryPath.trim().replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '');
}

function isSafeEntry(normalized: string): boolean {
  if (!normalized || path.posix.isAbsolute(normalized)) return false;
  return !normalized.split('/').includes('..');
}

export function packageRuntimeRoot(packageId: string, version: string, runtimesRoot = packageDirs.runtimes): string {
  return path.join(runtimesRoot, packageId, version);
}

/** The installed zip of a package version, when the index names one that exists on disk. */
export function packageArtifactPath(packageId: string, version: string): string | null {
  const entry = readPackageIndex().packages.find((pkg) => pkg.packageId === packageId);
  const rel = entry?.versions.find((item) => item.version === version)?.artifactPath?.trim();
  if (!rel) return null;
  const abs = path.join(packageDirs.root, rel.replace(/\\/g, '/'));
  return fs.existsSync(abs) ? abs : null;
}

const zipSignature = (zipPath: string): string => {
  const stat = fs.statSync(zipPath);
  return `${stat.size}:${stat.mtimeMs}`;
};

const readMarker = (root: string): string | null => {
  const marker = path.join(root, FULL_EXTRACT_MARKER);
  return fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8') : null;
};

/**
 * Extracts every file of the zip into the runtime folder (overwriting what is there) and records the
 * zip's signature. Entries that would land outside the folder are skipped.
 */
export function extractPackageZipToRuntime(zipPath: string, root: string): number {
  const zip = new AdmZip(zipPath);
  const resolvedRoot = path.resolve(root);
  fs.mkdirSync(resolvedRoot, { recursive: true });
  let count = 0;
  for (const entry of zip.getEntries()) {
    if (entry.isDirectory) continue;
    const normalized = normalizePackageEntryPath(entry.entryName);
    if (!isSafeEntry(normalized)) continue;
    const target = path.resolve(resolvedRoot, normalized);
    if (!target.startsWith(`${resolvedRoot}${path.sep}`)) continue;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, entry.getData());
    count += 1;
  }
  fs.writeFileSync(path.join(resolvedRoot, FULL_EXTRACT_MARKER), zipSignature(zipPath));
  return count;
}

/**
 * Makes the runtime folder hold the whole package: extracts the zip when there is one the folder was
 * not yet extracted from. Returns the folder, or null when neither a full folder nor a zip exists.
 */
export function ensurePackageRuntimeFiles(
  packageId: string,
  version: string,
  options: { runtimesRoot?: string; artifactPath?: string | null } = {},
): string | null {
  const root = packageRuntimeRoot(packageId, version, options.runtimesRoot);
  const zipPath = options.artifactPath !== undefined ? options.artifactPath : packageArtifactPath(packageId, version);
  const hasManifest = fs.existsSync(path.join(root, 'package.json'));
  const marker = readMarker(root);
  if (zipPath && fs.existsSync(zipPath) && marker !== zipSignature(zipPath)) {
    // Fully extracted from another zip of the same version (a reinstall): drop its files first, so
    // none it had and the new zip has not are left behind.
    if (marker !== null) fs.rmSync(root, { recursive: true, force: true });
    extractPackageZipToRuntime(zipPath, root);
    return root;
  }
  return hasManifest ? root : null;
}

function listFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string, prefix: string): void => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.isDirectory()) walk(path.join(dir, item.name), rel);
      else if (item.isFile() && rel !== FULL_EXTRACT_MARKER) out.push(rel);
    }
  };
  if (fs.existsSync(root)) walk(root, '');
  return out.sort();
}

/** A reader over a folder that holds a package's files. */
export function packageFilesAt(root: string): PackageFiles {
  const resolvedRoot = path.resolve(root);
  const resolve = (entryPath: string): string | null => {
    const normalized = normalizePackageEntryPath(entryPath);
    if (!isSafeEntry(normalized)) return null;
    const file = path.resolve(resolvedRoot, normalized);
    return file.startsWith(`${resolvedRoot}${path.sep}`) ? file : null;
  };
  const readBuffer = (entryPath: string): Buffer | null => {
    const file = resolve(entryPath);
    return file && fs.existsSync(file) && fs.statSync(file).isFile() ? fs.readFileSync(file) : null;
  };
  const readText = (entryPath: string): string | null => readBuffer(entryPath)?.toString('utf8') ?? null;
  return {
    root: resolvedRoot,
    list: () => listFiles(resolvedRoot),
    readBuffer,
    readText,
    readJson: (entryPath) => {
      const text = readText(entryPath);
      if (text == null) return null;
      try {
        return JSON.parse(text) as unknown;
      } catch {
        return null;
      }
    },
  };
}

/** The files of an installed package version, or null when it has neither a runtime folder nor a zip. */
export function openPackageFiles(packageId: string, version: string): PackageFiles | null {
  const root = ensurePackageRuntimeFiles(packageId, version);
  return root ? packageFilesAt(root) : null;
}

/** A signature that changes when a version's files change: the zip's, else the runtime manifest's. */
export function packageFilesSignature(packageId: string, version: string): string {
  const zipPath = packageArtifactPath(packageId, version);
  if (zipPath) return zipSignature(zipPath);
  const manifest = path.join(packageRuntimeRoot(packageId, version), 'package.json');
  if (!fs.existsSync(manifest)) return '-';
  const stat = fs.statSync(manifest);
  return `${stat.size}:${stat.mtimeMs}`;
}
