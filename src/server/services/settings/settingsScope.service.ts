import { buildPlatformSettingsExportPayload } from './platformSettingsCache';
import { readRuntimeSettings, writeSettingsObject, readSettingsObject } from '../../config/settingsFile';
import { getSecuritySettings, saveSecuritySettingsAsync } from '../../db/securitySettingsStore';
import { HttpError } from '../../errors/HttpError';
import { readConfiguredRootRedirect, type RootRedirectSource } from '../../http/rootRedirect';
import type { ActorContext } from '../../types/requestContext';
import { resolveActiveNodeCapabilities, resolveActiveNodeName } from '../../../shared/nodeCapabilities';
import { sanitizeSameOriginRootRedirect } from '../../../shared/lib/rootRedirectPath';
import type { SettingsNodeEnv } from '../../../shared/api/contracts/settings/authPolicy';

type NodeSettingsSnapshot = {
  nodeName: string;
  capabilities: string[];
  nodeEnv: SettingsNodeEnv;
  port: number;
  logLevel: string;
  disableHmr: boolean;
  hmrPort: number;
  appUrl: string | undefined;
  /** Saved fallback. Empty when Settings has no site-root path. */
  rootRedirect: string;
  /** Which source actually handles GET /. Deploy config wins over this form. */
  rootRedirectSource: RootRedirectSource;
  rootRedirectActive: string | null;
};

export const readNodeSettings = (settingsPath: string): NodeSettingsSnapshot => {
  const runtime = readRuntimeSettings(settingsPath);
  const redirect = readConfiguredRootRedirect(process.env, settingsPath);
  return {
    nodeName: resolveActiveNodeName(runtime.nodeName),
    capabilities: resolveActiveNodeCapabilities({ capabilities: runtime.capabilities }),
    nodeEnv: runtime.nodeEnv,
    port: runtime.port,
    logLevel: runtime.logLevel,
    disableHmr: runtime.disableHmr,
    hmrPort: runtime.hmrPort,
    appUrl: runtime.appUrl,
    rootRedirect: runtime.rootRedirect ?? '',
    rootRedirectSource: redirect.source,
    rootRedirectActive: redirect.target,
  };
};

export const mergeNodeSettings = (
  settingsPath: string,
  patch: Partial<NodeSettingsSnapshot>,
): NodeSettingsSnapshot => {
  // What a node offers is decided on the server itself, so a stolen admin account cannot open it (#316).
  if (patch.capabilities !== undefined) {
    throw new HttpError(403, 'Node capabilities change on the server: runtime.capabilities in settings.json or APPENDO_NODE_CAPABILITIES, then a restart.');
  }
  const settings = readSettingsObject(settingsPath);
  const runtime = readRuntimeSettings(settingsPath);
  const nextRuntime = {
    ...runtime,
    ...(patch.nodeName !== undefined ? { nodeName: patch.nodeName.trim() || runtime.nodeName } : {}),
    ...(patch.port !== undefined ? { port: patch.port } : {}),
    ...(patch.logLevel !== undefined ? { logLevel: patch.logLevel } : {}),
    ...(patch.disableHmr !== undefined ? { disableHmr: patch.disableHmr } : {}),
    ...(patch.hmrPort !== undefined ? { hmrPort: patch.hmrPort } : {}),
    ...(patch.appUrl !== undefined ? { appUrl: patch.appUrl } : {}),
  };
  if ('rootRedirect' in patch) {
    applyRootRedirectPatch(nextRuntime, patch.rootRedirect);
  }
  settings.runtime = nextRuntime;
  writeSettingsObject(settingsPath, settings);
  return readNodeSettings(settingsPath);
};

function applyRootRedirectPatch(runtime: { rootRedirect?: string }, raw: unknown): void {
  if (raw == null || (typeof raw === 'string' && raw.trim() === '')) {
    delete runtime.rootRedirect;
    return;
  }
  if (typeof raw !== 'string') {
    throw new HttpError(400, 'rootRedirect must be a same-origin path.');
  }
  const sanitized = sanitizeSameOriginRootRedirect(raw);
  if (!sanitized) {
    throw new HttpError(400, 'rootRedirect must be a same-origin path.');
  }
  runtime.rootRedirect = sanitized;
}

export const readPlatformSecuritySettings = (settingsPath: string) => {
  const security = getSecuritySettings(settingsPath);
  return {
    hasAccessTokenSecret: Boolean(security.accessTokenSecret),
    hasRefreshTokenSecret: Boolean(security.refreshTokenSecret),
    accessTokenSecretPreview: security.accessTokenSecret.slice(0, 4) + '…',
    refreshTokenSecretPreview: security.refreshTokenSecret.slice(0, 4) + '…',
  };
};

export const updatePlatformSecuritySettings = async (
  settingsPath: string,
  payload: { accessTokenSecret?: string; refreshTokenSecret?: string },
  actor: ActorContext | null,
) => {
  const current = getSecuritySettings(settingsPath);
  const next = {
    accessTokenSecret: payload.accessTokenSecret?.trim() || current.accessTokenSecret,
    refreshTokenSecret: payload.refreshTokenSecret?.trim() || current.refreshTokenSecret,
  };
  await saveSecuritySettingsAsync(next, actor?.userId ?? null);
  return readPlatformSecuritySettings(settingsPath);
};

const exportPlatformSettings = () => ({
  version: 1 as const,
  exportedAt: new Date().toISOString(),
  platform: buildPlatformSettingsExportPayload(),
});

const importPlatformSettings = async (
  payload: { platform?: Record<string, unknown> },
  actor: ActorContext | null,
): Promise<{ imported: string[] }> => {
  const { replaceCachedPlatformBlob } = await import('./platformSettingsCache');
  const imported: string[] = [];
  const platform = payload.platform;
  if (!platform || typeof platform !== 'object') {
    return { imported };
  }

  for (const [key, value] of Object.entries(platform)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      continue;
    }
    await replaceCachedPlatformBlob(
      key as import('../../../shared/api/contracts/settings/scopes').PlatformBlobSectionKey,
      value as Record<string, unknown>,
      actor?.userId ?? null,
    );
    imported.push(key);
  }

  return { imported };
};
