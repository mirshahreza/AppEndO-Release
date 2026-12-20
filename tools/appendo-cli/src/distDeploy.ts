import fs from 'node:fs';
import path from 'node:path';

/** Application files only. These names are never replaced by a deployment. */
export const PERSISTENT_NAMES = ['uploads', 'packages-storage', 'settings.json', 'persistent'] as const;

export const UPDATING_PAGE = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Updating</title>
<body>
<p>The application is updating. This page stays until the new version has started and passed its health check.</p>
</body>
</html>
`;

export type DeployVia = 'dist' | 'ssh';

export type DeployResult =
  | { result: 'success'; version: string; previous: string | null; via: DeployVia }
  | { result: 'reactivated'; version: string; previous: string | null; via: DeployVia; reason: string }
  | { result: 'incompatible-stopped'; version: string; previous: string | null; via: DeployVia; warning: string };

export type Migration = { id: string; packageId: string; sql: string };

export type DistDeployOptions = {
  distRoot: string;
  serverRoot: string;
  version: string;
  /** Already-built files. Defaults to `<distRoot>/releases/<version>`. */
  releaseDir?: string;
  via?: DeployVia;
  /** Called only when the Dist directory is missing. Must place the same built files; it must not rebuild. */
  sshPlace?: (releaseDir: string, versionDir: string) => void;
  start?: (versionDir: string) => void;
  health?: (versionDir: string) => void;
  migrations?: Migration[];
  /** Throws for an additive migration that fails at runtime. */
  failMigration?: (migration: Migration) => void;
};

type AppliedMigration = { id: string; packageId: string; checksum: string };

function checksum(text: string): string {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 33 + text.charCodeAt(i)) >>> 0;
  return hash.toString(16);
}

export function isIncompatibleMigration(sql: string): boolean {
  return /^\s*--\s*incompatible\b/im.test(sql);
}

function readApplied(serverRoot: string): AppliedMigration[] {
  const file = path.join(serverRoot, 'persistent', 'migrations.json');
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8')) as AppliedMigration[];
}

function writeApplied(serverRoot: string, rows: AppliedMigration[]): void {
  const file = path.join(serverRoot, 'persistent', 'migrations.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(rows, null, 2)}\n`);
}

function readMigrations(distRoot: string): Migration[] {
  const root = path.join(distRoot, 'migrations');
  if (!fs.existsSync(root)) return [];
  const out: Migration[] = [];
  for (const packageId of fs.readdirSync(root).sort()) {
    const dir = path.join(root, packageId);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const name of fs.readdirSync(dir).sort()) {
      if (!name.endsWith('.sql')) continue;
      out.push({
        id: `${packageId}/${name}`,
        packageId,
        sql: fs.readFileSync(path.join(dir, name), 'utf8'),
      });
    }
  }
  return out;
}

function appendLog(file: string, entry: Record<string, unknown>): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
}

function record(distRoot: string, serverRoot: string, entry: Record<string, unknown>): void {
  appendLog(path.join(serverRoot, 'deployment-log.jsonl'), entry);
  if (fs.existsSync(distRoot)) appendLog(path.join(distRoot, 'deployment-log.jsonl'), entry);
}

function showUpdatingPage(serverRoot: string): void {
  fs.mkdirSync(serverRoot, { recursive: true });
  fs.writeFileSync(path.join(serverRoot, 'updating.html'), UPDATING_PAGE);
}

function hideUpdatingPage(serverRoot: string): void {
  fs.rmSync(path.join(serverRoot, 'updating.html'), { force: true });
}

function currentVersion(serverRoot: string): string | null {
  const file = path.join(serverRoot, 'current');
  if (!fs.existsSync(file)) return null;
  const value = fs.readFileSync(file, 'utf8').trim();
  return value || null;
}

function setCurrent(serverRoot: string, version: string): void {
  fs.writeFileSync(path.join(serverRoot, 'current'), `${version}\n`);
}

export type DefaultPackage = { id: string; version: string };

/**
 * Packages a fresh Hawiety drop installs together. Voting and CMS stay their own
 * ZIPs; this list is what a new server enables before anyone installs a package by hand.
 * Remote Hubs stays in the set with them.
 */
export function readDefaultPackages(releaseDir: string): DefaultPackage[] {
  const file = path.join(releaseDir, 'default-packages.json');
  if (!fs.existsSync(file)) return [];
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { packages?: DefaultPackage[] };
  return (parsed.packages ?? []).filter((pkg) => pkg.id && pkg.version);
}

/** Writes install states only when the server has none yet. An existing package store is left as it is. */
export function seedFreshDefaultPackages(releaseDir: string, serverRoot: string): string[] {
  const packages = readDefaultPackages(releaseDir);
  if (packages.length === 0) return [];
  const installedDir = path.join(serverRoot, 'packages-storage', 'installed');
  if (fs.existsSync(installedDir)) {
    const existing = fs.readdirSync(installedDir).filter((name) => name.endsWith('.install-state.json'));
    if (existing.length > 0) return [];
  }
  fs.mkdirSync(installedDir, { recursive: true });
  const updatedAt = new Date().toISOString();
  for (const pkg of packages) {
    fs.writeFileSync(
      path.join(installedDir, `${pkg.id}.install-state.json`),
      `${JSON.stringify({
        schema: 'package-install-state',
        schemaVersion: '1.0.0',
        packageId: pkg.id,
        status: 'installed',
        activeVersion: pkg.version,
        enabled: true,
        deploymentStatus: 'applied',
        updatedAt,
      }, null, 2)}\n`,
    );
  }
  return packages.map((pkg) => pkg.id);
}

