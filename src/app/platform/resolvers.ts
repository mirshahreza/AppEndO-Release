import type { ComponentType } from 'react';
import { lazyComponent } from '../../components/lazyComponent';
import { preloadStudioShellFeatureProviders } from '../../widgets/studio-shell/LazyStudioShellFeatureProviders';
import { parseDesignerShellEntry } from '../../shared/lib/designerShellEntry';
import { SITE_SHELL_LAYOUT_KEY } from '../../shared/api/contracts/platform/mountConstants';
import {
  BaseInfoPage,
  CachePage,
  ChatHistoryPage,
  InAppNotificationsPage,
  ComponentDesignerPage,
  DashboardPage,
  DataStudioPage,
  DataSourcesPage,
  SqlConsolePage,
  DbEnrichmentPage,
  IdeaFoundryPage,
  FileManagerPage,
  JobsPage,
  LogsPage,
  ClientDiagnosticsPage,
  RecordEventsPage,
  MyApisPage,
  MyInboxPage,
  MyFeedbackPage,
  FeedbackInboxPage,
  PageCommentsHubPage,
  OrganizationChartPage,
  GeographicDivisionsPage,
  PackageManagerPage,
  PackageMarketPage,
  LibrariesPage,
  PlatformPortalsPage,
  PlatformNavigationsPage,
  PlatformTransferPage,
  RolesPage,
  BaseComponentsPage,
  AppearancePage,
  DevReferencePage,
  ScheduledTasksPage,
  ServerFunctionsPage,
  SettingsPage,
  UsersPage,
  WorkflowsPage,
} from '../routes/lazyPages';

type ResolvedComponent = ComponentType<unknown>;

type PageResolverEntry = {
  component: ResolvedComponent;
  lazy?: boolean;
};

/** A shell with the feature providers it renders in: without them it would draw, then start over. */
const withFeatureProviders = async (shell: Promise<ComponentType<object>>): Promise<ResolvedComponent> => {
  const [component] = await Promise.all([shell, preloadStudioShellFeatureProviders()]);
  return component as ResolvedComponent;
};

const CORE_SHELL_LAZY_LOADERS: Record<string, () => Promise<ResolvedComponent>> = {
  'core:AdminLayout': () => withFeatureProviders(
    import('../../layouts/AdminLayout').then((module) => module.AdminLayout),
  ),
  'core:AppShell': () => withFeatureProviders(
    import('../../layouts/appShell').then((module) => module.AppShell),
  ),
  'core:SiteLayout': () => withFeatureProviders(
    import('./DesignerPublishedShell').then((module) => module.createDesignerPublishedShellComponent(SITE_SHELL_LAYOUT_KEY)),
  ),
  'core:ComponentAlone': () => import('../../layouts/ComponentAloneLayout').then((module) => module.ComponentAloneLayout),
  'core:DesignerShell': () => withFeatureProviders(
    import('../../layouts/DesignerShell').then((module) => module.DesignerShell),
  ),
};

const coreShellComponentCache = new Map<string, ResolvedComponent>();
const designerShellResolverCache = new Map<string, ResolvedComponent>();

