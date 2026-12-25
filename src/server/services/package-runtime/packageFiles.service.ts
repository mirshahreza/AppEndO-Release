import fs from 'fs';
import path from 'path';
import { createHash, randomUUID } from 'node:crypto';
import { openZipWithinLimits, PACKAGE_ZIP_LIMITS } from '../../../core/archive/zipLimits';
import { logger } from '../../../core/logging/Logger';
import { atomicWriteText, packageDirs, readPackageIndex } from '../../../core/packages/PackageFileStore';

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
 *
 * #327 P5 — a zip is unpacked only while it is the file the package index names by its sha256. The
 * hash of every file it holds is kept outside the runtime folder, and what runs with the server's own
 * rights (server modules, install hooks, DB scripts) is compared with it each time it is read
 * (`readChecked…`). A deploy that ships neither the zip nor the hashes has nothing to compare with.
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
  /** For code: throws `PackageFileChangedError` when the file is not the one the package brought. */
  readCheckedBuffer: (entryPath: string) => Buffer | null;
  readCheckedText: (entryPath: string) => string | null;
  /** Parsed JSON, or null when the file is missing or is not valid JSON. */
  readJson: (entryPath: string) => unknown;
};

export class PackageFileChangedError extends Error {
  constructor(entryPath: string) {
    super(`"${entryPath}" is not the file the package was installed with, so it does not run. Repair or reinstall the package.`);
    this.name = 'PackageFileChangedError';
  }
}

type FileHashes = Record<string, string>;

const sha256Of = (data: Buffer): string => createHash('sha256').update(data).digest('hex');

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

const indexedVersion = (packageId: string, version: string) => (
  readPackageIndex().packages.find((pkg) => pkg.packageId === packageId)?.versions.find((item) => item.version === version)
);

const artifactPathOf = (indexed: ReturnType<typeof indexedVersion>): string | null => {
  const rel = indexed?.artifactPath?.trim();
  if (!rel) return null;
  const abs = path.join(packageDirs.root, rel.replace(/\\/g, '/'));
  return fs.existsSync(abs) ? abs : null;
};

/** The installed zip of a package version, when the index names one that exists on disk. */
export function packageArtifactPath(packageId: string, version: string): string | null {
  return artifactPathOf(indexedVersion(packageId, version));
}

/** Beside the stored manifest, away from the runtime folder whose files it describes. */
const fileHashesPath = (packageId: string, version: string): string => (
  path.join(packageDirs.manifests, packageId, `${version}.files.json`)
);

/** The hashes of the package's files, when they were taken from the zip the index names now. */
function readFileHashes(packageId: string, version: string, artifactSha256: string): FileHashes | null {
  try {
    const saved = JSON.parse(fs.readFileSync(fileHashesPath(packageId, version), 'utf8')) as { artifactSha256?: string; files?: FileHashes };
    return saved.artifactSha256 === artifactSha256 && saved.files && typeof saved.files === 'object' ? saved.files : null;
  } catch {
    return null;
  }
}

function saveFileHashes(packageId: string, version: string, artifactSha256: string, files: FileHashes): void {
  fs.mkdirSync(path.dirname(fileHashesPath(packageId, version)), { recursive: true });
  atomicWriteText(fileHashesPath(packageId, version), JSON.stringify({ artifactSha256, files }));
}

const zipSignature = (zipPath: string): string => {
  const stat = fs.statSync(zipPath);
  return `${stat.size}:${stat.mtimeMs}`;
};

/** The sha256 of each zip seen, by path; read again when its size or mtime changes. */
const zipHashes = new Map<string, { signature: string; sha256: string }>();

function zipMatchesIndex(zipPath: string, expected: string): boolean {
  const signature = zipSignature(zipPath);
  let known = zipHashes.get(zipPath);
  if (known?.signature !== signature) {
    known = { signature, sha256: sha256Of(fs.readFileSync(zipPath)) };
    zipHashes.set(zipPath, known);
    if (known.sha256 !== expected) {
      logger.error('PackageFiles', 'A stored package zip is not the one that was uploaded; it is not used.', { zipPath, expected, found: known.sha256 });
    }
  }
  return known.sha256 === expected;
}

/** Every file of the zip that belongs in the runtime folder, by its path there. */
function* zipFiles(zipPath: string): Generator<[string, Buffer]> {
  for (const entry of openZipWithinLimits(zipPath, PACKAGE_ZIP_LIMITS).getEntries()) {
    if (entry.isDirectory) continue;
    const normalized = normalizePackageEntryPath(entry.entryName);
    if (isSafeEntry(normalized)) yield [normalized, entry.getData()];
  }
}

const readMarker = (root: string): string | null => {
  const marker = path.join(root, FULL_EXTRACT_MARKER);
  return fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8') : null;
};

/** Windows refuses to rename a folder while one of its files is being read; that ends in a moment. */
function renameFolder(from: string, to: string): void {
  for (let attempt = 1; ; attempt += 1) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? '';
      if (attempt >= 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(code)) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * attempt);
    }
  }
}