function versionDir(serverRoot: string, version: string): string {
  return path.join(serverRoot, 'versions', version);
}

function copyBuiltFiles(from: string, to: string): void {
  fs.mkdirSync(to, { recursive: true });
  fs.cpSync(from, to, {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(from, src);
      if (!rel) return true;
      const top = rel.split(path.sep)[0];
      return !(PERSISTENT_NAMES as readonly string[]).includes(top);
    },
  });
}

/**
 * Place one already-built release beside the running version.
 * Does not rebuild. Does not replace persistent data.
 */
export function deployDistRelease(options: DistDeployOptions): DeployResult {
  const via = options.via ?? 'dist';
  const previous = currentVersion(options.serverRoot);
  const releaseDir = options.releaseDir ?? path.join(options.distRoot, 'releases', options.version);
  const target = versionDir(options.serverRoot, options.version);
  showUpdatingPage(options.serverRoot);

  const place = () => {
    if (via === 'ssh') {
      if (!options.sshPlace) throw new Error('SSH fallback was requested but no sshPlace function was given.');
      options.sshPlace(releaseDir, target);
      return;
    }
    if (!fs.existsSync(options.distRoot) || !fs.existsSync(releaseDir)) {
      throw new Error(`Dist release ${options.version} is not on disk.`);
    }
    copyBuiltFiles(releaseDir, target);
  };

  const reactivate = (reason: string): DeployResult => {
    hideUpdatingPage(options.serverRoot);
    if (previous) setCurrent(options.serverRoot, previous);
    const result: DeployResult = { result: 'reactivated', version: options.version, previous, via, reason };
    record(options.distRoot, options.serverRoot, result);
    return result;
  };

  try {
    place();
  } catch (error) {
    return reactivate(error instanceof Error ? error.message : String(error));
  }

  const migrations = options.migrations ?? (fs.existsSync(options.distRoot) ? readMigrations(options.distRoot) : []);
  const applied = readApplied(options.serverRoot);
  try {
    for (const migration of migrations) {
      const sum = checksum(migration.sql);
      const prior = applied.find((row) => row.id === migration.id);
      if (prior && prior.checksum !== sum) {
        const warning = `Migration ${migration.id} changed after it was applied. That is an incompatible database change. Previous files were not reactivated.`;
        const result: DeployResult = { result: 'incompatible-stopped', version: options.version, previous, via, warning };
        record(options.distRoot, options.serverRoot, result);
        return result;
      }
      if (prior) continue;
      if (isIncompatibleMigration(migration.sql)) {
        const warning = `Migration ${migration.id} is marked incompatible. Deployment stopped. Previous files were not reactivated.`;
        const result: DeployResult = { result: 'incompatible-stopped', version: options.version, previous, via, warning };
        record(options.distRoot, options.serverRoot, result);
        return result;
      }
      options.failMigration?.(migration);
      applied.push({ id: migration.id, packageId: migration.packageId, checksum: sum });
      writeApplied(options.serverRoot, applied);
    }
  } catch (error) {
    return reactivate(error instanceof Error ? error.message : String(error));
  }

  try {
    (options.start ?? defaultStart)(target);
    (options.health ?? defaultHealth)(target);
  } catch (error) {
    return reactivate(error instanceof Error ? error.message : String(error));
  }

  setCurrent(options.serverRoot, options.version);
  seedFreshDefaultPackages(target, options.serverRoot);
  hideUpdatingPage(options.serverRoot);
  if (previous && previous !== options.version) {
    fs.rmSync(versionDir(options.serverRoot, previous), { recursive: true, force: true });
  }
  const result: DeployResult = { result: 'success', version: options.version, previous, via };
  record(options.distRoot, options.serverRoot, result);
  return result;
}

function defaultStart(versionDirPath: string): void {
  if (!fs.existsSync(path.join(versionDirPath, 'app', 'package.json'))) {
    throw new Error('New version did not start: app/package.json is missing.');
  }
}

function defaultHealth(versionDirPath: string): void {
  const marker = path.join(versionDirPath, 'health.ok');
  if (!fs.existsSync(marker) || fs.readFileSync(marker, 'utf8').trim() !== 'ok') {
    throw new Error('New version failed its health check.');
  }
}

/**
 * A failure after users are already on the new version is logged only.
 * The previous version is not deployed again.
 */
export function recordRuntimeFailure(distRoot: string, serverRoot: string, error: string): void {
  const version = currentVersion(serverRoot);
  record(distRoot, serverRoot, { result: 'runtime-failure', version, error, reactivated: false });
}

/**
 * When the Dist repo cannot be read, deployment uses the SSH fallback with the same
 * already-built files. Release stays a separate step: this function never builds.
 */
export function deployFromDistOrSsh(options: DistDeployOptions & { sshSource: string }): DeployResult {
  const releaseDir = path.join(options.distRoot, 'releases', options.version);
  if (!fs.existsSync(options.distRoot)) {
    return deployDistRelease({
      ...options,
      via: 'ssh',
      releaseDir: options.sshSource,
      sshPlace: (_release, versionDirPath) => copyBuiltFiles(options.sshSource, versionDirPath),
    });
  }
  return deployDistRelease({ ...options, via: 'dist', releaseDir });
}
