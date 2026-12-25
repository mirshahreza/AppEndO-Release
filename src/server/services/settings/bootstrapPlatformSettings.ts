import { SETTINGS_PATH } from '../../config/settingsFile';
import { backfillBootstrapAdminAuditFields } from '../../db/controlPlaneSeed';
import { loadSecuritySettings } from '../../db/securitySettingsStore';
import { ensureCredentialVaultTable } from '../../domain/security/credentialVault/credentialVaultSequelizeModel';
import { ensureBootstrapAdminUser } from '../../domain/users/userRepository';
import { initializeAppSettingsCache } from './appSettingsCache';
import {
  initializePlatformSettingsCache,
  reloadPlatformSettingsCacheFromDatabase,
} from './platformSettingsCache';
import { readPlatformBlobSeedsFromExample } from './platformSettingsSeed';

/**
 * Bootstrap platform-wide settings into DB-backed caches (install, setup, full runtime).
 * The session secrets are read from the credential vault, so its table must exist: `tablesReady` says when.
 */
export async function bootstrapPlatformSettingsCaches(
  settingsPath: string = SETTINGS_PATH,
  tablesReady: () => Promise<unknown> = () => ensureCredentialVaultTable(),
): Promise<void> {
  const adminActorId = await ensureBootstrapAdminUser();
  const seeds = readPlatformBlobSeedsFromExample();
  await Promise.all([
    initializePlatformSettingsCache(seeds, adminActorId),
    initializeAppSettingsCache(adminActorId),
  ]);
  await tablesReady();
  await loadSecuritySettings(settingsPath);
  await backfillBootstrapAdminAuditFields(adminActorId);
}

export async function reloadAllPlatformSettingsCaches(
  settingsPath: string = SETTINGS_PATH,
  tablesReady: () => Promise<unknown> = () => ensureCredentialVaultTable(),
): Promise<void> {
  await reloadPlatformSettingsCacheFromDatabase();
  await initializeAppSettingsCache();
  await tablesReady();
  await loadSecuritySettings(settingsPath);
}
