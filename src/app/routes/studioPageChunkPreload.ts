import type { PlatformRuntimeConfig } from '../../shared/api/contracts/platform/types';
import {
  buildPackageUiModuleUrl,
  parsePackagePageLoaderRef,
} from '../../shared/api/contracts/package-manifest/extensionUiRoutes';
import { getPageModuleByKey } from '../platform/platformConfigHelpers';
import { warmPackagePageModuleUrl } from '../platform/PackagePageModule';

const CORE_PAGE_CHUNK_PRELOAD: Record<string, () => Promise<unknown>> = {
  'core:Dashboard': () => import('../../features/dashboard/DashboardPage'),
  'core:Users': () => import('../../widgets/users/UsersPage'),
  'core:Roles': () => import('../../features/roles/RolesPage'),
  'core:ComponentDesigner': () => import('../../features/component-designer/ComponentDesignerPage'),
  'core:PackageManager': () => import('../../features/packages/PackageManagerPage'),
  'core:Libraries': () => import('../../features/libraries/LibrariesPage'),
  'core:BaseComponents': () => import('../../features/base-components/BaseComponentsPage'),
  'core:Appearance': () => import('../../features/appearance/AppearancePage'),
  'core:DevReference': () => import('../../features/dev-reference/DevReferencePage'),
  'core:Settings': () => import('../../features/settings/SettingsPage'),
  'core:ServerFunctions': () => import('../../features/server-functions/ServerFunctionsPage'),
  'core:DataStudio': () => import('../../widgets/data-studio/DataStudioPage'),
  'core:DataSources': () => import('../../features/data-sources/DataSourcesPage'),
  'core:SqlConsole': () => Promise.all([
    import('../../features/sql-console/SqlConsolePage'),
    import('../../shared/ui/monacoEditorReactLoader').then((module) => module.loadMonacoEditorReactModule()),
  ]),
  'core:DbEnrichment': () => import('../../features/db-enrichment/DbEnrichmentPage'),
  'core:Workbooks': () => import('../../features/workbooks/WorkbooksPage'),
  'core:MyWorkbooks': () => import('../../features/workbooks/MyWorkbooksPage'),
  'core:IdeaFoundry': () => import('../../features/idea-foundry/IdeaFoundryPage'),
  'core:ApiTalk': () => import('../../features/api-talk/ApiTalkPage'),
  'core:Cache': () => import('../../features/cache'),
  'core:FileManager': () => import('../../features/file-manager/FileManagerPage'),
  'core:Logs': () => import('../../features/logs/LogsPage'),
  'core:ClientDiagnostics': () => import('../../features/client-diagnostics/ClientDiagnosticsPage'),
  'core:RecordEvents': () => import('../../features/record-events/RecordEventsPage'),
  'core:Jobs': () => import('../../widgets/background-tasks/BackgroundTasksPage'),
  'core:Workflows': () => import('../../features/workflows/WorkflowsPage'),
  'core:MyInbox': () => import('./MyInboxPage'),
  'core:MyFeedback': () => import('../../features/feedback/MyFeedbackPage'),
  'core:FeedbackInbox': () => import('../../features/feedback/FeedbackInboxPage'),
  'core:PageCommentsHub': () => import('../../features/feedback/PageCommentsHubPage'),
  'core:ScheduledTasks': () => import('../../features/scheduled-tasks/ScheduledTasksPage'),
  'core:BaseInfo': () => import('../../features/base-info/BaseInfoPage'),
  'core:OrganizationChart': () => import('../../features/org-geo/OrganizationChartPage'),
  'core:GeographicDivisions': () => import('../../features/org-geo/GeographicDivisionsPage'),
  'core:ChatHistory': () => import('../../features/chat-history/ChatHistoryPage'),
  'core:InAppNotifications': () => import('../../features/in-app-notifications/InAppNotificationsPage'),
  'core:MyApis': () => import('../../features/my-apis/MyApisPage'),
  'core:PlatformPortals': () => import('../../widgets/portal-navigations/PlatformPortalsPage'),
  'core:PlatformNavigations': () => import('../../features/platform-navigations/PlatformNavigationsPage'),
  'core:PlatformTransfer': () => import('../../features/platform-transfer/PlatformTransferPage'),
};

const warmedPageKeys = new Set<string>();

/** Hard cap so idle prefetch cannot walk the whole menu. */
const IDLE_WARM_PAGE_LIMIT = 4;

const pendingIdlePageKeys = new Set<string>(['dashboard']);
let idleWarmupScheduled = false;
let idleWarmConfig: { config: PlatformRuntimeConfig; version: string; activePageKey?: string } | null = null;

