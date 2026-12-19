import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import type { PackageManifest } from '../../../core/packages/PackageManifestValidator';
import { packageDirs, readPackageIndex } from '../../../core/packages/PackageFileStore';
import { invalidateBaseInfoOptionsCache } from '../baseInfoOptionsCache';
import { createPackageInstallHookApi } from './packageInstallHookApi';
import { transpileSandboxSource } from './sandboxTranspile';
import { runInIsolate, type IsolateHostCapability } from '../../../core/api/isolate/isolatePool';
import {
  PACKAGE_ISOLATE_MEMORY_MB,
  PACKAGE_MODULE_SOURCE,
  clampPackageTimeoutMs,
  wrapPackageEntry,
} from './packageIsolate';

type PackageInstallHookRunResult =
  | { ok: true; executed: string[]; logs: string[] }
  | { ok: false; error: string; details?: string[] };

const DEFAULT_HOOK_TIMEOUT_MS = 30_000;

function normalizeZipEntryName(entryName: string): string {
  return entryName.replace(/\\/g, '/').replace(/^\.\//, '');
}

function resolveArtifactPath(packageId: string, version: string): string | null {
  const index = readPackageIndex();
  const entry = index.packages.find((pkg) => pkg.packageId === packageId);
  const versionEntry = entry?.versions.find((item) => item.version === version);
  if (!versionEntry?.artifactPath) return null;
  return path.join(packageDirs.root, versionEntry.artifactPath.replace(/\\/g, '/'));
}

function readSourceFromArtifact(artifactPath: string, entryPath: string): string | null {
  const zip = new AdmZip(artifactPath);
  const normalized = normalizeZipEntryName(entryPath);
  const entry = zip.getEntries().find((item) => normalizeZipEntryName(item.entryName) === normalized);
  if (!entry || entry.isDirectory) return null;
  return entry.getData().toString('utf8');
}

/**
 * Install hook surface on the isolate engine. The hook gets `module` / `exports` and calls its
 * default export with `api`: `api.baseInfo.insertNode(input)`, `api.navigation.addGroupWithItems(input)`
 * (host capabilities, scoped to the installing package exactly as `createPackageInstallHookApi` is)
 * and `api.log(...args)`. No `require`, no database or file access of its own.
 */
const INSTALL_HOOK_PRELUDE = String.raw`
(() => {
  const isolate = globalThis.__isolate;
  delete globalThis.__isolate;

  const api = {
    baseInfo: {
      insertNode: (input) => isolate.call('hook.baseInfo.insertNode', input),
    },
    navigation: {
      addGroupWithItems: (input) => isolate.call('hook.navigation.addGroupWithItems', input),
    },
    log: (...args) => {
      isolate.call('hook.log', args).catch(() => undefined);
    },
  };

  ${PACKAGE_MODULE_SOURCE}

  Object.assign(globalThis, { api });
})();
`;

const asRecord = (value: unknown): Record<string, unknown> => (
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
);

const createInstallHookCapabilities = (
  packageId: string,
  onLog: (line: string) => void,
): Record<string, IsolateHostCapability> => {
  const hostApi = createPackageInstallHookApi(packageId, onLog);
  return {
    'hook.baseInfo.insertNode': async (payload) => hostApi.baseInfo.insertNode(asRecord(payload)),
    'hook.navigation.addGroupWithItems': async (payload) => hostApi.navigation.addGroupWithItems(
      asRecord(payload) as unknown as Parameters<typeof hostApi.navigation.addGroupWithItems>[0],
    ),
    'hook.log': async (payload) => {
      hostApi.log(...(Array.isArray(payload) ? payload : [payload]));
      return null;
    },
  };
};

async function runSingleHook(
  packageId: string,
  hookId: string,
  source: string,
  entry: string,
  timeoutMs: number,
  onLog: (line: string) => void,
): Promise<void> {
  const compiledCode = await transpileSandboxSource(source, entry);
  const result = await runInIsolate(
    {
      label: 'Package install hook',
      prelude: INSTALL_HOOK_PRELUDE,
      code: wrapPackageEntry(compiledCode, { kind: 'Package install hook', callArgs: 'api' }),
      filename: `package-install-hook-${packageId}-${hookId}.js`,
      data: null,
      timeoutMs,
      memoryLimitMb: PACKAGE_ISOLATE_MEMORY_MB,
    },
    createInstallHookCapabilities(packageId, onLog),
  );
  if (!result.ok) {
    throw new Error(result.error);
  }
  if (result.stalled) {
    throw new Error('the hook never finished: it awaited something that can never complete.');
  }
}

/** Runs a package's (at most one, per manifest validation) install hook once during install(). */
export async function runPackageInstallHooks(
  packageId: string,
  version: string,
  manifest: PackageManifest,
): Promise<PackageInstallHookRunResult> {
  const hooks = manifest.capabilities.install_hooks;
  if (hooks.length === 0) {
    return { ok: true, executed: [], logs: [] };
  }

  const artifactPath = resolveArtifactPath(packageId, version);
  if (!artifactPath || !fs.existsSync(artifactPath)) {
    return { ok: false, error: `Artifact for package "${packageId}"@${version} was not found.` };
  }

  const executed: string[] = [];
  const logs: string[] = [];

  for (const hook of hooks) {
    const source = readSourceFromArtifact(artifactPath, hook.entry);
    if (!source) {
      return {
        ok: false,
        error: `Install hook entry "${hook.entry}" is missing from artifact.`,
        details: [hook.id],
      };
    }

    const timeoutMs = clampPackageTimeoutMs(hook.timeoutMs ?? DEFAULT_HOOK_TIMEOUT_MS);

    try {
      await runSingleHook(packageId, hook.id, source, hook.entry, timeoutMs, (line) => logs.push(`[${hook.id}] ${line}`));
      executed.push(hook.id);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        error: `Install hook "${hook.id}" failed: ${message}`,
        details: logs.length > 0 ? logs : undefined,
      };
    }
  }

  invalidateBaseInfoOptionsCache();

  return { ok: true, executed, logs };
}
