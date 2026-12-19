import { createRequire } from 'module';
import path from 'path';
import AdmZip from 'adm-zip';
import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { packageDirs, readPackageIndex } from '../../../core/packages/PackageFileStore';
import type { CapabilityServerModule } from '../../../core/packages/PackageManifestValidator';
import { logger } from '../../../core/logging/Logger';
import { getEnabledInstalledVersionsMap } from '../../domain/package-domain/installStateRepository';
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
 * Each bundle exports `mount(router, context)` and registers its Express routes on the router it is
 * given. One middleware, mounted once at boot behind the session gate, forwards requests to those
 * routers. It rebuilds them when the set of enabled package versions changes, so install, enable,
 * disable and uninstall take effect without a restart.
 */

export type PackageServerModuleContext = {
  packageId: string;
  version: string;
  settingsPath: string;
  edgeDbQuery?: EdgeDbQueryFn;
};

type PackageServerModuleExports = {
  mount?: (router: Router, context: PackageServerModuleContext) => void | Promise<void>;
};

type LoadedModule = { packageId: string; version: string; moduleId: string; router: Router };

type RuntimeDeps = { settingsPath: string; edgeDbQuery?: EdgeDbQueryFn };

const RELOAD_CHECK_INTERVAL_MS = 2_000;
const platformRequire = createRequire(path.join(process.cwd(), 'package.json'));

function resolveArtifactPath(packageId: string, version: string): string | null {
  const entry = readPackageIndex().packages.find((pkg) => pkg.packageId === packageId);
  const versionEntry = entry?.versions.find((item) => item.version === version);
  if (!versionEntry?.artifactPath) return null;
  return path.join(packageDirs.root, versionEntry.artifactPath.replace(/\\/g, '/'));
}

function readServerModules(zip: AdmZip): CapabilityServerModule[] {
  const manifestEntry = zip.getEntry('package.json');
  if (!manifestEntry) return [];
  const manifest = JSON.parse(manifestEntry.getData().toString('utf8')) as {
    capabilities?: { server_modules?: CapabilityServerModule[] };
  };
  return Array.isArray(manifest.capabilities?.server_modules) ? manifest.capabilities.server_modules : [];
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
  for (const serverModule of readServerModules(zip)) {
    const entry = zip.getEntry(serverModule.entry.replace(/\\/g, '/'));
    if (!entry) {
      throw new Error(`Server module entry "${serverModule.entry}" is missing from ${packageId}@${version}.`);
    }
    const code = entry.getData().toString('utf8');
    const filename = `package-server-module/${packageId}@${version}/${serverModule.entry}`;
    const exports = evaluateServerModuleBundle(code, await preloadHostModules(code), filename);
    if (typeof exports.mount !== 'function') {
      throw new Error(`Server module "${serverModule.id}" of ${packageId} must export mount(router, context).`);
    }
    const router = Router();
    await exports.mount(router, { packageId, version, ...deps });
    loaded.push({ packageId, version, moduleId: serverModule.id, router });
  }
  return loaded;
}

function enabledSignature(enabled: Map<string, string>): string {
  return [...enabled.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([id, v]) => `${id}@${v}`).join('|');
}

export function createPackageServerModulesMiddleware(deps: RuntimeDeps): RequestHandler {
  let modules: LoadedModule[] = [];
  let signature: string | null = null;
  let lastCheckAt = 0;
  let reloading: Promise<void> | null = null;

  const reload = async (enabled: Map<string, string>, nextSignature: string): Promise<void> => {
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
    modules = next;
    signature = nextSignature;
    if (next.length > 0) {
      logger.info('PackageServerModules', `Mounted ${next.length} package server module(s).`, {
        modules: next.map((item) => `${item.packageId}:${item.moduleId}`),
      });
    }
  };

  const ensureCurrent = async (): Promise<void> => {
    const now = Date.now();
    if (signature !== null && now - lastCheckAt < RELOAD_CHECK_INTERVAL_MS) return;
    lastCheckAt = now;
    const enabled = getEnabledInstalledVersionsMap();
    const nextSignature = enabledSignature(enabled);
    if (nextSignature === signature) return;
    reloading ??= reload(enabled, nextSignature).finally(() => {
      reloading = null;
    });
    await reloading;
  };

  return (req: Request, res: Response, next: NextFunction) => {
    void ensureCurrent().then(() => {
      const chain = [...modules];
      const step = (index: number, error?: unknown): void => {
        if (error) {
          next(error);
          return;
        }
        const current = chain[index];
        if (!current) {
          next();
          return;
        }
        current.router(req, res, (nextError?: unknown) => step(index + 1, nextError));
      };
      step(0);
    }, next);
  };
}
