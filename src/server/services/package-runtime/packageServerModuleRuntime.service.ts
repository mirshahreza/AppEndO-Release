import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { packageDirs, readPackageIndex } from '../../../core/packages/PackageFileStore';
import type {
  CapabilityServerModule,
  CapabilitySessionContextKey,
} from '../../../core/packages/PackageManifestValidator';
import { logger } from '../../../core/logging/Logger';
import type { PublicApiRule, RateLimitedInternalApiRule } from '../../config/apiExposure';
import { getEnabledInstalledVersionsMap } from '../../domain/package-domain/installStateRepository';
import { invalidateAllSessionContexts } from '../attributes/sessionContextCache';
import type { EdgeDbQueryFn } from '../server-function.service';
import {
  PACKAGE_SERVER_HOST_PREFIX,
  PACKAGE_UI_HOST_PREFIX,
  collectHostSpecifiers,
  collectUiHostSpecifiers,
  resolveHostModuleLoader,
  serverPathForUiHostSpecifier,
} from './packageServerModuleHost';

/**
 * Trusted package server modules (`capabilities.server_modules`).
 *
 * An enabled installed package may ship prebuilt CommonJS bundles that run in the platform process.
 * A bundle exports `mount(router, context)` to register its Express routes, `sessionContext` to
 * supply the session-context keys its manifest declares (#30), or both. One middleware, mounted once
 * at boot behind the session gate, forwards requests to those routers. The loaded set is rebuilt when
 * the set of enabled package versions changes, so install, enable, disable and uninstall take effect
 * without a restart.
 *
 * A bundle may also export `publicApiRules` (endpoints that need no session, such as a public sign-up)
 * and `rateLimitedInternalApiRules`; the API exposure guard applies them next to the core rules while
 * the package is enabled (#111).
 */

export type PackageServerModuleContext = {
  packageId: string;
  version: string;
  settingsPath: string;
  edgeDbQuery?: EdgeDbQueryFn;
  /** The package's own files (its zip, extracted once per version): SQL, seeds, assets it reads at run time. */
  packageDir: string;
};

export type PackageSessionContextInput = {
  packageId: string;
  version: string;
};

export type PackageUserSessionContextInput = PackageSessionContextInput & {
  userId: number;
  roles: string[];
};

/** Values keyed by the `key` the manifest declares; undeclared keys are ignored. */
type PackageSessionContextValues = Record<string, unknown>;

export type PackageSessionContextProvider = {
  user?: (input: PackageUserSessionContextInput) => PackageSessionContextValues | Promise<PackageSessionContextValues>;
  application?: (input: PackageSessionContextInput) => PackageSessionContextValues | Promise<PackageSessionContextValues>;
};

type PackageServerModuleExports = {
  mount?: (router: Router, context: PackageServerModuleContext) => void | Promise<void>;
  sessionContext?: PackageSessionContextProvider;
  publicApiRules?: readonly PublicApiRule[];
  rateLimitedInternalApiRules?: readonly RateLimitedInternalApiRule[];
};

export type LoadedPackageServerModule = {
  packageId: string;
  version: string;
  moduleId: string;
  router: Router | null;
  sessionContext: PackageSessionContextProvider | null;
  /** The package's `capabilities.session_context` declarations (shared by its modules). */
  sessionContextKeys: CapabilitySessionContextKey[];
  publicApiRules: readonly PublicApiRule[];
  rateLimitedInternalApiRules: readonly RateLimitedInternalApiRule[];
};

type LoadedModule = LoadedPackageServerModule;

type RuntimeDeps = { settingsPath: string; edgeDbQuery?: EdgeDbQueryFn };

const RELOAD_CHECK_INTERVAL_MS = 2_000;

/**
 * npm packages a bundle requires directly (express, sequelize, …) come from the platform's own
 * install, beside the running server bundle, so a platform started from the @appendo/platform
 * tarball finds them whatever the working directory is. The working directory is the fallback.
 */
