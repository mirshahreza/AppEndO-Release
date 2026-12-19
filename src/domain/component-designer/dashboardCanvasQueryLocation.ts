import type { PlatformRuntimeConfig } from '../../shared/api/contracts/platform/types';
import { parseDesignerComponentPath } from '../../shared/lib/designerComponentPath';
import {
  OPS_DASHBOARD_ROUTES,
  isOpsDashboardPageKey,
} from '../../shared/lib/opsDashboardCatalog';
import { parsePinnedDesignerLoaderRef } from './publishLoaderRef';

export type DashboardCanvasRouteDocument = {
  id: string;
  name: string;
};

export type DashboardCanvasRouteConfig = {
  pageModules?: ReadonlyArray<{
    pageKey: string;
    loaderRef?: string | null;
    enabled?: boolean;
  }>;
  bindings?: ReadonlyArray<{
    pageKey: string;
    routePattern?: string | null;
    enabled?: boolean;
  }>;
};

const normalizeRoute = (value: string): string => value.trim().replace(/^\/+|\/+$/g, '');

/** True when `pathname` is the published route for `routePattern` (culture and portal prefixes allowed). */
export const pathnameMatchesCanvasRoute = (pathname: string, routePattern: string): boolean => {
  const pattern = normalizeRoute(routePattern);
  if (!pattern || !pathname.trim()) {
    return false;
  }

  const segments = pathname.split('/').filter(Boolean);
  for (let start = 0; start < segments.length; start += 1) {
    const relative = segments.slice(start).join('/');
    if (pattern.endsWith('/*')) {
      const prefix = pattern.slice(0, -2);
      if (!prefix) {
        return relative.length > 0;
      }
      if (relative === prefix || relative.startsWith(`${prefix}/`)) {
        return true;
      }
      continue;
    }
    if (relative === pattern) {
      return true;
    }
  }

  return false;
};

const documentIdentityKeys = (document: DashboardCanvasRouteDocument): Set<string> => {
  const keys = new Set<string>();
  for (const value of [document.id, document.name]) {
    const trimmed = value.trim();
    if (trimmed) {
      keys.add(trimmed);
    }
  }
  return keys;
};

const loaderNames = (loaderRef: string): string[] => {
  const componentPath = parsePinnedDesignerLoaderRef(loaderRef).componentPath.trim();
  if (!componentPath) {
    return [];
  }
  const parsed = parseDesignerComponentPath(componentPath);
  return parsed ? [componentPath, parsed.componentName] : [componentPath];
};

const documentMatchesPageKey = (
  document: DashboardCanvasRouteDocument,
  pageKey: string,
  config: DashboardCanvasRouteConfig | null | undefined,
): boolean => {
  const identities = documentIdentityKeys(document);
  if (identities.has(pageKey)) {
    return true;
  }

  return (config?.pageModules ?? []).some((pageModule) => {
    if (pageModule.enabled === false || pageModule.pageKey !== pageKey) {
      return false;
    }
    return loaderNames(pageModule.loaderRef ?? '').some((name) => identities.has(name));
  });
};

const routePatternsForPage = (
  pageKey: string,
  config: DashboardCanvasRouteConfig | null | undefined,
): string[] => {
  const patterns = new Set<string>();
  if (isOpsDashboardPageKey(pageKey)) {
    patterns.add(OPS_DASHBOARD_ROUTES[pageKey].pattern);
  }
  for (const binding of config?.bindings ?? []) {
    if (binding.enabled === false || binding.pageKey !== pageKey) {
      continue;
    }
    const pattern = binding.routePattern?.trim() ?? '';
    if (pattern) {
      patterns.add(pattern);
    }
  }
  return [...patterns];
};

/**
 * Dashboard filter query may replace the URL only when this canvas document is the
 * page currently shown. A shell-mounted canvas has no active page key, and a canvas
 * whose route is not the router pathname must not stamp `dc_*` onto another page.
 */
export const dashboardCanvasOwnsActiveRoute = (input: {
  pathname: string;
  activePageKey: string | null | undefined;
  document: DashboardCanvasRouteDocument | null | undefined;
  config?: DashboardCanvasRouteConfig | PlatformRuntimeConfig | null;
}): boolean => {
  const pageKey = input.activePageKey?.trim() ?? '';
  const pathname = input.pathname.trim();
  if (!pageKey || !pathname || !input.document) {
    return false;
  }
  if (!documentMatchesPageKey(input.document, pageKey, input.config)) {
    return false;
  }

  const patterns = routePatternsForPage(pageKey, input.config);
  if (patterns.length === 0) {
    return true;
  }
  return patterns.some((pattern) => pathnameMatchesCanvasRoute(pathname, pattern));
};