/**
 * After first paint, prefetch a few likely next routes (dashboard plus the first
 * visible menu keys registered before the idle callback). Hover/focus still warms
 * the link under the pointer.
 */
export function scheduleIdleStudioPageWarmup(
  config: PlatformRuntimeConfig,
  platformRuntimeVersion: string,
  activePageKey: string | undefined,
  likelyPageKeys: readonly string[] = [],
): void {
  if (typeof window === 'undefined') {
    return;
  }
  const activeModule = activePageKey?.trim()
    ? getPageModuleByKey(config, activePageKey.trim())
    : undefined;
  // Package pages (e.g. private-vertical member grids) are already heavy — skip idle chunk walks.
  if (shouldSkipIdleStudioPageChunkWarmup(config, activePageKey)) {
    return;
  }
  idleWarmConfig = { config, version: platformRuntimeVersion, activePageKey };
  for (const pageKey of likelyPageKeys) {
    const trimmed = pageKey.trim();
    if (trimmed) pendingIdlePageKeys.add(trimmed);
  }
  if (idleWarmupScheduled) {
    return;
  }
  idleWarmupScheduled = true;

  const run = () => {
    const planned = idleWarmConfig;
    if (!planned) return;
    const active = planned.activePageKey?.trim();
    let warmed = 0;
    for (const pageKey of pendingIdlePageKeys) {
      if (warmed >= IDLE_WARM_PAGE_LIMIT) break;
      if (pageKey === active) continue;
      preloadStudioPageChunk(planned.config, planned.version, pageKey);
      warmed += 1;
    }
  };

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 4_000 });
  } else {
    globalThis.setTimeout(run, 2_000);
  }
}

/** Idle menu warmup only — active-route preload still runs for designer/package pages. */
function shouldSkipIdleStudioPageChunkWarmup(
  config: PlatformRuntimeConfig,
  pageKey: string | undefined,
): boolean {
  const trimmedKey = pageKey?.trim();
  if (!trimmedKey) {
    return true;
  }
  const module = getPageModuleByKey(config, trimmedKey);
  if (!module?.enabled) {
    return true;
  }
  return module.loaderKind === 'package' || module.loaderKind === 'designer';
}

function runStudioPageChunkPreload(
  config: PlatformRuntimeConfig,
  platformRuntimeVersion: string,
  trimmedKey: string,
): void {
  const dedupeKey = `${platformRuntimeVersion}:${trimmedKey}`;
  if (warmedPageKeys.has(dedupeKey)) {
    return;
  }

  const module = getPageModuleByKey(config, trimmedKey);
  if (!module?.enabled) {
    return;
  }

  if (module.loaderKind === 'designer') {
    warmedPageKeys.add(dedupeKey);
    void import('../platform/DesignerPublishedPage').catch(() => {
      warmedPageKeys.delete(dedupeKey);
    });
    return;
  }

  if (module.loaderKind === 'package') {
    const parsed = parsePackagePageLoaderRef(module.loaderRef);
    if (!parsed) {
      return;
    }
    warmedPageKeys.add(dedupeKey);
    const moduleUrl = buildPackageUiModuleUrl(
      parsed.packageId,
      parsed.pageKey,
      platformRuntimeVersion,
    );
    warmPackagePageModuleUrl(moduleUrl);
    return;
  }

  const loaderRef = module.loaderRef?.trim();
  const preload = loaderRef ? CORE_PAGE_CHUNK_PRELOAD[loaderRef] : undefined;
  if (!preload) {
    return;
  }

  warmedPageKeys.add(dedupeKey);
  void preload().catch(() => {
    warmedPageKeys.delete(dedupeKey);
  });
}

/** Prefetch core Vite chunks or package UI modules before the operator clicks a sidebar link. */
export function preloadStudioPageChunk(
  config: PlatformRuntimeConfig,
  platformRuntimeVersion: string,
  pageKey: string | undefined,
): void {
  const trimmedKey = pageKey?.trim();
  if (!trimmedKey) {
    return;
  }

  if (typeof window !== 'undefined' && window.location.pathname.includes('/private-vertical/')) {
    return;
  }

  const module = getPageModuleByKey(config, trimmedKey);
  const eagerChunk = module?.loaderKind === 'designer' || module?.loaderKind === 'package';

  if (typeof window === 'undefined') {
    runStudioPageChunkPreload(config, platformRuntimeVersion, trimmedKey);
    return;
  }

  if (eagerChunk) {
    runStudioPageChunkPreload(config, platformRuntimeVersion, trimmedKey);
    return;
  }

  const run = () => runStudioPageChunkPreload(config, platformRuntimeVersion, trimmedKey);
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 400 });
  } else {
    globalThis.setTimeout(run, 0);
  }
}