const platformRequires = (): NodeJS.Require[] => {
  const anchors = [process.argv[1] ? path.resolve(process.argv[1]) : null, path.join(process.cwd(), 'package.json')];
  return [...new Set(anchors.filter((anchor): anchor is string => Boolean(anchor)))].map((anchor) => createRequire(anchor));
};

export function requireFromPlatform(specifier: string, requires: NodeJS.Require[] = platformRequires()): unknown {
  let lastError: unknown;
  for (const req of requires) {
    try {
      return req(specifier);
    } catch (error) {
      lastError = error;
      if ((error as NodeJS.ErrnoException)?.code !== 'MODULE_NOT_FOUND') throw error;
    }
  }
  throw lastError;
}

export function resolveArtifactPath(packageId: string, version: string): string | null {
  const entry = readPackageIndex().packages.find((pkg) => pkg.packageId === packageId);
  const versionEntry = entry?.versions.find((item) => item.version === version);
  if (!versionEntry?.artifactPath) return null;
  return path.join(packageDirs.root, versionEntry.artifactPath.replace(/\\/g, '/'));
}

/**
 * Extracts the package zip once per artifact, so its server code can read its own files from disk.
 * `artifactSignature` changes when the same version is installed again from a different zip.
 */
export function extractPackageFiles(
  zip: AdmZip,
  packageId: string,
  version: string,
  artifactSignature: string,
  root = packageDirs.root,
): string {
  const dir = path.join(root, 'runtime', packageId, version);
  const marker = path.join(dir, '.appendo-extracted');
  const current = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8') : null;
  if (current !== artifactSignature) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    zip.extractAllTo(dir, true);
    fs.writeFileSync(marker, artifactSignature);
  }
  return dir;
}

function readServerModuleManifest(zip: AdmZip): {
  serverModules: CapabilityServerModule[];
  sessionContextKeys: CapabilitySessionContextKey[];
} {
  const manifestEntry = zip.getEntry('package.json');
  if (!manifestEntry) return { serverModules: [], sessionContextKeys: [] };
  const manifest = JSON.parse(manifestEntry.getData().toString('utf8')) as {
    capabilities?: {
      server_modules?: CapabilityServerModule[];
      session_context?: CapabilitySessionContextKey[];
    };
  };
  return {
    serverModules: Array.isArray(manifest.capabilities?.server_modules) ? manifest.capabilities.server_modules : [],
    sessionContextKeys: Array.isArray(manifest.capabilities?.session_context) ? manifest.capabilities.session_context : [],
  };
}

/**
 * A UI-only platform module a server bundle names but never uses at load time: it loads, and fails
 * with a clear message only if the server code actually reads from it.
 */
function unavailableOnServer(specifier: string): Record<string, unknown> {
  return new Proxy({} as Record<string, unknown>, {
    get(_target, key) {
      if (key === '__esModule') return true;
      if (typeof key === 'symbol' || key === 'then') return undefined;
      throw new Error(`Platform UI module "${specifier}" is not available to package server modules (read "${key}").`);
    },
  });
}

/**
 * Loads the platform modules a bundle names, keyed by the full specifier. An `appendo-host:` module
 * that is not listed fails the load. An `appendo-ui-host:@/<path>` module resolves to `src/<path>`
 * when listed, and to a module that throws on use otherwise.
 */
export async function preloadHostModules(code: string): Promise<Map<string, Record<string, unknown>>> {
  const loaded = new Map<string, Record<string, unknown>>();
  for (const specifier of collectHostSpecifiers(code)) {
    const loader = resolveHostModuleLoader(specifier);
    if (!loader) {
      throw new Error(`Platform module "${specifier}" is not available to package server modules.`);
    }
    loaded.set(`${PACKAGE_SERVER_HOST_PREFIX}${specifier}`, await loader());
  }
  for (const specifier of collectUiHostSpecifiers(code)) {
    const serverPath = serverPathForUiHostSpecifier(specifier);
    const loader = serverPath ? resolveHostModuleLoader(serverPath) : undefined;
    loaded.set(`${PACKAGE_UI_HOST_PREFIX}${specifier}`, loader ? await loader() : unavailableOnServer(specifier));
  }
  return loaded;
}

