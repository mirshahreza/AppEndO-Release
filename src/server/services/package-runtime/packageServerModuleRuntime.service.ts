import { createRequire } from 'module';
import path from 'path';
import AdmZip from 'adm-zip';
import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { packageDirs, readPackageIndex } from '../../../core/packages/PackageFileStore';
import type {
  CapabilityServerModule,
  CapabilitySessionContextKey,
} from '../../../core/packages/PackageManifestValidator';
import { logger } from '../../../core/logging/Logger';
import { getEnabledInstalledVersionsMap } from '../../domain/package-domain/installStateRepository';
import { invalidateAllSessionContexts } from '../attributes/sessionContextCache';
import type { EdgeDbQueryFn } from '../server-function.service';
import {
  PACKAGE_SERVER_HOST_MODULES,
  PACKAGE_SERVER_HOST_PREFIX,
  collectHostSpecifiers,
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
 */

export type PackageServerModuleContext = {
  packageId: string;
  version: string;
  settingsPath: string;
  edgeDbQuery?: EdgeDbQueryFn;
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
};

export type LoadedPackageServerModule = {
  packageId: string;
  version: string;
  moduleId: string;
  router: Router | null;
  sessionContext: PackageSessionContextProvider | null;
  /** The package's `capabilities.session_context` declarations (shared by its modules). */
  sessionContextKeys: CapabilitySessionContextKey[];
};

type LoadedModule = LoadedPackageServerModule;

type RuntimeDeps = { settingsPath: string; edgeDbQuery?: EdgeDbQueryFn };

const RELOAD_CHECK_INTERVAL_MS = 2_000;
const platformRequire = createRequire(path.join(process.cwd(), 'package.json'));

function resolveArtifactPath(packageId: string, version: string): string | null {
  const entry = readPackageIndex().packages.find((pkg) => pkg.packageId === packageId);
  const versionEntry = entry?.versions.find((item) => item.version === version);
  if (!versionEntry?.artifactPath) return null;
  return path.join(packageDirs.root, versionEntry.artifactPath.replace(/\\/g, '/'));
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

/** Loads the platform modules a bundle names; fails on any that are not allowlisted. */
export async function preloadHostModules(code: string): Promise<Map<string, Record<string, unknown>>> {
  const loaded = new Map<string, Record<string, unknown>>();
  for (const specifier of collectHostSpecifiers(code)) {
    const loader = PACKAGE_SERVER_HOST_MODULES[specifier];
    if (!loader) {
      throw new Error(`Platform module "${specifier}" is not available to package server modules.`);
    }
    loaded.set(specifier, await loader());
  }
  return loaded;
}

/** Evaluates a CommonJS bundle; `appendo-host:` requires resolve to preloaded platform modules. */
export function evaluateServerModuleBundle(
  code: string,
  hostModules: Map<string, Record<string, unknown>>,
  filename: string,
): PackageServerModuleExports {
  const moduleRef = { exports: {} as PackageServerModuleExports };
  const requireForBundle = (specifier: string): unknown => {
    if (specifier.startsWith(PACKAGE_SERVER_HOST_PREFIX)) {
      const hostModule = hostModules.get(specifier.slice(PACKAGE_SERVER_HOST_PREFIX.length));
      if (!hostModule) {
        throw new Error(`Platform module "${specifier}" was not preloaded for ${filename}.`);
      }
      return hostModule;
    }
    return platformRequire(specifier);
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
      await exports.mount(router, { packageId, version, ...deps });
    }
    loaded.push({ packageId, version, moduleId: serverModule.id, router, sessionContext, sessionContextKeys });
  }
  return loaded;
}

function enabledSignature(enabled: Map<string, string>): string {
  return [...enabled.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([id, v]) => `${id}@${v}`).join('|');
}

let runtimeDeps: RuntimeDeps | null = null;
let modules: LoadedModule[] = [];
let signature: string | null = null;
let lastCheckAt = 0;
let reloading: Promise<void> | null = null;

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
  const previousSignature = signature;
  modules = next;
  signature = nextSignature;
  if (next.length > 0) {
    logger.info('PackageServerModules', `Loaded ${next.length} package server module(s).`, {
      modules: next.map((item) => `${item.packageId}:${item.moduleId}`),
    });
  }
  // A package added, removed or upgraded can change the session-context keys every user carries.
  if (previousSignature !== null) {
    await invalidateAllSessionContexts().catch(() => undefined);
  }
};

/** Brings the loaded server modules in line with the enabled package versions (checked every 2 s). */
export async function ensurePackageServerModulesCurrent(): Promise<void> {
  const deps = runtimeDeps;
  if (!deps) return;
  const now = Date.now();
  if (signature !== null && now - lastCheckAt < RELOAD_CHECK_INTERVAL_MS) return;
  lastCheckAt = now;
  const enabled = getEnabledInstalledVersionsMap();
  const nextSignature = enabledSignature(enabled);
  if (nextSignature === signature) return;
  reloading ??= reload(deps, enabled, nextSignature).finally(() => {
    reloading = null;
  });
  await reloading;
}

/** Server modules of enabled packages, after `ensurePackageServerModulesCurrent()`. */
export function getLoadedPackageServerModules(): readonly LoadedPackageServerModule[] {
  return modules;
}

export function createPackageServerModulesMiddleware(deps: RuntimeDeps): RequestHandler {
  runtimeDeps = deps;
  return (req: Request, res: Response, next: NextFunction) => {
    void ensurePackageServerModulesCurrent().then(() => {
      const chain = modules.flatMap((item) => (item.router ? [item.router] : []));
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
