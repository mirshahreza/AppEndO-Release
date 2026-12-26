import { type Express, type Router } from 'express';
import { createPlatformAssetStaticHandler } from './app';
import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import { createEdgeDbQueryExecutor } from '../core/database/EdgeDbRouter';
import { initPinoRuntime, shutdownLogPersistence } from '../core/logging/PinoRuntime';
import { logger } from '../core/logging/Logger';
import { sanitizeMethodLogConfigs } from './utils/httpLogging';
import { PROJECT_STANDARDS } from '../config/projectStandards';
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
  getPackageWorkspaceAssetsRootPath,
} from './services/package/packageWorkspaceAssets.service';
import { ensurePwaAssetsDir, getPwaAssetsRootPath } from './services/pwaAssets.service';
import { ensureWebFontsAssetsDir, getWebFontsAssetsRootPath } from './services/platform/platformWebFonts.service';
import { PACKAGE_WORKSPACE_ASSETS_URL_PREFIX } from '../shared/lib/packageWorkspaceAssets';
import { PWA_PLATFORM_ASSETS_URL_PREFIX } from '../shared/lib/pwaAssets';
import { WEB_FONTS_PLATFORM_ASSETS_URL_PREFIX } from '../shared/lib/platformWebFonts';
import { env } from './config/env';
import { readRuntimeSettings, resolveListenPort } from './config/settingsFile';
import { getDataSourcesFromSettings } from './db/dataSourcesStore';
import { closeControlPlanePool, initControlPlanePool } from './db/controlPlane';
import { closeControlPlaneSequelize } from './db/controlPlaneSequelize';
import {
  applyApplicationSettingsRuntime,
  type ApplicationSettingsRuntimeSlice,
} from './applyApplicationSettingsRuntime';
import { ensureBuiltinPwaPublicAssets } from './bootstrapBuiltinPwaPublicAssets';
import { ensureControlPlaneBootDataAndCaches } from './parallelControlPlaneBoot';
import { installedServerVerticals } from './verticals/installedServerVerticals';
import { ensureControlPlaneFeatureTables } from './db/ensureControlPlaneFeatureTables';
import { ensureControlPlaneInitialized } from './db/controlPlaneInit';
import { ensureDevSimpleAuthSettings } from './setup/greenfieldInstall';
import { initComponentUsagePersistence } from './services/component-usage/componentUsagePersistence.service';
import { shutdownComponentUsagePersistence } from './services/component-usage/componentUsagePersistence.service';
import { readControlPlaneDatabaseSettings } from './db/controlPlaneDatabase';
import { ensurePlatformOpsDashboards } from './domain/platform-ops-dashboards/seedPlatformOpsDashboards';
import { createUserRateLimiter } from './middleware/rateLimit';
import { requireAuth, tryAttachAuth } from './middleware/auth.middleware';
import { registerDynamicPublicApiResolver, resolveApiExposure } from './middleware/apiExposureGuard';
import { installedApiExposureRules } from './verticals/installedApiExposureRules';
import { resolvePackageApiRoute } from './services/package-runtime/packageApiRuntime.service';
import { pageProfileRequestMiddleware } from './middleware/pageProfile.middleware';
import { wrapEdgeDbQueryExecutorWithPerf } from './domain/perf/wrapEdgeDbQueryExecutor';
import { mountAiRoutes } from './routes/ai.routes';
import { mountEuaRoutes } from './routes/eua.routes';
import { mountAuthRoutes } from './routes/auth.routes';
import { mountBaseInfoRoutes } from './routes/base-info.routes';
import { mountScopeMembershipsRoutes } from './routes/scope-memberships.routes';
import { mountRecordPolicyAdminRoutes } from './routes/record-policy-admin.routes';
import { mountCacheRoutes } from './routes/cache.routes';
import { mountSqlConsoleRoutes } from './routes/sql-console.routes';
import { mountIdeaFoundryRoutes } from './routes/idea-foundry.routes';
import { mountDevToolbarRoutes } from './routes/dev-toolbar.routes';
import { mountHttpConnectionRoutes } from './routes/http-connections.routes';
import { mountFileManagerRoutes } from './routes/file-manager.routes';
import { mountComponentDesignerRoutes } from './routes/component-designer.routes';
import { mountComponentUsageRoutes } from './routes/component-usage.routes';
import { mountAccessAssistantRoutes } from './routes/access-assistant.routes';
import { mountWorkflowsRoutes } from './routes/workflows.routes';
import { mountWorkflowRuntimeRoutes } from './routes/workflow-runtime.routes';
import { mountWorkflowWorkItemsRoutes } from './routes/workflow-work-items.routes';
import { mountWorkflowProofRoutes } from './routes/workflow-proof.routes';
import { mountWorkflowHooksRoutes } from './routes/workflow-hooks.routes';
import { mountUserNotificationsRoutes } from './routes/user-notifications.routes';
import { mountUserMessageDispatchesRoutes } from './routes/user-message-dispatches.routes';
import { mountAdminUserMessageDispatchesRoutes } from './routes/admin-user-message-dispatches.routes';
import { mountPersonalInboxRoutes } from './routes/personal-inbox.routes';
import { mountDirectMessagesRoutes } from './routes/direct-messages.routes';
import { mountWorkItemDelegationRulesRoutes } from './routes/work-item-delegation-rules.routes';
import { mountWorkItemSavedFiltersRoutes } from './routes/work-item-saved-filters.routes';
import { mountWorkflowBusinessHoursCalendarRoutes } from './routes/workflow-business-hours-calendar.routes';
import { ensureReservedScheduledStartFunctionRegistered } from './domain/workflow/publication/bindingAdapters/scheduleBindingAdapter';
import { registerCoreActionPack } from './domain/workflow/actions/corePack';
import { mountDataSourcesRoutes } from './routes/data-sources.routes';
import { mountDashboardCanvasRoutes, mountDataSourcePivotRoute } from './routes/dashboard-canvas.routes';
import { mountDbEnrichmentRoutes } from './routes/db-enrichment.routes';
import { mountVerifiedQueriesRoutes } from './routes/verified-queries.routes';
import { mountMcpClientsRoutes } from './routes/mcp-clients.routes';
import { mountMyGrantsRoutes } from './routes/my-grants.routes';
import { mountMySchedulesRoutes } from './routes/my-schedules.routes';
import { mountDocumentsRoutes } from './routes/documents.routes';
import { mountMyMemoryRoutes } from './routes/my-memory.routes';
import { mountAiAgentsRoutes } from './routes/ai-agents.routes';
import { mountAiCostRoutes } from './routes/ai-cost.routes';
import { mountMyChatsRoutes } from './routes/my-chats.routes';
import { mountDataApiRoutes } from './routes/data-api.routes';
import { mountServerFunctionRoutes } from './routes/server-functions.routes';
import { mountFunctionsRoutes } from './routes/functions.routes';
import {
  configureDeferredMethodLogConfigs,
  createSystemRouteDiscovery,
  registerRouteDiscoveryApp,
} from './utils/serverRouteDiscoveryRegistry';
import { mountLogsRoutes } from './routes/logs.routes';
import { mountRecordEventsRoutes } from './routes/record-events.routes';
import { mountRetentionRoutes } from './routes/retention.routes';
import { mountPackagesRoutes } from './routes/packages.routes';
import { mountLibrariesRoutes } from './routes/libraries.routes';
import { mountPackageMarketRoutes } from './routes/package-market.routes';
import { mountProfileRoutes } from './routes/profile.routes';
import { mountSettingsRoutes } from './routes/settings.routes';
import { mountSettingsAttributesRoutes } from './routes/settings-attributes.routes';
import { mountPwaRoutes } from './routes/pwa.routes';
import { mountUsersRoutes } from './routes/users.routes';
import { mountApiCatalogRoutes } from './routes/api-catalog.routes';
import { mountApiCatalogOAuthCallbackRoute, mountApiCatalogUserRoutes } from './routes/api-catalog-user.routes';
import { createManagedFunctionProxyMiddleware } from './middleware/managedFunctionProxy.middleware';
import { createPackageApiProxyMiddleware } from './middleware/packageApiProxy.middleware';
import { createPackageServerModulesMiddleware } from './services/package-runtime/packageServerModuleRuntime.service';
import { managedFunctionRouteRegistry } from './services/managedFunctionRouteRegistry';
import { builtinFunctionRegistry } from './services/builtinFunctionRegistry.service';
import { mountInstallRoutes } from './routes/install.routes';
import { mountJobsRoutes } from './routes/jobs.routes';
import { mountSchedulerRoutes } from './routes/scheduler.routes';
import { mountAppearancePresetRoutes } from './routes/appearance-presets.routes';
import { mountAppearanceRoutes } from './routes/appearance.routes';
import { mountSlotsRoutes } from './routes/slots.routes';
import { mountSampleMockRoutes } from './routes/sample-mock.routes';
import { mountDataExportRoutes } from './routes/data-export.routes';
import { mountDashboardRoutes } from './routes/dashboard.routes';
import { mountDocsRoutes } from './routes/docs.routes';
import { mountMcpRoutes } from './routes/mcp.routes';
import { mountPlatformRoutes } from './routes/platform.routes';
import { mountPlatformWebFontsRoutes } from './routes/platformWebFonts.routes';
import { mountPackageRoutes } from './routes/package.routes';
import { mountBootRoutes } from './routes/boot.routes';
import { mountReleaseInfoRoutes } from './routes/releaseInfo.routes';
import { mountFeedbackRoutes } from './routes/feedback.routes';
import { mountRouteLoadingRoutes } from './routes/routeLoading.routes';
import { openApiSpecService } from './services/openApiSpec.service';
import {
  configureClusterBackgroundWorkers,
  startClusterBackgroundWorkersIfAllowed,
} from './services/background-workers/clusterBackgroundWorkers';
import { isBackgroundWorkersStartEnabled } from './services/background-workers/workerStartGate';
import { reloadAllPlatformSettingsCaches } from './services/settings/bootstrapPlatformSettings';
import { getCachedLogDbPersistenceSettings } from './services/settings/appSettingsCache';
import {
  applyAppSettingsRuntimeEffects,
  readAppLoggingSettings,
} from './services/settings/appSettings.service';
import { preloadAllRoleAttributesCache, invalidateAllRoleAttributes } from './services/attributes/roleAttributesCache';
import { ensureExperienceRegistryCleanupInBackground } from './services/platform/experienceRoutePropagation.service';
import { loadConfigurableProfileFields } from './services/attributes/profileFields';
import { readPgPoolConfigFromSettings } from './setup/installDatabase';
import { resolveActiveNodeCapabilities, resolveActiveNodeName, type NodeCapability } from '../shared/nodeCapabilities';
import { createNodeCapabilityMiddleware } from './middleware/nodeCapability.middleware';
import { pruneNodeRoutes } from './utils/pruneNodeRoutes';
import { mountReadyRoute } from './routes/ready.routes';
import { runDeferredServerRuntimeWarmup, runDeferredServerRuntimeWarmupSafe } from './deferredServerRuntimeWarmup';
export type { FullServerRuntime } from './serverBootstrapInitialize';
export { initializeFullServerRuntime, rebindControlPlanePool } from './serverBootstrapInitialize';
import type { FullServerRuntime } from './serverBootstrapInitialize';
import { rebindControlPlanePool } from './serverBootstrapInitialize';

