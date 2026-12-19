/**
 * AppEndO-Platform repository identity (not the full AppEndO monolith).
 */
export const IS_APPENDO_PLATFORM_REPO = true;

/** Studio / shipped package page keys allowed without an installed vertical ZIP. */
export const PLATFORM_BUILTIN_PAGE_KEY_PREFIXES = [
  'studio-',
  'base-',
  'access-',
  'appearance-',
  'settings-',
  'data-studio-',
  'packages-',
  'users-',
  'roles-',
  'logs-',
  'file-',
  'workflow-',
  'component-designer-',
  'platform-',
  'dev-',
  'feedback-',
  'sql-console-',
  'org-geo-',
  'libraries-',
  'install-',
  'dashboard-',
  'endo-',
  'chat-history-',
  'record-',
  'api-talk-',
  'my-apis-',
  'scheduled-',
  'sandbox-',
  'git-',
] as const;

/**
 * Shipped studio page keys under workspace/platform-registry/page-modules that do not match a prefix stem
 * (e.g. package-manager vs packages-, workflows vs workflow-).
 */
export const PLATFORM_BUILTIN_PAGE_KEY_EXACT = [
  'cache',
  'client-components',
  'client-diagnostics',
  'data-api',
  'db-enrichment',
  'geographic-divisions',
  'idea-foundry',
  'in-app-notifications',
  'jobs',
  'my-feedback',
  'my-inbox',
  'my-workbooks',
  'organization-chart',
  'page-comments',
  'package-manager',
  'previewbug',
  'server-functions',
  'sources',
  'workbooks',
  'workflows',
] as const;

const BUILTIN_ROUTE_FIRST_SEGMENTS = new Set([
  'studio',
  'api',
  'login',
  'logout',
  'assets',
  'manifest.webmanifest',
]);

function matchesPlatformBuiltinStem(pageKey: string, prefix: string): boolean {
  const stem = prefix.endsWith('-') ? prefix.slice(0, -1) : prefix;
  if (!stem) return false;
  return pageKey === stem || pageKey.startsWith(`${stem}-`);
}

export function isPlatformBuiltinPageKey(pageKey: string): boolean {
  const key = pageKey.trim();
  if (!key) return true;
  if ((PLATFORM_BUILTIN_PAGE_KEY_EXACT as readonly string[]).includes(key)) {
    return true;
  }
  return PLATFORM_BUILTIN_PAGE_KEY_PREFIXES.some((prefix) => matchesPlatformBuiltinStem(key, prefix));
}

/** Registry rows that ship only from an installed ZIP — not platform source in this repo. */
export function isPlatformPackageDeliveredRegistryTarget(
  pageKey: string,
  routePattern?: string | null,
): boolean {
  if (!IS_APPENDO_PLATFORM_REPO) {
    return false;
  }
  const key = pageKey.trim();
  if (!key || isPlatformBuiltinPageKey(key)) {
    return false;
  }
  if (isPlatformPrivateVerticalPageKey(key) || isPlatformPrivateVerticalRoutePattern(routePattern)) {
    return true;
  }
  return true;
}

/** Packaged vertical UI (installed ZIP), not Studio/platform registry pages shipped in this repo. */
export function isPlatformPrivateVerticalPageKey(pageKey: string): boolean {
  if (!IS_APPENDO_PLATFORM_REPO) {
    return false;
  }
  const key = pageKey.trim().toLowerCase();
  if (!key) {
    return false;
  }
  return key.startsWith('vertical-');
}

export function isPlatformPrivateVerticalRoutePattern(routePattern: string | null | undefined): boolean {
  if (!IS_APPENDO_PLATFORM_REPO || !routePattern) {
    return false;
  }
  const segment = routePattern.split('/').filter(Boolean)[0]?.trim().toLowerCase() ?? '';
  if (!segment) {
    return false;
  }
  if (BUILTIN_ROUTE_FIRST_SEGMENTS.has(segment)) {
    return false;
  }
  return (
    segment === 'private-vertical'
    || segment === 'optional-product'
    || segment.startsWith('vertical-')
  );
}