/** Evaluates a CommonJS bundle; host requires resolve to preloaded platform modules. */
export function evaluateServerModuleBundle(
  code: string,
  hostModules: Map<string, Record<string, unknown>>,
  filename: string,
): PackageServerModuleExports {
  const moduleRef = { exports: {} as PackageServerModuleExports };
  const requireForBundle = (specifier: string): unknown => {
    if (specifier.startsWith(PACKAGE_SERVER_HOST_PREFIX) || specifier.startsWith(PACKAGE_UI_HOST_PREFIX)) {
      const hostModule = hostModules.get(specifier);
      if (!hostModule) {
        throw new Error(`Platform module "${specifier}" was not preloaded for ${filename}.`);
      }
      return hostModule;
    }
    return requireFromPlatform(specifier);
  };
  // Trusted code by contract (capabilities.server_modules): it runs with the platform's rights.
  const factory = new Function('require', 'module', 'exports', `${code}\n//# sourceURL=${filename}`) as (
    req: typeof requireForBundle,
    mod: typeof moduleRef,
    exp: PackageServerModuleExports,
  ) => void;
  factory(requireForBundle, moduleRef, moduleRef.exports);
  return moduleRef.exports;
}

async function loadPackageModules(
  packageId: string,
  version: string,
  deps: RuntimeDeps,
): Promise<LoadedModule[]> {
  const artifactPath = resolveArtifactPath(packageId, version);
  if (!artifactPath) return [];
  const zip = new AdmZip(artifactPath);
  const loaded: LoadedModule[] = [];
  const { serverModules, sessionContextKeys } = readServerModuleManifest(zip);
  const artifactStat = fs.statSync(artifactPath);
  const packageDir = serverModules.length
    ? extractPackageFiles(zip, packageId, version, `${artifactStat.size}:${artifactStat.mtimeMs}`)
    : '';
  for (const serverModule of serverModules) {
    const entry = zip.getEntry(serverModule.entry.replace(/\\/g, '/'));
    if (!entry) {
      throw new Error(`Server module entry "${serverModule.entry}" is missing from ${packageId}@${version}.`);
    }
    const code = entry.getData().toString('utf8');
    const filename = `package-server-module/${packageId}@${version}/${serverModule.entry}`;
    const exports = evaluateServerModuleBundle(code, await preloadHostModules(code), filename);
    const sessionContext = exports.sessionContext && typeof exports.sessionContext === 'object'
      ? exports.sessionContext
      : null;
    if (typeof exports.mount !== 'function' && !sessionContext) {
      throw new Error(
        `Server module "${serverModule.id}" of ${packageId} must export mount(router, context) or sessionContext.`,
      );
    }
    let router: Router | null = null;
    if (typeof exports.mount === 'function') {
      router = Router();
      await exports.mount(router, { packageId, version, ...deps, packageDir });
    }
    loaded.push({
      packageId,
      version,
      moduleId: serverModule.id,
      router,
      sessionContext,
      sessionContextKeys,
      publicApiRules: Array.isArray(exports.publicApiRules) ? exports.publicApiRules : [],
      rateLimitedInternalApiRules: Array.isArray(exports.rateLimitedInternalApiRules)
        ? exports.rateLimitedInternalApiRules
        : [],
    });
  }
  return loaded;
}

