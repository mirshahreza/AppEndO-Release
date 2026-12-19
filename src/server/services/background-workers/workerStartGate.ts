import fs from 'node:fs';
import path from 'node:path';

/** Filename in the process working directory (a deploy slot dir on the server). */
export const WORKERS_DISABLED_FLAG_NAME = '.appendo-workers-disabled';

/** Set to 0 / off / false / disabled / no to keep cluster workers off for the life of the process. */
export const BACKGROUND_WORKERS_ENV = 'APPENDO_BACKGROUND_WORKERS';

/** Optional absolute or relative path override for the disable flag file. */
export const BACKGROUND_WORKERS_FLAG_PATH_ENV = 'APPENDO_WORKERS_DISABLED_PATH';

const ENV_OFF_VALUES = new Set(['0', 'off', 'false', 'disabled', 'no']);

export const isEnvDisablingBackgroundWorkers = (
  env: NodeJS.ProcessEnv = process.env,
): boolean => {
  const raw = String(env[BACKGROUND_WORKERS_ENV] ?? '').trim().toLowerCase();
  return ENV_OFF_VALUES.has(raw);
};

export const resolveWorkersDisabledFlagPath = (
  cwd = process.cwd(),
  env: NodeJS.ProcessEnv = process.env,
): string => {
  const override = String(env[BACKGROUND_WORKERS_FLAG_PATH_ENV] ?? '').trim();
  if (override) {
    return path.resolve(cwd, override);
  }
  return path.join(cwd, WORKERS_DISABLED_FLAG_NAME);
};

export const isWorkersDisabledFlagPresent = (flagPath: string): boolean => {
  try {
    return fs.existsSync(flagPath);
  } catch {
    return false;
  }
};

/**
 * Whether this process may start (or keep running) cluster-wide background workers.
 * The env var is a hard off. The flag file can be removed later to turn workers on
 * without restarting (used by the slot-switch script after traffic moves).
 */
export const isBackgroundWorkersStartEnabled = (options?: {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
}): boolean => {
  const env = options?.env ?? process.env;
  if (isEnvDisablingBackgroundWorkers(env)) {
    return false;
  }
  const flagPath = resolveWorkersDisabledFlagPath(options?.cwd ?? process.cwd(), env);
  return !isWorkersDisabledFlagPresent(flagPath);
};