/**
 * Extracts every file of the zip into the runtime folder and records the zip's signature. The files are
 * written to a folder in `<runtimes>/.extracting` first and renamed at the end, so a failure leaves the
 * runtime folder as it was. `keepOther` keeps files the folder has and the zip has not. Entries that
 * would land outside the folder are skipped. Throws `ZipLimitError` for a zip over the limits.
 * Returns the sha256 of each file.
 */
export function extractPackageZipToRuntime(zipPath: string, root: string, options: { keepOther?: boolean } = {}): FileHashes {
  const resolvedRoot = path.resolve(root);
  // Beside the package folders (`<runtimes>/<id>/<version>`), so it is on the same disk.
  const work = path.join(path.dirname(path.dirname(resolvedRoot)), '.extracting', randomUUID());
  const staging = path.join(work, 'new');
  const hashes: FileHashes = {};
  try {
    fs.mkdirSync(staging, { recursive: true });
    for (const [normalized, data] of zipFiles(zipPath)) {
      const target = path.resolve(staging, normalized);
      if (!target.startsWith(`${staging}${path.sep}`)) continue;
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, data);
      hashes[normalized] = sha256Of(data);
    }
    fs.writeFileSync(path.join(staging, FULL_EXTRACT_MARKER), zipSignature(zipPath));

    fs.mkdirSync(path.dirname(resolvedRoot), { recursive: true });
    if (fs.existsSync(resolvedRoot)) {
      if (options.keepOther) fs.cpSync(resolvedRoot, staging, { recursive: true, force: false });
      const previous = path.join(work, 'previous');
      renameFolder(resolvedRoot, previous);
      try {
        renameFolder(staging, resolvedRoot);
      } catch (error) {
        renameFolder(previous, resolvedRoot);
        throw error;
      }
    } else {
      renameFolder(staging, resolvedRoot);
    }
    return hashes;
  } finally {
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 3 });
    try {
      fs.rmdirSync(path.dirname(work));
    } catch {
      // Another extraction is using it.
    }
  }
}

/**
 * Makes the runtime folder hold the whole package: extracts the zip when there is one the folder was
 * not yet extracted from. Returns the folder, or null when neither a full folder nor a zip exists.
 * `restore` (an install or repair) puts the zip's files back also when the folder came from it.
 */
export function ensurePackageRuntimeFiles(
  packageId: string,
  version: string,
  options: { runtimesRoot?: string; artifactPath?: string | null; restore?: boolean } = {},
): string | null {
  const root = packageRuntimeRoot(packageId, version, options.runtimesRoot);
  const indexed = options.artifactPath === undefined ? indexedVersion(packageId, version) : undefined;
  const zipPath = options.artifactPath !== undefined ? options.artifactPath : artifactPathOf(indexed);
  const expected = indexed?.artifactSha256?.trim().toLowerCase() || null;
  const hasManifest = fs.existsSync(path.join(root, 'package.json'));
  const marker = readMarker(root);
  // A zip that is not the indexed one is as good as none: a folder that is already there goes on.
  const usable = Boolean(zipPath && fs.existsSync(zipPath)) && (!expected || zipMatchesIndex(zipPath!, expected));
  if (zipPath && usable && (options.restore || marker !== zipSignature(zipPath))) {
    // Fully extracted from another zip of the same version (a reinstall): its files are replaced, so
    // none it had and the new zip has not are left behind.
    const hashes = extractPackageZipToRuntime(zipPath, root, { keepOther: marker === null || marker === zipSignature(zipPath) });
    if (expected) saveFileHashes(packageId, version, expected, hashes);
    return root;
  }
  if (zipPath && usable && expected && !readFileHashes(packageId, version, expected)) {
    // Installed before the hashes were kept.
    saveFileHashes(packageId, version, expected, Object.fromEntries([...zipFiles(zipPath)].map(([name, data]) => [name, sha256Of(data)])));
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

/** A reader over a folder that holds a package's files; `hashes` is what its code is compared with, when known. */
export function packageFilesAt(root: string, hashes: () => FileHashes | null = () => null): PackageFiles {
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
  let known: FileHashes | null | undefined;
  const readCheckedBuffer = (entryPath: string): Buffer | null => {
    const data = readBuffer(entryPath);
    if (!data) return null;
    if (known === undefined) known = hashes();
    if (known && known[normalizePackageEntryPath(entryPath)] !== sha256Of(data)) throw new PackageFileChangedError(entryPath);
    return data;
  };
  return {
    root: resolvedRoot,
    list: () => listFiles(resolvedRoot),
    readBuffer,
    readText,
    readCheckedBuffer,
    readCheckedText: (entryPath) => readCheckedBuffer(entryPath)?.toString('utf8') ?? null,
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
  return root ? packageFilesAt(root, () => {
    const expected = indexedVersion(packageId, version)?.artifactSha256?.trim().toLowerCase();
    return expected ? readFileHashes(packageId, version, expected) : null;
  }) : null;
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