/** Rebind pools and in-memory caches after install completes on an already-running full server. */
export async function refreshServerRuntimeAfterInstall(settingsPath: string): Promise<void> {
  console.log('[AppEndO] Install complete — refreshing in-memory server runtime (no restart).');

  const cpPool = await rebindControlPlanePool(settingsPath);
  await ensureControlPlaneInitialized(settingsPath, { ensureSchema: false });
  await closeControlPlaneSequelize();
  const tablesReady = ensureControlPlaneFeatureTables(settingsPath);
  await Promise.all([tablesReady, reloadAllPlatformSettingsCaches(settingsPath, () => tablesReady)]);
  initComponentUsagePersistence();
  await ensureDevSimpleAuthSettings(null);

  await shutdownComponentUsagePersistence();
  await shutdownLogPersistence();
  initPinoRuntime(cpPool, getCachedLogDbPersistenceSettings());

  await applyApplicationSettingsRuntime(settingsPath);

  ensurePlatformRegistryDirs();
  invalidatePlatformRuntimeConfig();
  await runDeferredServerRuntimeWarmup(settingsPath);
  void ensurePlatformOpsDashboards(settingsPath).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn('Server', `Ops dashboard seed after install failed: ${message}`);
  });

  await invalidateAllRoleAttributes();
  await preloadAllRoleAttributesCache();
  await loadConfigurableProfileFields();

  applyAppSettingsRuntimeEffects();
  await warmFullServerRouteCaches();

  logger.info('Server', 'Install wizard finished — server runtime refreshed.');
  console.log('[AppEndO] Server runtime refreshed after install.');
}

