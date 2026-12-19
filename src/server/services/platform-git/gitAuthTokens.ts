import type { GitAuthSettings } from '../../../shared/api/contracts/git/types';

/** Resolves PAT from env key or inline token on persisted git auth settings. */
export const resolveGitToken = (auth: GitAuthSettings): string => {
  const envKey = auth.tokenEnvKey?.trim();
  if (envKey) {
    const fromEnv = String(process.env[envKey] ?? '').trim();
    if (fromEnv) {
      return fromEnv;
    }
  }
  return auth.token?.trim() ?? '';
};