import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  CORE_LIBRARY_PACKAGES,
  isCoreLibraryPackage,
  isNpmPackageName,
  libraryVersionSatisfies,
  normalizeLibraryName,
  readPackageLibraries,
  type PackageLibraryRequirement,
} from '../../../core/packages/developerLibraries';
import { parseManifestFile, resolveVersionForInstall } from '../../domain/package-domain/manifestRepository';
import { getInstalledVersionsMap } from '../../domain/package-domain/installStateRepository';
import type {
  DeveloperLibraryRecord,
  DeveloperLibrarySearchHit,
} from '../../../shared/api/contracts/libraries/types';
import {
  ensureDeveloperLibrariesStore,
  getDeveloperLibrariesRoot,
  readDeveloperLibrariesManifest,
  readHostPackageDependencies,
  readInstalledPackageVersion,
} from './developerLibrariesStore';
import { clearPackageUiCompileCache } from '../package-runtime/packageUiModuleCompile.service';
import { retireAllSandboxWorkers } from '../../../core/api/sandboxWorkerPool';

const execFileAsync = promisify(execFile);
const NPM_TIMEOUT_MS = 120_000;

type NpmCommandResult = { ok: true; stdout: string } | { ok: false; error: string };

type DeveloperLibrariesServiceDeps = {
  projectRoot?: string;
  runNpm?: (args: string[], libsRoot: string) => Promise<NpmCommandResult>;
  searchRegistry?: (query: string) => Promise<DeveloperLibrarySearchHit[]>;
};

type SatisfyLibrariesResult =
  | { ok: true }
  | { ok: false; error: string; details?: string[] };

export type NpmInvocation = { file: string; args: string[] };

/**
 * How to run npm without a shell. The npm CLI script that ships with Node (or the one npm itself
 * reports in `npm_execpath`) runs under `process.execPath`, so a version range such as `^1.2.0`
 * or `>=1 <2` reaches npm as typed. On Windows the old `npm.cmd` + `shell: true` path let cmd.exe
 * eat `^` and treat `<`, `>`, `&`, `|` as shell syntax.
 */
export function resolveNpmInvocation(
  args: string[],
  options: { platform?: NodeJS.Platform; execPath?: string; npmExecPath?: string; exists?: (file: string) => boolean } = {},
): NpmInvocation {
  const platform = options.platform ?? process.platform;
  const execPath = options.execPath ?? process.execPath;
  const exists = options.exists ?? ((file: string) => fs.existsSync(file));
  const pathApi = platform === 'win32' ? path.win32 : path.posix;
  const nodeDir = pathApi.dirname(execPath);
  const candidates = [
    options.npmExecPath ?? process.env.npm_execpath,
    pathApi.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    pathApi.join(nodeDir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ];
  const cli = candidates.find((file) => file && /npm-cli\.js$/i.test(file) && exists(file));
  if (cli) return { file: execPath, args: [cli, ...args] };
  // No npm CLI script found: plain `npm` works without a shell everywhere except Windows,
  // where only the `.cmd` shim exists and cannot be spawned without one.
  return { file: platform === 'win32' ? 'npm.cmd' : 'npm', args };
}

function npmOutputText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  return '';
}

/** Writable cache. Production HOME can be root-owned, which makes npm's default cache EACCES. */
export function developerLibrariesNpmCacheDir(libsRoot: string): string {
  return path.join(path.dirname(libsRoot), '.npm-cache');
}

export function developerLibrariesNpmEnv(
  libsRoot: string,
  baseEnv: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const cacheDir = developerLibrariesNpmCacheDir(libsRoot);
  fs.mkdirSync(cacheDir, { recursive: true });
  return {
    ...baseEnv,
    npm_config_fund: 'false',
    npm_config_audit: 'false',
    npm_config_cache: cacheDir,
  };
}

async function defaultRunNpm(args: string[], libsRoot: string): Promise<NpmCommandResult> {
  try {
    const invocation = resolveNpmInvocation(args);
    if (invocation.file === 'npm.cmd') {
      return { ok: false, error: 'npm was not found next to Node.js, and npm.cmd cannot run without a shell.' };
    }
    const { stdout, stderr } = await execFileAsync(invocation.file, invocation.args, {
      cwd: libsRoot,
      timeout: NPM_TIMEOUT_MS,
      windowsHide: true,
      maxBuffer: 10 * 1024 * 1024,
      env: developerLibrariesNpmEnv(libsRoot),
    });
    return { ok: true, stdout: `${stdout}\n${stderr}` };
  } catch (error: unknown) {
    const err = error as { message?: string; stderr?: unknown; stdout?: unknown };
    const detail = [npmOutputText(err.stderr), npmOutputText(err.stdout), err.message]
      .filter((line) => line && line.trim())
      .join('\n')
      .trim();
    const message = detail || 'npm command failed.';
    console.error(`[developer-libraries] npm ${args.join(' ')} failed.\n${message}`);
    return { ok: false, error: message };
  }
}

