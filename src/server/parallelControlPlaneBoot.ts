import { ensureControlPlaneFeatureTables } from './db/ensureControlPlaneFeatureTables';
import { ensureControlPlaneInitialized } from './db/controlPlaneInit';
import { readControlPlaneDatabaseSettings } from './db/controlPlaneDatabase';
import { env } from './config/env';
import { installedServerVerticals } from './verticals/installedServerVerticals';
import { ensureDevSimpleAuthSettings } from './setup/greenfieldInstall';
import {
  initComponentUsagePersistence,
} from './services/component-usage/componentUsagePersistence.service';
import { bootstrapPlatformSettingsCaches } from './services/settings/bootstrapPlatformSettings';
import { preloadAllRoleAttributesCache } from './services/attributes/roleAttributesCache';

/**
 * Control-plane reference data + Sequelize feature tables + platform settings caches.
 * Feature DDL and platform cache bootstrap are independent after reference init — run in parallel.
 */
export async function ensureControlPlaneBootDataAndCaches(settingsPath: string): Promise<void> {
  console.log('[AppEndO] Ensuring control-plane reference data…');
  await ensureControlPlaneInitialized(settingsPath, { ensureSchema: false });
  console.log('[AppEndO] Loading platform and application settings caches…');
  const tablesReady = ensureControlPlaneFeatureTables(settingsPath);
  await Promise.all([tablesReady, bootstrapPlatformSettingsCaches(settingsPath, () => tablesReady)]);

  const prebuildCultureBundles = async (): Promise<void> => {
    try {
      const { prebuildPlatformCultureTranslationBundles } = await import(
        './services/platform/platformCultureTranslations.service'
      );
      await prebuildPlatformCultureTranslationBundles(settingsPath);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[AppEndO] Culture bundle prebuild failed: ${message}`);
    }
  };
  if (env.isProduction) {
    await prebuildCultureBundles();
  } else {
    // First iq/ir requests may build one bundle on demand; post-listen overlap is fine in dev.
    void prebuildCultureBundles();
  }

  const { provider } = readControlPlaneDatabaseSettings(settingsPath);
  for (const vertical of installedServerVerticals) vertical.afterControlPlaneBootData?.({ provider });

  initComponentUsagePersistence();
  await ensureDevSimpleAuthSettings(null);
  console.log('[AppEndO] Warming roles catalog cache…');
  await preloadAllRoleAttributesCache();
  console.log('[AppEndO] Platform settings caches ready.');
}