/**
 * Public labels that live outside the static rules: package API manifest entries with
 * `auth: "public"` and server functions whose access control is public (issue #290).
 */
function registerFullRuntimePublicApiResolvers(): void {
  registerDynamicPublicApiResolver({
    source: 'package-api',
    attachOptionalAuth: false,
    isPublic: (method, pathname) => (resolvePackageApiRoute(method, pathname)?.api.auth ?? 'admin') === 'public',
  });
  registerDynamicPublicApiResolver({
    source: 'builtin-function',
    attachOptionalAuth: true,
    isPublic: async (method, pathname) => {
      await builtinFunctionRegistry.ensureLoaded();
      return builtinFunctionRegistry.isPublicBuiltInRoute(method, pathname);
    },
  });
  registerDynamicPublicApiResolver({
    source: 'managed-function',
    attachOptionalAuth: true,
    isPublic: async (method, pathname) => {
      await managedFunctionRouteRegistry.ensureLoaded();
      return managedFunctionRouteRegistry.isPublicManagedRoute(method, pathname);
    },
  });
}

type MountFullServerRoutesOptions = {
  parentApp: Express;
  includeInstallRoutes?: boolean;
  includeCoreApiEndpoints?: boolean;
  /** Dev early-listen path — skip routes already mounted by `mountEarlyListenRoutes`. */
  listenCriticalRoutesMounted?: boolean;
};

