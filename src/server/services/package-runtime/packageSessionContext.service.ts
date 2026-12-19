import type { CapabilitySessionContextKey } from '../../../core/packages/PackageManifestValidator';
import { logger } from '../../../core/logging/Logger';
import {
  invalidateAllSessionContexts,
  invalidateSessionContextForUsers,
} from '../attributes/sessionContextCache';
import type { MergedContextEntry } from '../attributes/sessionContextTypes';
import {
  ensurePackageServerModulesCurrent,
  getLoadedPackageServerModules,
  type LoadedPackageServerModule,
} from './packageServerModuleRuntime.service';

/**
 * Session-context keys added by installed packages (#30).
 *
 * A package declares its keys in `capabilities.session_context` and supplies the values from a server
 * module (`sessionContext.user` / `sessionContext.application`). Values are read only when a user's
 * session context is rebuilt and then live in the session-context cache, so readers (Data API,
 * Record Policy refs, server functions, the client store) never reach the package on the hot path.
 *
 * Keys are namespaced so a package cannot override platform keys or another package's keys:
 * `user.pkg.<packageId>.<key>` for user scope, `app.pkg.<packageId>.<key>` for application scope.
 */

const SCOPE_PREFIX: Record<CapabilitySessionContextKey['scope'], string> = {
  user: 'user.pkg',
  application: 'app.pkg',
};

export function packageSessionContextKey(
  packageId: string,
  scope: CapabilitySessionContextKey['scope'],
  key: string,
): string {
  return `${SCOPE_PREFIX[scope]}.${packageId}.${key}`;
}

/** Application-scope values, once per package version and process until invalidated. */
const applicationValues = new Map<string, Promise<Record<string, unknown>>>();

const applicationCacheKey = (packageId: string, version: string): string => `${packageId}@${version}`;

type PackageGroup = {
  packageId: string;
  version: string;
  keys: CapabilitySessionContextKey[];
  modules: LoadedPackageServerModule[];
};

function groupByPackage(modules: readonly LoadedPackageServerModule[]): PackageGroup[] {
  const groups = new Map<string, PackageGroup>();
  for (const item of modules) {
    if (!item.sessionContext || item.sessionContextKeys.length === 0) continue;
    const group = groups.get(item.packageId) ?? {
      packageId: item.packageId,
      version: item.version,
      keys: item.sessionContextKeys,
      modules: [],
    };
    group.modules.push(item);
    groups.set(item.packageId, group);
  }
  return [...groups.values()];
}

async function collectValues(
  group: PackageGroup,
  pick: (item: LoadedPackageServerModule) => (() => unknown) | null,
): Promise<Record<string, unknown>> {
  const values: Record<string, unknown> = {};
  for (const item of group.modules) {
    const call = pick(item);
    if (!call) continue;
    const result = await call();
    if (result && typeof result === 'object' && !Array.isArray(result)) {
      Object.assign(values, result);
    }
  }
  return values;
}

function loadApplicationValues(group: PackageGroup): Promise<Record<string, unknown>> {
  const cacheKey = applicationCacheKey(group.packageId, group.version);
  let pending = applicationValues.get(cacheKey);
  if (!pending) {
    pending = collectValues(group, (item) => {
      const provider = item.sessionContext?.application;
      return provider ? () => provider({ packageId: group.packageId, version: group.version }) : null;
    });
    // A failed read is not kept: the next rebuild tries again.
    pending.catch(() => applicationValues.delete(cacheKey));
    applicationValues.set(cacheKey, pending);
  }
  return pending;
}

function toEntries(
  group: PackageGroup,
  scope: CapabilitySessionContextKey['scope'],
  values: Record<string, unknown>,
): Record<string, MergedContextEntry> {
  const entries: Record<string, MergedContextEntry> = {};
  for (const declared of group.keys) {
    if (declared.scope !== scope) continue;
    const value = values[declared.key];
    if (value === undefined) continue;
    entries[packageSessionContextKey(group.packageId, scope, declared.key)] = {
      value,
      visibility: declared.visibility,
    };
  }
  return entries;
}

/** Entries every enabled package adds for this user; a failing package is logged and skipped. */
export async function buildPackageSessionContextEntries(input: {
  userId: number;
  roles: string[];
}): Promise<Record<string, MergedContextEntry>> {
  await ensurePackageServerModulesCurrent();
  const merged: Record<string, MergedContextEntry> = {};
  for (const group of groupByPackage(getLoadedPackageServerModules())) {
    try {
      const hasApplicationKeys = group.keys.some((key) => key.scope === 'application');
      const hasUserKeys = group.keys.some((key) => key.scope === 'user');
      if (hasApplicationKeys) {
        Object.assign(merged, toEntries(group, 'application', await loadApplicationValues(group)));
      }
      if (hasUserKeys) {
        const userValues = await collectValues(group, (item) => {
          const provider = item.sessionContext?.user;
          return provider
            ? () => provider({ packageId: group.packageId, version: group.version, userId: input.userId, roles: input.roles })
            : null;
        });
        Object.assign(merged, toEntries(group, 'user', userValues));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn('PackageSessionContext', `Session context of ${group.packageId} failed: ${message}`, {
        packageId: group.packageId,
      });
    }
  }
  return merged;
}

/**
 * For package server modules (`appendo-host:`): call after changing data a user-scope value comes from.
 * Those users get fresh values on their next request.
 */
export async function invalidatePackageUserSessionContext(userIds: number[]): Promise<void> {
  await invalidateSessionContextForUsers(userIds);
}

/**
 * For package server modules (`appendo-host:`): call after changing data an application-scope value
 * comes from. Every user gets the fresh value on their next request.
 */
export async function invalidatePackageApplicationSessionContext(packageId: string): Promise<void> {
  for (const cacheKey of [...applicationValues.keys()]) {
    if (cacheKey.startsWith(`${packageId}@`)) applicationValues.delete(cacheKey);
  }
  await invalidateAllSessionContexts();
}

export function __resetPackageSessionContextForTests(): void {
  applicationValues.clear();
}
