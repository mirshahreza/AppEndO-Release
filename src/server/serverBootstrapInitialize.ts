import type { Pool } from 'pg';
import { createEdgeDbQueryExecutor } from '../core/database/EdgeDbRouter';
import { initPinoRuntime, shutdownLogPersistence } from '../core/logging/PinoRuntime';
import {
  ensureFunctionStoreDirs,
} from '../core/functions/FunctionFileStore';
import {
  ensurePackageStorageDirs,
} from '../core/packages/PackageFileStore';
import {
  ensurePlatformRegistryDirs,
} from '../core/platform-registry/PlatformRegistryFileStore';
import { invalidatePlatformRuntimeConfig } from './services/platform/platformRuntimeConfig.service';
import { ensureDesignerStoragePaths } from './domain/component-designer/storage';
import {
  ensurePackageWorkspaceAssetsDir,
} from './services/package/packageWorkspaceAssets.service';
import { ensurePwaAssetsDir } from './services/pwaAssets.service';
import { ensureBootstrapAdminPassword } from './db/bootstrapAdminPassword';
import { ensureWebFontsAssetsDir } from './services/platform/platformWebFonts.service';
import { readRuntimeSettings, resolveListenPort } from './config/settingsFile';
import { getDataSourcesFromSettings } from './db/dataSourcesStore';
import { closeControlPlanePool, initControlPlanePool } from './db/controlPlane';
import {
  applyApplicationSettingsRuntime,
  type ApplicationSettingsRuntimeSlice,
} from './applyApplicationSettingsRuntime';
import { ensureBuiltinPwaPublicAssets } from './bootstrapBuiltinPwaPublicAssets';
import { ensureControlPlaneBootDataAndCaches } from './parallelControlPlaneBoot';
import { ensureControlPlaneFeatureTables } from './db/ensureControlPlaneFeatureTables';
import { ensureControlPlaneInitialized } from './db/controlPlaneInit';
import { ensureDevSimpleAuthSettings } from './setup/greenfieldInstall';
import { initComponentUsagePersistence } from './services/component-usage/componentUsagePersistence.service';
import { shutdownComponentUsagePersistence } from './services/component-usage/componentUsagePersistence.service';
import { closeControlPlaneSequelize, getControlPlaneSequelize } from './db/controlPlaneSequelize';
import { createControlPlanePgPool } from './db/controlPlanePgPool';
import { readControlPlaneDatabaseSettings } from './db/controlPlaneDatabase';
import { wrapEdgeDbQueryExecutorWithPerf } from './domain/perf/wrapEdgeDbQueryExecutor';
import { registerCoreActionPack } from './domain/workflow/actions/corePack';
import { initializeEndoApprovalRecords } from './services/ai/endoApprovalRecords';
import { resolveActiveNodeCapabilities, resolveActiveNodeName, type NodeCapability } from '../shared/nodeCapabilities';
import { setActiveNodeCapabilities } from './services/node/activeNode';
import { getCachedLogDbPersistenceSettings } from './services/settings/appSettingsCache';
import { installedServerVerticals } from './verticals/installedServerVerticals';
import {
  applyAppSettingsRuntimeEffects,
  readAppLoggingSettings,
} from './services/settings/appSettings.service';

export type FullServerRuntime = {
  settingsPath: string;
  cpPool?: Pool;
  edgeDbQuery: ReturnType<typeof createEdgeDbQueryExecutor>;
  aiSettings: ApplicationSettingsRuntimeSlice['aiSettings'];
  schedulerSettings: ApplicationSettingsRuntimeSlice['schedulerSettings'];
  loggingSettings: ReturnType<typeof readAppLoggingSettings>;
  port: number;
  capabilities: NodeCapability[];
  nodeName: string;
};

const connectControlPlane = async (settingsPath: string): Promise<Pool | undefined> => {
  const dbSettings = readControlPlaneDatabaseSettings(settingsPath);
  console.log(`[AppEndO] Connecting to control plane (${dbSettings.provider})…`);
  await getControlPlaneSequelize().authenticate();
  const cpPool = createControlPlanePgPool(dbSettings);
  if (cpPool) {
    initControlPlanePool(cpPool);
    await cpPool.query('SELECT 1');
  }
  return cpPool;
};

function scheduleBuiltinPwaPublicAssets(): void {
  setImmediate(() => {
    ensureBuiltinPwaPublicAssets();
  });
}

export async function initializeFullServerRuntime(settingsPath: string): Promise<FullServerRuntime> {
  const cpPool = await connectControlPlane(settingsPath);
  await ensureControlPlaneBootDataAndCaches(settingsPath);
  initPinoRuntime(cpPool, getCachedLogDbPersistenceSettings());
  console.log('[AppEndO] Database ready.');
  // The empty-database bootstrap leaves an admin stub with no usable password. Give it one
  // (APPENDO_ADMIN_PASSWORD, or a one-time generated password printed once); a real password is kept.
  await ensureBootstrapAdminPassword();

  registerCoreActionPack();
  // #31 — EndO approvals are work items in the Personal Inbox.
  initializeEndoApprovalRecords();

  const { aiSettings, schedulerSettings } = await applyApplicationSettingsRuntime(settingsPath);

  ensureFunctionStoreDirs();
  ensureDesignerStoragePaths();
  ensurePackageWorkspaceAssetsDir();
  ensurePwaAssetsDir();
  ensureWebFontsAssetsDir();
  scheduleBuiltinPwaPublicAssets();
  ensurePackageStorageDirs();
  ensurePlatformRegistryDirs();
  const { reconcileHomeShellWhenHomePortalClaimStale } = await import(
    './services/package-runtime/packageHomePortalClaim.service'
  );
  await reconcileHomeShellWhenHomePortalClaimStale();
  let runtimeConfigHandledByVertical = false;
  for (const vertical of installedServerVerticals) {
    if (await vertical.onBootstrapInitialize?.()) runtimeConfigHandledByVertical = true;
  }
  if (!runtimeConfigHandledByVertical) {
    invalidatePlatformRuntimeConfig();
  }

  const edgeDbQuery = wrapEdgeDbQueryExecutorWithPerf(createEdgeDbQueryExecutor({
    getDataSources: () => getDataSourcesFromSettings(settingsPath),
  }));

  applyAppSettingsRuntimeEffects();
  const loggingSettings = readAppLoggingSettings();
  const runtime = readRuntimeSettings(settingsPath);
  const capabilities = resolveActiveNodeCapabilities({ capabilities: runtime.capabilities });
  setActiveNodeCapabilities(capabilities);
  const nodeName = resolveActiveNodeName(runtime.nodeName);

  return {
    settingsPath,
    cpPool,
    edgeDbQuery,
    aiSettings,
    schedulerSettings,
    loggingSettings,
    port: resolveListenPort(runtime),
    capabilities,
    nodeName,
  };
}

/** Reconnect the process-global control-plane connections from settings.json. */
export async function rebindControlPlanePool(settingsPath: string): Promise<Pool | undefined> {
  await closeControlPlanePool();
  await closeControlPlaneSequelize();
  return connectControlPlane(settingsPath);
}