const CORE_PAGE_RESOLVERS: Record<string, PageResolverEntry> = {
  'core:Dashboard': { component: DashboardPage, lazy: true },
  'core:Users': { component: UsersPage, lazy: true },
  'core:Roles': { component: RolesPage, lazy: true },
  'core:ComponentDesigner': { component: ComponentDesignerPage, lazy: true },
  'core:PackageManager': { component: PackageManagerPage, lazy: true },
  'core:PackageMarket': { component: PackageMarketPage, lazy: true },
  'core:Libraries': { component: LibrariesPage, lazy: true },
  'core:BaseComponents': { component: BaseComponentsPage, lazy: true },
  'core:Appearance': { component: AppearancePage, lazy: true },
  'core:DevReference': { component: DevReferencePage, lazy: true },
  'core:Settings': { component: SettingsPage, lazy: true },
  'core:ServerFunctions': { component: ServerFunctionsPage, lazy: true },
  'core:DataStudio': { component: DataStudioPage, lazy: true },
  'core:DataSources': { component: DataSourcesPage, lazy: true },
  'core:SqlConsole': { component: SqlConsolePage, lazy: true },
  'core:DbEnrichment': { component: DbEnrichmentPage, lazy: true },
  'core:IdeaFoundry': { component: IdeaFoundryPage, lazy: true },
  'core:Cache': { component: CachePage, lazy: true },
  'core:FileManager': { component: FileManagerPage, lazy: true },
  'core:Logs': { component: LogsPage, lazy: true },
  'core:ClientDiagnostics': { component: ClientDiagnosticsPage, lazy: true },
  'core:RecordEvents': { component: RecordEventsPage, lazy: true },
  'core:Jobs': { component: JobsPage, lazy: true },
  'core:Workflows': { component: WorkflowsPage, lazy: true },
  'core:MyInbox': { component: MyInboxPage, lazy: true },
  'core:MyFeedback': { component: MyFeedbackPage, lazy: true },
  'core:FeedbackInbox': { component: FeedbackInboxPage, lazy: true },
  'core:PageCommentsHub': { component: PageCommentsHubPage, lazy: true },
  'core:ScheduledTasks': { component: ScheduledTasksPage, lazy: true },
  'core:BaseInfo': { component: BaseInfoPage, lazy: true },
  'core:OrganizationChart': { component: OrganizationChartPage, lazy: true },
  'core:GeographicDivisions': { component: GeographicDivisionsPage, lazy: true },
  'core:ChatHistory': { component: ChatHistoryPage, lazy: true },
  'core:InAppNotifications': { component: InAppNotificationsPage, lazy: true },
  'core:MyApis': { component: MyApisPage, lazy: true },
  'core:PlatformPortals': { component: PlatformPortalsPage, lazy: true },
  'core:PlatformNavigations': { component: PlatformNavigationsPage, lazy: true },
  'core:PlatformTransfer': { component: PlatformTransferPage, lazy: true },
};

/** Overlap shell layout chunk download with boot (deep links, first studio paint). */
export function preloadShellLayoutEntry(entry: string): void {
  const trimmed = entry.trim();
  if (!trimmed) {
    return;
  }

  const designerShell = parseDesignerShellEntry(trimmed);
  if (designerShell) {
    void preloadStudioShellFeatureProviders();
    void import('./DesignerPublishedShell');
    return;
  }

  const loader = CORE_SHELL_LAZY_LOADERS[trimmed];
  if (loader) {
    void loader().catch(() => undefined);
  }
}

export function resolveShellComponent(entry: string): ResolvedComponent | null {
  const designerShell = parseDesignerShellEntry(entry);
  if (designerShell) {
    const cacheKey = `${designerShell.shellKey}@${designerShell.publishedVersion ?? 'current'}`;
    const cached = designerShellResolverCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const LazyShell = lazyComponent(() => withFeatureProviders(
      import('./DesignerPublishedShell').then((module) => module.createDesignerPublishedShellComponent(
        designerShell.shellKey,
        designerShell.publishedVersion,
      )),
    ));
    designerShellResolverCache.set(cacheKey, LazyShell);
    return LazyShell;
  }

  const lazyLoader = CORE_SHELL_LAZY_LOADERS[entry];
  if (!lazyLoader) {
    return null;
  }

  const cached = coreShellComponentCache.get(entry);
  if (cached) {
    return cached;
  }

  const LazyShell = lazyComponent(lazyLoader);
  coreShellComponentCache.set(entry, LazyShell);
  return LazyShell;
}

export function resolvePageModule(loaderRef: string): PageResolverEntry | null {
  return CORE_PAGE_RESOLVERS[loaderRef] ?? null;
}