type NpmSearchObject = {
  package?: {
    name?: string;
    version?: string;
    description?: string;
  };
};

async function defaultSearchRegistry(query: string): Promise<DeveloperLibrarySearchHit[]> {
  const url = `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(query)}&size=20`;
  const response = await fetch(url, { headers: { accept: 'application/json' } });
  if (!response.ok) {
    throw new Error(`npm registry search failed (${response.status}).`);
  }
  const payload = await response.json() as { objects?: NpmSearchObject[] };
  const objects = Array.isArray(payload.objects) ? payload.objects : [];
  return objects.flatMap((item) => {
    const name = typeof item.package?.name === 'string' ? item.package.name : '';
    if (!name) return [];
    return [{
      name,
      version: typeof item.package?.version === 'string' ? item.package.version : '',
      description: typeof item.package?.description === 'string' ? item.package.description : '',
      core: isCoreLibraryPackage(name),
    }];
  });
}

function listRequestersByLoadingManifests(): Map<string, string[]> {
  const requesters = new Map<string, string[]>();
  for (const [packageId, version] of getInstalledVersionsMap()) {
    const selected = resolveVersionForInstall(packageId, version);
    if (!selected) continue;
    const manifest = parseManifestFile(selected.manifestPath);
    for (const library of readPackageLibraries(manifest ?? undefined)) {
      const current = requesters.get(library.name) ?? [];
      current.push(packageId);
      requesters.set(library.name, current);
    }
  }
  return requesters;
}

export class DeveloperLibrariesService {
  private readonly projectRoot: string;
  private readonly runNpm: NonNullable<DeveloperLibrariesServiceDeps['runNpm']>;
  private readonly searchRegistry: NonNullable<DeveloperLibrariesServiceDeps['searchRegistry']>;

  constructor(deps: DeveloperLibrariesServiceDeps = {}) {
    this.projectRoot = deps.projectRoot ?? process.cwd();
    this.runNpm = deps.runNpm ?? defaultRunNpm;
    this.searchRegistry = deps.searchRegistry ?? defaultSearchRegistry;
  }

  private libsRoot(): string {
    return ensureDeveloperLibrariesStore(this.projectRoot);
  }

  private bumpRuntimes(): void {
    retireAllSandboxWorkers();
    clearPackageUiCompileCache();
  }

