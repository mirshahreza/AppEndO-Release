import React from 'react';
import { AppRouteLoading } from '../../components/AppRouteLoading';
import { ensurePackageUiRuntime } from '../../core/packages/ensurePackageUiRuntime';
import { parsePackagePageLoaderRef, buildPackageUiModuleUrl } from '../../shared/api/contracts/package-manifest/extensionUiRoutes';
import { importPackageUiModule } from '../../shared/packages/importPackageUiModule';
import { resolvePackageUiModuleExport } from '../../shared/packages/packageUiModuleExport';
import { useComponentUsageHitOnce } from '../../shared/lib/useComponentUsageHitOnce';
import { usePlatformConfig } from './PlatformConfigProvider';
import { loadHostBackedPackagePageFor } from './clientVerticalExtension';

type PackagePageModuleProps = {
  loaderRef: string;
  /** Chrome slots fail closed instead of showing a page-level error. */
  fallback?: 'page' | 'silent';
};

type PluginPageComponent = React.ComponentType<Record<string, never>>;

const moduleCache = new Map<string, Promise<PluginPageComponent | null>>();

let packageModuleLoadQueue: Promise<void> = Promise.resolve();

function runSerializedPackageModuleLoad<T>(work: () => Promise<T>): Promise<T> {
  const next = packageModuleLoadQueue.then(work, work);
  packageModuleLoadQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function loadHostBackedPackagePage(loaderRef: string): Promise<PluginPageComponent | null> {
  const parsed = parsePackagePageLoaderRef(loaderRef);
  if (!parsed) {
    return null;
  }
  try {
    return await loadHostBackedPackagePageFor(parsed.packageId, parsed.pageKey);
  } catch (error) {
    console.error(`Failed to load host-backed package page ${loaderRef}`, error);
    return null;
  }
}

async function loadPackagePageModule(
  moduleUrl: string,
  loaderRef: string,
): Promise<PluginPageComponent | null> {
  const hostFirst = await loadHostBackedPackagePage(loaderRef);
  if (hostFirst) {
    return hostFirst;
  }

  try {
    await ensurePackageUiRuntime();
    const module = await importPackageUiModule(moduleUrl);
    const Component = resolvePackageUiModuleExport(module as Record<string, unknown>);
    if (typeof Component !== 'function') {
      return loadHostBackedPackagePage(loaderRef);
    }
    return Component as PluginPageComponent;
  } catch (error) {
    console.error(`Failed to load package page module ${moduleUrl}`, error);
    return loadHostBackedPackagePage(loaderRef);
  }
}

/** Sidebar hover / intent prefetch — shares the same cache as navigation. */
export function warmPackagePageModuleUrl(moduleUrl: string): void {
  const trimmed = moduleUrl.trim();
  if (!trimmed) {
    return;
  }
  const match = trimmed.match(/\/api\/packages\/([^/]+)\/ui\/([^?]+)/);
  if (!match) {
    return;
  }
  const loaderRef = `${decodeURIComponent(match[1])}:${decodeURIComponent(match[2])}`;
  void getPackagePageModule(trimmed, loaderRef);
}

function getPackagePageModule(
  moduleUrl: string,
  loaderRef: string,
): Promise<PluginPageComponent | null> {
  const cached = moduleCache.get(loaderRef);
  if (cached) return cached;

  const pending = runSerializedPackageModuleLoad(() =>
    loadPackagePageModule(moduleUrl, loaderRef),
  ).then((component) => {
    if (!component) {
      moduleCache.delete(loaderRef);
    }
    return component;
  });
  moduleCache.set(loaderRef, pending);
  return pending;
}

export const PackagePageModule: React.FC<PackagePageModuleProps> = ({ loaderRef, fallback = 'page' }) => {
  const { version: platformRuntimeVersion } = usePlatformConfig();
  const parsed = parsePackagePageLoaderRef(loaderRef);
  const moduleUrl = parsed
    ? buildPackageUiModuleUrl(parsed.packageId, parsed.pageKey, platformRuntimeVersion)
    : null;
  const [PageComponent, setPageComponent] = React.useState<PluginPageComponent | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    if (!moduleUrl) {
      setFailed(true);
      setPageComponent(null);
      return;
    }

    let cancelled = false;
    setFailed(false);
    setPageComponent(null);

    void (async () => {
      if (!moduleUrl) {
        setFailed(true);
        return;
      }
      try {
        const component = await getPackagePageModule(moduleUrl, loaderRef);
        if (cancelled) return;
        if (!component) {
          setFailed(true);
          return;
        }
        setPageComponent(() => component);
      } catch (error: unknown) {
        if (cancelled) return;
        console.error(`Failed to load package page ${loaderRef}`, error);
        setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loaderRef, moduleUrl]);

  useComponentUsageHitOnce(
    parsed ? `${parsed.packageId}:${parsed.pageKey}` : '',
    parsed?.pageKey ?? '',
    'package',
    Boolean(PageComponent && parsed && !failed),
  );

  if (!parsed || failed) {
    if (fallback === 'silent') {
      return null;
    }
    return (
      <div className="flex min-h-[240px] items-center justify-center p-6">
        <div className="rounded-xl border border-rose-200 bg-white px-5 py-4 text-sm text-rose-700">
          Package page <span className="font-semibold">{loaderRef}</span> is not available.
        </div>
      </div>
    );
  }

  if (!PageComponent) {
    if (fallback === 'silent') {
      return null;
    }
    return <AppRouteLoading />;
  }

  return <PageComponent />;
};