export async function mountFullServerRoutes(
  target: Express | Router,
  runtime: FullServerRuntime,
  options: MountFullServerRoutesOptions,
): Promise<void> {
  const { settingsPath, cpPool, edgeDbQuery, aiSettings, schedulerSettings, loggingSettings, port, capabilities, nodeName } = runtime;
  const {
    parentApp,
    includeInstallRoutes = true,
    includeCoreApiEndpoints = true,
    listenCriticalRoutesMounted = false,
  } = options;
  // Install promotion passes an API Router; normal boot passes the root Express app — same mount surface.
  const routeHost = target as Express;

  if (!aiSettings.enabled) {
    logger.warn('Server', 'AI is disabled in settings.json ai block.');
  } else if (aiSettings.models.filter((model) => model.enabled).length === 0) {
    logger.warn('Server', 'No enabled AI models are configured in settings.json.');
  }

  if (includeCoreApiEndpoints && !listenCriticalRoutesMounted) {
    routeHost.get('/api/health', (_req, res) => {
      res.json({
        status: 'ok',
        nodeName,
        capabilities,
      });
    });

    mountReadyRoute(routeHost, {
      pool: cpPool,
      settingsPath,
      capabilities,
      nodeName,
    });

    if (!listenCriticalRoutesMounted) {
      routeHost.get('/api/project-standards', (_req, res) => {
        res.json({ success: true, resource: PROJECT_STANDARDS });
      });
    }
  }

  const aiChatRateLimiter = createUserRateLimiter({
    keyPrefix: 'ai-chat',
    maxPerMinute: aiSettings.chatRateLimitPerMinute,
  });
  const euaRateLimiter = createUserRateLimiter({
    keyPrefix: 'eua-field-assist',
    maxPerMinute: aiSettings.chatRateLimitPerMinute,
  });

  if (!listenCriticalRoutesMounted) {
    routeHost.use('/api', pageProfileRequestMiddleware);
    mountAuthRoutes(routeHost);
    mountBootRoutes(routeHost, { settingsPath });
    mountReleaseInfoRoutes(routeHost);
    mountRouteLoadingRoutes(routeHost, settingsPath);
    if (includeInstallRoutes) {
      mountInstallRoutes(routeHost, { settingsPath });
    }
  }

  mountFeedbackRoutes(routeHost, settingsPath);

  routeHost.use('/api', createNodeCapabilityMiddleware(capabilities));

  routeHost.use('/api', createPackageApiProxyMiddleware({ activeCapabilities: capabilities }));

  registerFullRuntimePublicApiResolvers();

  // Session gate. Public endpoints are labeled in src/server/config/apiExposure.ts, the verticals'
  // publicApiRules, package API manifests (auth: "public") and server function access control;
  // everything else needs a session (issue #290). The front guard in bootstrap.ts already
  // classified most requests; install promotion mounts here without it, so classify again.
  const apiExposureRules = installedApiExposureRules();
  routeHost.use('/api', async (req, res, next) => {
    const decision = await resolveApiExposure(req, apiExposureRules);
    if (decision.exposure === 'public') {
      if (decision.attachOptionalAuth) tryAttachAuth(req);
      next();
      return;
    }
    requireAuth(req, res, next);
  });

  // Trusted package server modules (capabilities.server_modules), behind the session gate.
  routeHost.use(createPackageServerModulesMiddleware({ settingsPath, edgeDbQuery }));

  mountProfileRoutes(routeHost);
  mountUsersRoutes(routeHost);
  mountApiCatalogRoutes(routeHost, { settingsPath, aiChatRateLimiter });
  mountApiCatalogUserRoutes(routeHost);
  mountApiCatalogOAuthCallbackRoute(routeHost);
  mountBaseInfoRoutes(routeHost);
  mountScopeMembershipsRoutes(routeHost);
  mountRecordPolicyAdminRoutes(routeHost);
  mountDataSourcesRoutes(routeHost, { settingsPath, edgeDbQuery });
  mountDashboardCanvasRoutes(routeHost);
  mountDataSourcePivotRoute(routeHost);
  mountDbEnrichmentRoutes(routeHost, { settingsPath, edgeDbQuery });
  mountVerifiedQueriesRoutes(routeHost);
  mountDataApiRoutes(routeHost, { settingsPath, edgeDbQuery });
  mountFunctionsRoutes(routeHost, {
    discoverSystemRoutes: createSystemRouteDiscovery({ includePreviewCode: true }),
  });
  mountServerFunctionRoutes(routeHost, {
    edgeDbQuery,
    settingsPath,
    discoverSystemRoutes: createSystemRouteDiscovery({ includePreviewCode: true }),
  });
  // #31 decision 22 — every signed-in user; before mountAiRoutes (user, developer and admin routers).
  mountMyMemoryRoutes(routeHost);
  mountMyGrantsRoutes(routeHost);
  mountMcpClientsRoutes(routeHost);
  mountMySchedulesRoutes(routeHost);
  mountDocumentsRoutes(routeHost);
  // #31 decision 28 — cost dashboard and budgets (admins), my usage (every user); before mountAiRoutes.
  mountAiCostRoutes(routeHost, { settingsPath });
  // #242 — agents and skills and the admin's settings for them; before mountAiRoutes.
  mountAiAgentsRoutes(routeHost);
  // #31 decision 27 — delete and export one's own chats; the rest of /api/ai/chats is in mountAiRoutes.
  mountMyChatsRoutes(routeHost);
  mountAiRoutes(routeHost, { settingsPath, aiChatRateLimiter, edgeDbQuery });
  mountEuaRoutes(routeHost, { euaRateLimiter });
  mountPackagesRoutes(routeHost, {
    discoverSystemRoutes: createSystemRouteDiscovery(),
    settingsPath,
    edgeDbQuery,
  });
  mountLibrariesRoutes(routeHost);
  mountPackageMarketRoutes(routeHost);
  routeHost.use(PACKAGE_WORKSPACE_ASSETS_URL_PREFIX, createPlatformAssetStaticHandler(getPackageWorkspaceAssetsRootPath()));
  routeHost.use(PWA_PLATFORM_ASSETS_URL_PREFIX, createPlatformAssetStaticHandler(getPwaAssetsRootPath()));
  routeHost.use(WEB_FONTS_PLATFORM_ASSETS_URL_PREFIX, createPlatformAssetStaticHandler(getWebFontsAssetsRootPath()));
  mountComponentDesignerRoutes(routeHost, { serverPort: port });
  mountComponentUsageRoutes(routeHost);
  mountAccessAssistantRoutes(routeHost, {
    discoverSystemRoutes: createSystemRouteDiscovery({ includePreviewCode: true }),
  });
  mountWorkflowsRoutes(routeHost);
  mountWorkflowRuntimeRoutes(routeHost);
  mountWorkflowWorkItemsRoutes(routeHost);
  mountWorkflowProofRoutes(routeHost);
  mountWorkflowHooksRoutes(routeHost);
  mountUserNotificationsRoutes(routeHost);
  mountUserMessageDispatchesRoutes(routeHost);
  mountAdminUserMessageDispatchesRoutes(routeHost);
  mountPersonalInboxRoutes(routeHost, settingsPath);
  mountDirectMessagesRoutes(routeHost, settingsPath);
  mountWorkItemDelegationRulesRoutes(routeHost);
  mountWorkItemSavedFiltersRoutes(routeHost);
  mountWorkflowBusinessHoursCalendarRoutes(routeHost);
  mountCacheRoutes(routeHost);
  mountSqlConsoleRoutes(routeHost);
  mountIdeaFoundryRoutes(routeHost);
  mountDevToolbarRoutes(routeHost);
  mountHttpConnectionRoutes(routeHost);
  mountFileManagerRoutes(routeHost);
  mountLogsRoutes(routeHost, { settingsPath });
  for (const vertical of installedServerVerticals) {
    await vertical.mountRoutes?.(routeHost);
  }
  mountRecordEventsRoutes(routeHost);
  mountRetentionRoutes(routeHost);
  mountSettingsRoutes(routeHost, { settingsPath });
  mountSettingsAttributesRoutes(routeHost);
  if (!listenCriticalRoutesMounted) {
    mountPwaRoutes(routeHost, { settingsPath });
  }
  mountJobsRoutes(routeHost);
  mountSchedulerRoutes(routeHost, { settingsPath });
  mountAppearancePresetRoutes(routeHost);
  mountAppearanceRoutes(routeHost);
  mountSlotsRoutes(routeHost);
  mountSampleMockRoutes(routeHost);
  mountDataExportRoutes(routeHost);
  mountDashboardRoutes(routeHost, { settingsPath });
  mountPlatformWebFontsRoutes(routeHost);
  if (!listenCriticalRoutesMounted) {
    mountPlatformRoutes(routeHost);
  }
  mountPackageRoutes(routeHost);
  openApiSpecService.configure({
    discoverSystemRoutes: createSystemRouteDiscovery({ includePreviewCode: true }),
  });
  mountDocsRoutes(routeHost);
  mountMcpRoutes(routeHost);

  logger.setMethodConfigs(sanitizeMethodLogConfigs(loggingSettings.methodConfigs));
  configureDeferredMethodLogConfigs(loggingSettings.methodConfigs);

  routeHost.use(createManagedFunctionProxyMiddleware(edgeDbQuery, {
    activeCapabilities: capabilities,
    settingsPath,
  }));

  routeHost.use('/api', (_req, res) => {
    res.status(404).json({ success: false, error: 'API route not found.' });
  });

  const leftOut = pruneNodeRoutes(parentApp, capabilities);
  if (leftOut > 0) {
    console.log(`[AppEndO] This node (${capabilities.join(', ')}) leaves out ${leftOut} API routes`);
  }
  registerRouteDiscoveryApp(parentApp);
}

