import { GIT_PACKAGE_ID } from '../../src/core/packages/gitPackage';
import { SETTINGS_PATH } from '../../src/server/config/settingsFile';
import { isPluginRuntimeEnabled } from '../../src/server/domain/package-domain/installStateRepository';
import { getDefaultPackageLifecycleCoordinator } from '../../src/server/services/package-runtime/packageLifecycle.service';
import { bootstrapPlatformSettingsCaches } from '../../src/server/services/settings/bootstrapPlatformSettings';
import { flushPlatformBlobWrites } from '../../src/server/services/settings/platformSettingsCache';
import { closeControlPlaneSequelize, getControlPlaneSequelize } from '../../src/server/db/controlPlaneSequelize';

async function main(): Promise<void> {
  await getControlPlaneSequelize().authenticate();
  await bootstrapPlatformSettingsCaches();

  if (!isPluginRuntimeEnabled(GIT_PACKAGE_ID)) {
    console.log(`${GIT_PACKAGE_ID} is not installed.`);
    return;
  }

  const lifecycle = getDefaultPackageLifecycleCoordinator();
  const result = await lifecycle.uninstall(GIT_PACKAGE_ID, 'admin', {
    uninstallOptionalRecords: false,
  });
  if (!result.success) {
    const details = result.details?.length ? `\n${result.details.join('\n')}` : '';
    throw new Error(`${result.error ?? 'Git workspace uninstall failed.'}${details}`);
  }
  console.log(`Uninstalled ${GIT_PACKAGE_ID}`);
}

void main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.stack || error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await flushPlatformBlobWrites();
    await closeControlPlaneSequelize();
  });