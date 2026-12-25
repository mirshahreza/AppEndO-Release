import { readRuntimeSettings, writeSettingsObject, readSettingsObject } from '../../config/settingsFile';
import { getAuthSecrets, JWT_SECRET_MIN_LENGTH } from '../../config/authSecrets';
import { saveSecuritySettingsAsync } from '../../db/securitySettingsStore';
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

export const readPlatformSecuritySettings = () => {
  const secrets = getAuthSecrets();
  return {
    hasAccessTokenSecret: Boolean(secrets.accessTokenSecret),
    hasRefreshTokenSecret: Boolean(secrets.refreshTokenSecret),
  };
};

/** Rotates the session signing secrets: everyone has to sign in again. */
export const updatePlatformSecuritySettings = async (
  payload: { accessTokenSecret?: unknown; refreshTokenSecret?: unknown },
  actor: ActorContext | null,
) => {
  const current = getAuthSecrets();
  const read = (value: unknown, fallback: string): string => {
    const secret = typeof value === 'string' ? value.trim() : '';
    if (!secret) return fallback;
    if (secret.length < JWT_SECRET_MIN_LENGTH) {
      throw new HttpError(400, `A session secret must be at least ${JWT_SECRET_MIN_LENGTH} characters.`);
    }
    return secret;
  };
  const next = {
    accessTokenSecret: read(payload.accessTokenSecret, current.accessTokenSecret),
    refreshTokenSecret: read(payload.refreshTokenSecret, current.refreshTokenSecret),
  };
  if (next.accessTokenSecret === next.refreshTokenSecret) {
    throw new HttpError(400, 'The two session secrets must be different.');
  }
  await saveSecuritySettingsAsync(next, actor?.userId ?? null);
  return readPlatformSecuritySettings();
};