/** One entry per enabled package: id, version and the artifact's size and time, so reinstalling the same version from a new zip reloads it. */
export function enabledSignature(enabled: Map<string, string>): string {
  return [...enabled.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, v]) => {
      const artifactPath = resolveArtifactPath(id, v);
      const stat = artifactPath && fs.existsSync(artifactPath) ? fs.statSync(artifactPath) : null;
      return `${id}@${v}#${stat ? `${stat.size}:${stat.mtimeMs}` : '-'}`;
    })
    .join('|');
}

/** One runtime per process: the exposure guard and the route middleware read the same loaded modules. */
const runtime: {
  deps: RuntimeDeps | null;
  modules: LoadedModule[];
  signature: string | null;
  lastCheckAt: number;
  reloading: Promise<void> | null;
} = { deps: null, modules: [], signature: null, lastCheckAt: 0, reloading: null };

const reload = async (deps: RuntimeDeps, enabled: Map<string, string>, nextSignature: string): Promise<void> => {
  const next: LoadedModule[] = [];
  for (const [packageId, version] of enabled) {
    try {
      next.push(...await loadPackageModules(packageId, version, deps));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error('PackageServerModules', `Failed to load server modules of ${packageId}@${version}: ${message}`, {
        packageId,
        version,
      });
    }
  }
  const previousSignature = runtime.signature;
  runtime.modules = next;
  runtime.signature = nextSignature;
  if (next.length > 0) {
    logger.info('PackageServerModules', `Mounted ${next.length} package server module(s).`, {
      modules: next.map((item) => `${item.packageId}:${item.moduleId}`),
    });
  }
  // A package added, removed or upgraded can change the session-context keys every user carries.
  if (previousSignature !== null) {
    await invalidateAllSessionContexts().catch(() => undefined);
  }
};

/**
 * Loads or reloads the enabled packages' server modules when the enabled set changed. Does nothing
 * before the full runtime configured the middleware.
 */
export async function ensurePackageServerModulesCurrent(): Promise<void> {
  const deps = runtime.deps;
  if (!deps) return;
  const now = Date.now();
  if (runtime.signature !== null && now - runtime.lastCheckAt < RELOAD_CHECK_INTERVAL_MS) return;
  runtime.lastCheckAt = now;
  const enabled = getEnabledInstalledVersionsMap();
  const nextSignature = enabledSignature(enabled);
  if (nextSignature === runtime.signature) return;
  runtime.reloading ??= reload(deps, enabled, nextSignature).finally(() => {
    runtime.reloading = null;
  });
  await runtime.reloading;
}

/** Public endpoints of the enabled packages' server modules. */
export function packageServerModulePublicApiRules(): PublicApiRule[] {
  return runtime.modules.flatMap((item) => item.publicApiRules);
}

/** Rate-limited internal endpoints of the enabled packages' server modules. */
export function packageServerModuleRateLimitedInternalApiRules(): RateLimitedInternalApiRule[] {
  return runtime.modules.flatMap((item) => item.rateLimitedInternalApiRules);
}

export function resetPackageServerModulesRuntimeForTests(): void {
  runtime.deps = null;
  runtime.modules = [];
  runtime.signature = null;
  runtime.lastCheckAt = 0;
  runtime.reloading = null;
}

/** Server modules of enabled packages, after `ensurePackageServerModulesCurrent()`. */
export function getLoadedPackageServerModules(): readonly LoadedPackageServerModule[] {
  return runtime.modules;
}

export function createPackageServerModulesMiddleware(deps: RuntimeDeps): RequestHandler {
  runtime.deps = deps;
  return (req: Request, res: Response, next: NextFunction) => {
    void ensurePackageServerModulesCurrent().then(() => {
      const chain = runtime.modules.flatMap((item) => (item.router ? [item.router] : []));
      const step = (index: number, error?: unknown): void => {
        if (error) {
          next(error);
          return;
        }
        const router = chain[index];
        if (!router) {
          next();
          return;
        }
        router(req, res, (nextError?: unknown) => step(index + 1, nextError));
      };
      step(0);
    }, next);
  };
}