  list(): DeveloperLibraryRecord[] {
    const requesters = listRequestersByLoadingManifests();
    const hostRoot = this.projectRoot;
    const libsRoot = this.libsRoot();
    const hostDeps = readHostPackageDependencies(this.projectRoot);
    const developerDeps = readDeveloperLibrariesManifest(this.projectRoot).dependencies;
    const rows = new Map<string, DeveloperLibraryRecord>();

    const hostNames = new Set<string>([...CORE_LIBRARY_PACKAGES, ...Object.keys(hostDeps)]);
    for (const name of hostNames) {
      const version = readInstalledPackageVersion(name, hostRoot)
        || hostDeps[name]
        || (isCoreLibraryPackage(name) ? 'bundled' : '');
      rows.set(name, {
        name,
        version,
        core: true,
        requestedBy: requesters.get(name) ?? [],
      });
    }

    for (const name of Object.keys(developerDeps)) {
      if (rows.has(name)) continue;
      const version = readInstalledPackageVersion(name, libsRoot) || developerDeps[name] || '';
      rows.set(name, {
        name,
        version,
        core: false,
        requestedBy: requesters.get(name) ?? [],
      });
    }

    return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  async search(query: string): Promise<DeveloperLibrarySearchHit[]> {
    const trimmed = query.trim();
    if (trimmed.length < 2) return [];
    const hits = await this.searchRegistry(trimmed);
    const hostDeps = readHostPackageDependencies(this.projectRoot);
    return hits.map((hit) => {
      const name = normalizeLibraryName(hit.name);
      return {
        ...hit,
        name,
        core: isCoreLibraryPackage(name) || Object.prototype.hasOwnProperty.call(hostDeps, name),
      };
    });
  }

  async install(name: string, versionRange?: string): Promise<{ ok: true; library: DeveloperLibraryRecord } | { ok: false; error: string; statusCode: number }> {
    const packageName = normalizeLibraryName(name);
    if (!isNpmPackageName(packageName)) {
      return { ok: false, error: 'Library name must be a valid npm package name.', statusCode: 400 };
    }
    if (isCoreLibraryPackage(packageName)) {
      return { ok: false, error: `"${packageName}" is provided by the platform and cannot be installed.`, statusCode: 409 };
    }
    const spec = versionRange?.trim() ? `${packageName}@${versionRange.trim()}` : packageName;
    const result = await this.runNpm(
      ['install', spec, '--prefix', this.libsRoot(), '--omit=dev', '--no-fund', '--no-audit'],
      this.libsRoot(),
    );
    if (!result.ok) {
      return { ok: false, error: result.error, statusCode: 502 };
    }
    this.bumpRuntimes();
    const library = this.list().find((row) => row.name === packageName);
    return {
      ok: true,
      library: library ?? { name: packageName, version: versionRange?.trim() || '', core: false, requestedBy: [] },
    };
  }

  async upgrade(name: string): Promise<{ ok: true; library: DeveloperLibraryRecord } | { ok: false; error: string; statusCode: number }> {
    const packageName = normalizeLibraryName(name);
    if (isCoreLibraryPackage(packageName)) {
      return { ok: false, error: `"${packageName}" is provided by the platform and cannot be upgraded.`, statusCode: 409 };
    }
    const listed = this.list().find((row) => row.name === packageName);
    if (listed?.core) {
      return { ok: false, error: `"${packageName}" is provided by the platform and cannot be upgraded.`, statusCode: 409 };
    }
    if (!listed) {
      return { ok: false, error: `Library "${packageName}" is not installed.`, statusCode: 404 };
    }
    return this.install(packageName, 'latest');
  }

  async uninstall(name: string): Promise<{ ok: true } | { ok: false; error: string; statusCode: number }> {
    const packageName = normalizeLibraryName(name);
    if (isCoreLibraryPackage(packageName)) {
      return { ok: false, error: `"${packageName}" is provided by the platform and cannot be uninstalled.`, statusCode: 409 };
    }
    const installed = this.list().find((row) => row.name === packageName);
    if (installed?.core) {
      return { ok: false, error: `"${packageName}" is provided by the platform and cannot be uninstalled.`, statusCode: 409 };
    }
    if (!installed) {
      return { ok: false, error: `Library "${packageName}" is not installed.`, statusCode: 404 };
    }
    if (installed.requestedBy.length > 0) {
      return {
        ok: false,
        error: `Library "${packageName}" is required by: ${installed.requestedBy.join(', ')}.`,
        statusCode: 409,
      };
    }
    const result = await this.runNpm(
      ['uninstall', packageName, '--prefix', this.libsRoot(), '--no-fund', '--no-audit'],
      this.libsRoot(),
    );
    if (!result.ok) {
      return { ok: false, error: result.error, statusCode: 502 };
    }
    this.bumpRuntimes();
    return { ok: true };
  }

  /**
   * npm-uninstalls developer libraries that no remaining installed package declares.
   * Host `package.json` / CORE libraries are never touched.
   */
  async pruneUnreferencedLibraries(names: string[]): Promise<void> {
    const unique = [...new Set(names.map(normalizeLibraryName).filter(Boolean))];
    if (unique.length === 0) {
      return;
    }
    const requesters = listRequestersByLoadingManifests();
    for (const name of unique) {
      if (isCoreLibraryPackage(name)) {
        continue;
      }
      if ((requesters.get(name) ?? []).length > 0) {
        continue;
      }
      const listed = this.list().find((row) => row.name === name);
      if (!listed || listed.core) {
        continue;
      }
      const result = await this.uninstall(name);
      if (!result.ok && result.statusCode !== 404) {
        throw new Error(`Failed to prune library "${name}": ${result.error}`);
      }
    }
  }

  async satisfy(requirements: PackageLibraryRequirement[]): Promise<SatisfyLibrariesResult> {
    const details: string[] = [];
    for (const requirement of requirements) {
      const name = normalizeLibraryName(requirement.name);
      if (isCoreLibraryPackage(name)) {
        continue;
      }
      const developerVersion = readInstalledPackageVersion(name, this.libsRoot())
        || readDeveloperLibrariesManifest(this.projectRoot).dependencies[name]
        || '';
      if (developerVersion && libraryVersionSatisfies(developerVersion, requirement.versionRange)) {
        continue;
      }
      const result = await this.install(name, requirement.versionRange);
      if (!result.ok) {
        details.push(`"${name}": ${result.error}`);
      }
    }
    if (details.length > 0) {
      console.error(
        `[developer-libraries] Failed to deploy required libraries before package install.\n${details.join('\n')}`,
      );
      return {
        ok: false,
        error: 'Failed to deploy required libraries before package install.',
        details,
      };
    }
    return { ok: true };
  }
}

let defaultService: DeveloperLibrariesService | null = null;

export function getDeveloperLibrariesService(): DeveloperLibrariesService {
  if (!defaultService) {
    defaultService = new DeveloperLibrariesService();
  }
  return defaultService;
}

export function createDeveloperLibrariesService(deps?: DeveloperLibrariesServiceDeps): DeveloperLibrariesService {
  return new DeveloperLibrariesService(deps);
}
