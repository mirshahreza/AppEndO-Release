import {
  loadAuthSecrets,
  usesDefaultJwtSecrets,
  type SecuritySettings,
} from '../config/authSecrets';
import { buildDefaultRuntimeSettings, readRuntimeSettings } from '../config/settingsFile';
import { CREDENTIAL_MASTER_KEY_ENV } from '../domain/security/credentialVault/credentialCrypto';
import {
  getPlatformSecret,
  PLATFORM_SECURITY_OWNER_TYPE,
  PLATFORM_SETTINGS_OWNER_ID,
  setPlatformSecret,
} from '../domain/security/credentialVault/platformSettingsVault';
import { getCachedPlatformBlob, isPlatformSettingsCacheInitialized } from '../services/settings/platformSettingsCache';
import { writePlatformBlobAsync } from '../services/settings/platformSettingsStore';

/**
 * #327 L6 — the secrets that sign every session live in the credential vault, never in a readable settings row.
 *
 * Without a master key a development vault derives its own key from the access token secret, so there the
 * secrets cannot be inside it: they stay in the `security` settings row until a master key is set.
 * Production needs the master key; the vault refuses to work without it. A production build started on a
 * development database (`appendo run-local`) reads what development stored.
 */
const vaultHoldsSecrets = (): boolean => (
  Boolean(process.env[CREDENTIAL_MASTER_KEY_ENV]?.trim())
  || (process.env.NODE_ENV === 'production' && process.env.APPENDO_LOCAL_PROD_PUBLISH !== '1')
);

const PURPOSES = {
  accessTokenSecret: 'access_token_secret',
  refreshTokenSecret: 'refresh_token_secret',
} as const satisfies Record<keyof SecuritySettings, string>;

const textOf = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const readBlob = (): SecuritySettings | null => {
  const blob = isPlatformSettingsCacheInitialized() ? getCachedPlatformBlob('security') : undefined;
  const accessTokenSecret = textOf(blob?.accessTokenSecret);
  const refreshTokenSecret = textOf(blob?.refreshTokenSecret);
  if (!accessTokenSecret && !refreshTokenSecret) return null;
  const defaults = buildDefaultRuntimeSettings();
  return {
    accessTokenSecret: accessTokenSecret || defaults.accessTokenSecret,
    refreshTokenSecret: refreshTokenSecret || defaults.refreshTokenSecret,
  };
};

export const getSecuritySettingsFromRuntime = (settingsPath: string): SecuritySettings => {
  const runtime = readRuntimeSettings(settingsPath);
  return {
    accessTokenSecret: runtime.accessTokenSecret,
    refreshTokenSecret: runtime.refreshTokenSecret,
  };
};

const readVault = async (): Promise<SecuritySettings | null> => {
  const [accessTokenSecret, refreshTokenSecret] = await Promise.all([
    getPlatformSecret(PLATFORM_SECURITY_OWNER_TYPE, PLATFORM_SETTINGS_OWNER_ID, PURPOSES.accessTokenSecret),
    getPlatformSecret(PLATFORM_SECURITY_OWNER_TYPE, PLATFORM_SETTINGS_OWNER_ID, PURPOSES.refreshTokenSecret),
  ]);
  return accessTokenSecret && refreshTokenSecret ? { accessTokenSecret, refreshTokenSecret } : null;
};

/** The vault first, then the row is emptied: a stop in between loses nothing and is repeated at the next start. */
const storeInVault = async (secrets: SecuritySettings, actorId: number | null): Promise<void> => {
  for (const name of ['accessTokenSecret', 'refreshTokenSecret'] as const) {
    await setPlatformSecret(PLATFORM_SECURITY_OWNER_TYPE, PLATFORM_SETTINGS_OWNER_ID, PURPOSES[name], secrets[name]);
  }
  if (readBlob()) await writePlatformBlobAsync('security', {}, actorId);
};

/**
 * Makes the stored secrets the active ones. Plaintext still in the settings row is moved to the vault once;
 * moving empties the row, so anything found there was written later than the vault and wins.
 */
export const loadSecuritySettings = async (settingsPath: string): Promise<void> => {
  const blob = readBlob();
  const file = getSecuritySettingsFromRuntime(settingsPath);
  if (!vaultHoldsSecrets()) {
    loadAuthSecrets(blob ?? file);
    return;
  }

  if (blob && !usesDefaultJwtSecrets(blob)) {
    await storeInVault(blob, null);
    loadAuthSecrets(blob);
    return;
  }
  const stored = await readVault();
  if (stored) {
    loadAuthSecrets(stored);
    return;
  }
  // First start: the secrets written to settings.json for this server. Placeholders are never stored.
  if (!usesDefaultJwtSecrets(file)) await storeInVault(file, null);
  loadAuthSecrets(file);
};

/** Replaces the secrets. Every session signed with the old ones ends. */
export const saveSecuritySettingsAsync = async (
  security: SecuritySettings,
  actorId: number | null,
): Promise<void> => {
  const secrets = {
    accessTokenSecret: security.accessTokenSecret.trim(),
    refreshTokenSecret: security.refreshTokenSecret.trim(),
  };
  if (vaultHoldsSecrets()) {
    await storeInVault(secrets, actorId);
  } else {
    await writePlatformBlobAsync('security', secrets, actorId);
  }
  loadAuthSecrets(secrets);
};
