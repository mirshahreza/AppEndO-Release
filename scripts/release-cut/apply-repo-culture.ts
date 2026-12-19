/**
 * Apply repo private-vertical culture keys into the settings file and the control plane.
 * Admin cultureOverrides are left in place by the installer.
 * This replaces the manual post-deploy persist-vertical-culture-keys step.
 * It refuses the legacy MembersV2 host and does not print connection strings.
 *
 *   APPENDO_SETTINGS_PATH=/path/to/settings.json npm run culture:apply
 */
import fs from 'node:fs';
import { assertSettingsTextIsNotLegacy, redactSecrets } from './cultureSettingsDiff';
import { resolveSettingsPath } from './readSettingsForCultureReport';
import { closeControlPlaneSequelize } from '../../src/server/db/controlPlaneSequelize';

async function main(): Promise<void> {
  const settingsPath = resolveSettingsPath();
  if (!fs.existsSync(settingsPath)) {
    throw new Error(`Settings file not found: ${settingsPath}`);
  }
  assertSettingsTextIsNotLegacy(fs.readFileSync(settingsPath, 'utf8'));
  process.env.APPENDO_SETTINGS_PATH = settingsPath;
  const { ensureControlPlaneInitialized } = await import('../../src/server/db/controlPlaneInit');
  const { installVerticalCultureKeys } = await import('../vertical-phase3/verticalCultureKeysInstall');
  try {
    await ensureControlPlaneInitialized(settingsPath, { ensureSchema: false, seedSampleData: false });
    const { keyCount } = await installVerticalCultureKeys();
    console.log(`Applied ${keyCount} repo culture key(s). Admin overrides were kept.`);
  } finally {
    await closeControlPlaneSequelize();
  }
}

main().catch((error: unknown) => {
  const text = error instanceof Error ? error.message : String(error);
  console.error(redactSecrets(text));
  process.exitCode = 1;
});