export async function warmFullServerRouteCaches(): Promise<void> {
  try {
    await managedFunctionRouteRegistry.ensureLoaded();
    await builtinFunctionRegistry.ensureLoaded();
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn('Server', `Managed function route cache warm-up failed: ${message}`);
  }
}

export function startFullServerBackgroundWorkers(runtime: FullServerRuntime): void {
  if (!runtime.capabilities.includes('worker')) {
    logger.info('Server', 'Background job worker and scheduler tick are disabled — worker capability is off.');
    return;
  }

  // Idempotent one-shot (not a recurring worker). Register even while slot-switch has
  // cluster workers paused, so the reserved function exists before the first scheduler tick.
  void ensureReservedScheduledStartFunctionRegistered().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn('Server', `Failed to register reserved Workflow scheduled-start function: ${message}`);
  });

  configureClusterBackgroundWorkers(runtime);
  startClusterBackgroundWorkersIfAllowed();
}

/**
 * Background boot work must not race the first SPA paint. Empirically, starting
 * workers/cleanup ~15s after listen still pinned multi‑GB RAM and froze /api/boot
 * on Windows. Keep the quiet window long enough for a full first page load.
 */
const POST_LISTEN_BACKGROUND_DELAY_MS = 60_000;

export function startPostListenBackgroundTasks(runtime: FullServerRuntime): void {
  for (const vertical of installedServerVerticals) vertical.afterListen?.();
  runDeferredServerRuntimeWarmupSafe(runtime.settingsPath);

  void ensurePlatformOpsDashboards(runtime.settingsPath).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn('Server', `Ops dashboard bootstrap failed: ${message}`);
  });

  // Slot switch starts the new process with .appendo-workers-disabled. Watch
  // immediately so workers can start as soon as the flag is removed after traffic moves,
  // without waiting out the first-paint delay below.
  if (!isBackgroundWorkersStartEnabled()) {
    startFullServerBackgroundWorkers(runtime);
  }

  console.log(
    `[AppEndO] Background workers (jobs/scheduler/route caches) start in ${POST_LISTEN_BACKGROUND_DELAY_MS / 1000}s…`,
  );
  setTimeout(() => {
    startFullServerBackgroundWorkers(runtime);
    void warmFullServerRouteCaches();
    // Experience registry cleanup can be heavy (DB + mount sync). Run last / separately.
    setTimeout(() => {
      ensureExperienceRegistryCleanupInBackground();
    }, 30_000);
    // Code embeddings stay behind CODE_EMBEDDINGS_ENABLED (status-only when off).
    void import('../shared/api/contracts/ai/codeEmbeddingsGate')
      .then(async ({ CODE_EMBEDDINGS_ENABLED }) => {
        if (!CODE_EMBEDDINGS_ENABLED) return;
        const { warmLocalEmbeddingsModelInBackground } = await import(
          '../core/ai/providers/localEmbeddingsModelLifecycle'
        );
        warmLocalEmbeddingsModelInBackground();
      })
      .catch(() => {
        // Gate module missing would be a build bug; ignore warm failure.
      });
  }, POST_LISTEN_BACKGROUND_DELAY_MS);
}
