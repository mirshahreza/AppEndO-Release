import fs from 'node:fs';
import path from 'node:path';
import type { Request, RequestHandler } from 'express';
import { parseDeploySecretsFile } from '../../../scripts/deploy/bootstrapPlan';
import {
  rootRedirectLoginLocation,
  sanitizeSameOriginRootRedirect,
} from '../../shared/lib/rootRedirectPath';
import { readSettingsObject, resolveActiveSettingsPath } from '../config/settingsFile';
import { isInstallComplete } from '../db/installSettingsStore';
import { tryAttachAuth } from '../middleware/auth.middleware';
import { getRequestPathname } from '../utils/requestPaths';

const APPENDO_ROOT_REDIRECT_ENV = 'APPENDO_ROOT_REDIRECT';

export type RootRedirectSource = 'environment' | 'secrets-file' | 'settings' | 'unset';

export type ResolvedRootRedirect = {
  /** Null when unset or the chosen source is not a same-origin path. */
  target: string | null;
  source: RootRedirectSource;
};

const warnedSources = new Set<string>();

type SecretsRedirectCache = {
  filePath: string;
  mtimeMs: number;
  value: string | undefined;
};

let secretsRedirectCache: SecretsRedirectCache | null = null;

export function clearRootRedirectCacheForTests(): void {
  secretsRedirectCache = null;
  warnedSources.clear();
}

function warnIgnoredRootRedirect(source: string): void {
  if (warnedSources.has(source)) return;
  warnedSources.add(source);
  console.warn(
    `[root-redirect] Ignoring ${source} because it is not a same-origin path. Clear it to keep the built-in home.`,
  );
}

function readRuntimeRootRedirect(settingsPath: string): string | undefined {
  const settings = readSettingsObject(settingsPath);
  const runtime = settings.runtime;
  if (!runtime || typeof runtime !== 'object' || Array.isArray(runtime)) return undefined;
  const value = (runtime as { rootRedirect?: unknown }).rootRedirect;
  return typeof value === 'string' ? value : undefined;
}

function readSecretsFileRootRedirect(env: NodeJS.ProcessEnv): string | undefined {
  const fileArg = env.APPENDO_DEPLOY_SECRETS_FILE?.trim();
  if (!fileArg) return undefined;
  const filePath = path.resolve(fileArg);
  let mtimeMs = 0;
  try {
    mtimeMs = fs.statSync(filePath).mtimeMs;
  } catch {
    return undefined;
  }
  if (
    secretsRedirectCache
    && secretsRedirectCache.filePath === filePath
    && secretsRedirectCache.mtimeMs === mtimeMs
  ) {
    return secretsRedirectCache.value;
  }
  try {
    const parsed = parseDeploySecretsFile(fs.readFileSync(filePath, 'utf8'));
    secretsRedirectCache = { filePath, mtimeMs, value: parsed.rootRedirect };
    return parsed.rootRedirect;
  } catch {
    secretsRedirectCache = { filePath, mtimeMs, value: undefined };
    if (!warnedSources.has('secrets-file-read')) {
      warnedSources.add('secrets-file-read');
      console.warn('[root-redirect] Could not read rootRedirect from APPENDO_DEPLOY_SECRETS_FILE.');
    }
    return undefined;
  }
}

function pickSource(
  raw: string | undefined,
  source: Exclude<RootRedirectSource, 'unset'>,
  warnLabel: string,
): ResolvedRootRedirect | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const target = sanitizeSameOriginRootRedirect(raw);
  if (!target) warnIgnoredRootRedirect(warnLabel);
  return { target, source };
}

/**
 * Deploy config wins over the saved Settings value.
 * A present but invalid value does not fall through to the next source.
 */
function resolveRootRedirectTarget(input: {
  envValue: string | undefined;
  secretsValue: string | undefined;
  settingsValue: string | undefined;
}): ResolvedRootRedirect {
  return pickSource(input.envValue, 'environment', APPENDO_ROOT_REDIRECT_ENV)
    ?? pickSource(input.secretsValue, 'secrets-file', 'APPENDO_DEPLOY_SECRETS_FILE rootRedirect')
    ?? pickSource(input.settingsValue, 'settings', 'settings.json runtime.rootRedirect')
    ?? { target: null, source: 'unset' };
}

export function readConfiguredRootRedirect(
  env: NodeJS.ProcessEnv = process.env,
  settingsPath: string = resolveActiveSettingsPath(),
): ResolvedRootRedirect {
  return resolveRootRedirectTarget({
    envValue: env[APPENDO_ROOT_REDIRECT_ENV],
    secretsValue: readSecretsFileRootRedirect(env),
    settingsValue: readRuntimeRootRedirect(settingsPath),
  });
}

type RootRedirectMiddlewareOptions = {
  resolve?: () => ResolvedRootRedirect;
  isInstallComplete?: () => boolean;
  isAuthenticated?: (req: Request) => boolean;
};

export function createRootRedirectMiddleware(
  options: RootRedirectMiddlewareOptions = {},
): RequestHandler {
  const resolve = options.resolve ?? (() => readConfiguredRootRedirect());
  const installComplete = options.isInstallComplete
    ?? (() => isInstallComplete(resolveActiveSettingsPath()));
  const isAuthenticated = options.isAuthenticated ?? ((req: Request) => tryAttachAuth(req));

  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    if (getRequestPathname(req) !== '/') {
      next();
      return;
    }
    if (!installComplete()) {
      next();
      return;
    }
    const { target } = resolve();
    if (!target || /[\r\n]/.test(target)) {
      next();
      return;
    }
    const location = isAuthenticated(req) ? target : rootRedirectLoginLocation(target);
    res.statusCode = 302;
    res.setHeader('Location', location);
    res.setHeader('Cache-Control', 'no-store');
    res.end();
  };
}
