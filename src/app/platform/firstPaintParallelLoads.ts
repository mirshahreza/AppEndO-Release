import { resolveCultureFromPathname } from '../../core/culture/CultureUrlResolver';
import { queryClient } from '../../shared/api/queryClient';
import type { PlatformRuntimeConfig } from '../../shared/api/contracts/platform/types';
import { buildPackageUiModuleUrl, parsePackagePageLoaderRef } from '../../shared/api/contracts/package-manifest/extensionUiRoutes';
import { getSoftNavigationExtension, isVerticalPortalListPath } from './clientVerticalExtension';

const startedPathnames = new Set<string>();
const continuedKeys = new Set<string>();
let verticalParallelBundleWarmStarted = false;
let verticalListParallelWarmSeen = false;

const isPortalListPath = isVerticalPortalListPath;

const devTimingEnabled = (): boolean => {
  try {
    return Boolean(import.meta.env?.DEV);
  } catch {
    return false;
  }
};

const mark = (name: string): void => {
  if (typeof performance === 'undefined' || typeof performance.mark !== 'function') {
    return;
  }
  performance.mark(name);
};

const measure = (name: string, startMark: string): void => {
  if (typeof performance === 'undefined' || typeof performance.measure !== 'function') {
    return;
  }
  try {
    performance.measure(name, startMark);
    if (!devTimingEnabled()) {
      return;
    }
    const entry = performance.getEntriesByName(name).at(-1);
    console.info(`[appendo:timing] ${name} ${Math.round(entry?.duration ?? 0)}ms`);
  } catch {
    // The start mark is missing when a later navigation reused the page.
  }
};

const modulePreload = (href: string): void => {
  if (typeof document === 'undefined' || !href.trim()) {
    return;
  }
  const existing = document.head.querySelector(`link[rel="modulepreload"][href="${href}"]`);
  if (existing) {
    return;
  }
  const link = document.createElement('link');
  link.rel = 'modulepreload';
  link.href = href;
  document.head.appendChild(link);
};

/** Overlap translation and layout downloads with `/api/boot`. Safe to call on every render. */
export function startFirstPaintParallelLoads(pathname: string): void {
  if (startedPathnames.has(pathname)) {
    return;
  }
  startedPathnames.add(pathname);

  if (isPortalListPath(pathname) && verticalListParallelWarmSeen) {
    return;
  }
  if (isPortalListPath(pathname)) {
    verticalListParallelWarmSeen = true;
  }

  mark('appendo:first-paint:start');
  const cultureId = resolveCultureFromPathname(pathname).cultureId;
  mark('appendo:translations:start');
  mark('appendo:layout:start');
  if (getSoftNavigationExtension()?.shouldWarmParallelBundles(pathname) && !verticalParallelBundleWarmStarted) {
    verticalParallelBundleWarmStarted = true;
    void import('./ExperienceHost');
    void import('./DesignerPublishedPage');
    void import('./DesignerPublishedShell');
  }
  void Promise.all([
    import('../../core/culture/builtinTranslationLoader').then(async (mod) => {
      await mod.loadBuiltinTranslationBundle(cultureId);
      measure('appendo:translations', 'appendo:translations:start');
    }),
    import('./resolvers').then((mod) => {
      mod.preloadShellLayoutEntry('core:AdminLayout');
      mod.preloadShellLayoutEntry('core:DesignerShell');
      measure('appendo:layout', 'appendo:layout:start');
    }),
    import('../../shared/api/queries/component-designer'),
    import('../routes/studioPageChunkPreload'),
  ]);
}

/** Start the current route's page definition and chunk as soon as boot config exists. */
export function continueFirstPaintAfterBoot(
  config: PlatformRuntimeConfig,
  pathname: string,
): void {
  const key = `${config.version}:${pathname}`;
  if (continuedKeys.has(key)) {
    return;
  }
  continuedKeys.add(key);

  if (isPortalListPath(pathname)) {
    const verticalListsKey = `${config.version}:vertical-portal-lists`;
    if (continuedKeys.has(verticalListsKey)) {
      return;
    }
    continuedKeys.add(verticalListsKey);
  }

  mark('appendo:page:start');
  const run = () => void prefetchCurrentPage(config, pathname);
  if (isPortalListPath(pathname)) {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(run, { timeout: 2_000 });
    } else {
      globalThis.setTimeout(run, 0);
    }
    return;
  }
  void run();
}

async function prefetchCurrentPage(
  config: PlatformRuntimeConfig,
  pathname: string,
): Promise<void> {
  const [
    helpers,
    navigation,
    chunks,
    resolvers,
    portal,
    designer,
    loaderRef,
  ] = await Promise.all([
    import('./platformConfigHelpers'),
    import('./resolveStudioPageKeyForNavigation'),
    import('../routes/studioPageChunkPreload'),
    import('./resolvers'),
    import('./PortalUrlResolver'),
    import('../../shared/api/queries/component-designer'),
    import('../../domain/component-designer/publishLoaderRef'),
  ]);

  const mount = helpers.resolveExperienceMountForPathname(config, pathname);
  const pageKey = mount
    ? navigation.resolveStudioPageKeyForNavigation(config, mount.id, pathname)
    : undefined;
  const verticalList = isPortalListPath(pathname);
  if (!verticalList) {
    chunks.preloadStudioPageChunk(config, config.version, pageKey);
  }

  const pageModule = pageKey ? helpers.getPageModuleByKey(config, pageKey) : undefined;
  if (pageModule?.enabled && pageModule.loaderKind === 'designer' && pageModule.loaderRef.trim()) {
    const parsed = loaderRef.parsePinnedDesignerLoaderRef(pageModule.loaderRef);
    const slug = `${parsed.componentPath}@v${parsed.publishedVersion ?? 'current'}`;
    void queryClient.prefetchQuery({
      queryKey: designer.componentDesignerQueryKeys.publishedPage(slug),
      queryFn: () => designer.loadPublishedDesignerPageDraft(pageModule.loaderRef),
      staleTime: 60_000,
    });
  }
  if (!verticalList && pageModule?.enabled && pageModule.loaderKind === 'package') {
    const parsed = parsePackagePageLoaderRef(pageModule.loaderRef);
    if (parsed) {
      modulePreload(buildPackageUiModuleUrl(parsed.packageId, parsed.pageKey, config.version));
    }
  }

  if (mount) {
    const portalShell = portal.resolvePortalShellFromPathname(pathname, config, mount.id);
    const shell = helpers.getShellByKey(config, portalShell.shellKey);
    if (shell?.enabled && shell.entry?.trim()) {
      resolvers.preloadShellLayoutEntry(shell.entry);
    }
  }
  measure('appendo:page', 'appendo:page:start');
}

export function resetFirstPaintParallelLoadsForTests(): void {
  startedPathnames.clear();
  continuedKeys.clear();
  verticalParallelBundleWarmStarted = false;
  verticalListParallelWarmSeen = false;
}
