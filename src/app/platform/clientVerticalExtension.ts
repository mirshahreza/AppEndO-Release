import type { ComponentType, ReactElement, ReactNode } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import type { AppBootResponse } from '../../shared/api/contracts/boot/types';

/**
 * Client extension points: product verticals (private-vertical) plug the public portal, soft navigation
 * and shell identity into core without core importing vertical paths
 * (docs/architecture/vertical-boundaries.md). Every getter returns `null` when nothing is
 * registered, and every core helper below degrades to a no-op in that case.
 */

/** Tab / install icons for a portal shell. */
export type PublicPortalDocumentIcons = {
  favicon32: string;
  faviconIco?: string;
  icon192: string;
  appleTouch: string;
};

/** One member-facing public page: mounted once per culture under `/{culture}/{portalSegment}`. */
export type PublicPortalRoute = {
  key: string;
  /** Path suffixes (leading slash) that all render `Page`. */
  suffixPaths: readonly string[];
  Page: ComponentType;
};

/** Culture-less legacy path that redirects to its culture-prefixed public URL. */
export type PublicPortalLegacyRedirect = {
  /** Route path without a leading slash. */
  path: string;
  /** Absolute redirect target. */
  to: string;
};

export type PublicPortalExtension = {
  packageId: string;
  /** Portal URL segment and shell key (`/{culture}/{portalSegment}`). */
  portalSegment: string;
  packageVersion: string;
  defaultCultureId: string;
  brand: {
    logoUrl: string;
    shellKey: string;
    windowTitle: string;
  };
  /** Public routes mounted per culture, wrapped by `Gate`. */
  routes: readonly PublicPortalRoute[];
  legacyRedirects: readonly PublicPortalLegacyRedirect[];
  /** Renders children only when the vertical package is installed and enabled. */
  Gate: ComponentType<{ children: ReactElement }>;
  /** Mount-relative paths that open on a different leaf (`landing` root → default section). */
  navLandingPaths: ReadonlyMap<string, string>;
  isEnabledOnBoot: (boot: AppBootResponse | undefined) => boolean;
  /** True when any URL segment is the portal segment. */
  pathnameHasPortalSegment: (pathname: string) => boolean;
  /** Member-facing public routes (login / registration / track), not in-shell routes. */
  isPublicPortalPathname: (pathname: string) => boolean;
  resolvePublicCultureFromPathname: (pathname: string) => string;
  /** Where a signed-out public session lands, or null for the studio sign-in. */
  resolveLogoutPath: (pathname: string) => string | null;
  /** True when a route binding pattern belongs to the vertical portal. */
  isRoutePattern: (routePattern: string | undefined) => boolean;
  resolveBootDocumentTitle: (
    pathname: string,
    registryTitle?: string | null,
    registryWindowTitle?: string | null,
  ) => string;
  shouldReplaceRegistryDocumentTitle: (title: string | null | undefined) => boolean;
  /** Tab icons for the portal; null defers to the generic resolution. */
  resolveDocumentIcons: (
    portalSegment: string,
    logoPath: string,
  ) => PublicPortalDocumentIcons | null;
};

export type SoftNavigationExtension = {
  /** In-shell vertical portal URL (`/{culture}/{portalSegment}/...`). */
  isPortalPath: (pathname: string) => boolean;
  /** Portal list page: a portal path that is not a record-detail route. */
  isPortalListPath: (pathname: string) => boolean;
  /** Record-detail route (for example a member dossier). */
  isRecordDetailPath: (pathname: string) => boolean;
  isPortalSoftNavigation: (fromPathname: string, toPathname: string) => boolean;
  isRecordDetailSoftNavigation: (fromPathname: string, toPathname: string) => boolean;
  /** Outlet identity for portal URLs, or null to use the generic key. */
  resolveOutletKey: (pageKey: string, pathname: string) => string | null;
  /** Formatted-reveal identity for portal URLs, or null to use the pathname. */
  resolveFormattedRevealResetKey: (pathname: string) => string | null;
  /** True when the first paint should warm the shared portal bundles. */
  shouldWarmParallelBundles: (pathname: string) => boolean;
};

export type ShellAccountIdentityInput = {
  clientContext: Record<string, unknown>;
  identityUsername: string | null;
  identityEmail: string | null;
  isAuthenticated: boolean;
};

export type ShellAccountIdentity = {
  /** Header line under the display name. */
  headerAccountSubtitle: string;
  profileUsername: string | null;
  profileEmail: string | null;
};

export type MountRuntimeHostComponent = ComponentType<{ children: ReactNode }>;

export type ShellIdentityExtension = {
  resetQueriesOnAuthChange: (queryClient: QueryClient) => void;
  /** Hook (stable per session): resolves the shell account line, profile username and email. */
  useAccountIdentity: (input: ShellAccountIdentityInput) => ShellAccountIdentity;
  slots: {
    /** Header warm-up of reference data (renders nothing). */
    WarmPrefetch?: ComponentType;
    /** Designer shell warm-up of reference data (renders nothing). */
    DesignerPortalWarmPrefetch?: ComponentType;
    /** Sidebar "sign in as member" control for the portal navigation. */
    MemberPortalLoginAs?: ComponentType<{ isSidebarCollapsed?: boolean; isTopStrip?: boolean }>;
    /** Extra links below the studio sign-in form. */
    LoginPortalLinks?: ComponentType;
    /** Provider wrapped around mounted experience routes (loaded with the runtime providers). */
    mountRuntimeHost?: { load: () => Promise<MountRuntimeHostComponent> };
  };
};

export type ClientVerticalExtension = {
  publicPortal?: PublicPortalExtension;
  softNavigation?: SoftNavigationExtension;
  shellIdentity?: ShellIdentityExtension;
};

let publicPortalExtension: PublicPortalExtension | null = null;
let softNavigationExtension: SoftNavigationExtension | null = null;
let shellIdentityExtension: ShellIdentityExtension | null = null;
let loadedMountRuntimeHost: MountRuntimeHostComponent | null = null;

export const registerClientVerticalExtension = (next: ClientVerticalExtension): void => {
  if (next.publicPortal) {
    publicPortalExtension = next.publicPortal;
  }
  if (next.softNavigation) {
    softNavigationExtension = next.softNavigation;
  }
  if (next.shellIdentity) {
    shellIdentityExtension = next.shellIdentity;
  }
};

export const getPublicPortalExtension = (): PublicPortalExtension | null => publicPortalExtension;

export const getSoftNavigationExtension = (): SoftNavigationExtension | null => softNavigationExtension;

export const getShellIdentityExtension = (): ShellIdentityExtension | null => shellIdentityExtension;

/** Loads a studio host module for a package page key, or null when the page is not host-backed. */
export type HostBackedPageLoader = (pageKey: string) => Promise<ComponentType<Record<string, never>> | null>;

const hostBackedPageLoaders = new Map<string, HostBackedPageLoader>();

/** A vertical registers how its package pages load from host modules (instead of the package runtime). */
export const registerHostBackedPageLoader = (packageId: string, loader: HostBackedPageLoader): void => {
  hostBackedPageLoaders.set(packageId, loader);
};

/** Null when no vertical registered a loader for the package. */
export const loadHostBackedPackagePageFor = async (
  packageId: string,
  pageKey: string,
): Promise<ComponentType<Record<string, never>> | null> => (
  (await hostBackedPageLoaders.get(packageId)?.(pageKey)) ?? null
);

/** Test-only: forget every registered client extension. */
export const resetClientVerticalExtensionsForTests = (): void => {
  publicPortalExtension = null;
  softNavigationExtension = null;
  shellIdentityExtension = null;
  loadedMountRuntimeHost = null;
  hostBackedPageLoaders.clear();
};

/** True when the portal segment belongs to the registered vertical. */
export const isVerticalPortalSegment = (segment: string | null | undefined): boolean => {
  const trimmed = segment?.trim();
  return Boolean(trimmed && publicPortalExtension && trimmed === publicPortalExtension.portalSegment);
};

/** Public member-facing portal URL (login / registration / track). */
export const isPublicPortalPathname = (pathname: string): boolean => (
  publicPortalExtension?.isPublicPortalPathname(pathname) ?? false
);

/** True when the vertical package is enabled in the boot payload. */
export const isVerticalPackageEnabledOnBoot = (boot: AppBootResponse | undefined): boolean => (
  publicPortalExtension?.isEnabledOnBoot(boot) ?? false
);

/** True when the pathname belongs to a registered vertical portal (in-shell or public). */
export const isVerticalPortalPath = (pathname: string): boolean => (
  (softNavigationExtension?.isPortalPath(pathname) ?? false)
  || (publicPortalExtension?.pathnameHasPortalSegment(pathname) ?? false)
);

/** In-shell vertical portal list URL (not a record-detail URL). */
export const isVerticalPortalListPath = (pathname: string): boolean => (
  softNavigationExtension?.isPortalListPath(pathname) ?? false
);

/** Default window title for a vertical portal row that has none yet, or null. */
export const resolveVerticalPortalDefaultWindowTitle = (
  segment: string | null | undefined,
  shellKey: string | null | undefined,
): string | null => {
  const extension = publicPortalExtension;
  if (!extension) {
    return null;
  }
  const matches = segment?.trim() === extension.portalSegment
    || shellKey?.trim() === extension.brand.shellKey;
  return matches ? extension.brand.windowTitle : null;
};

/** Loads the vertical mount runtime host once; safe when none is registered. */
export const loadMountRuntimeHost = async (): Promise<void> => {
  const host = shellIdentityExtension?.slots.mountRuntimeHost;
  if (!host || loadedMountRuntimeHost) {
    return;
  }
  loadedMountRuntimeHost = await host.load();
};

/** The mount runtime host after `loadMountRuntimeHost` resolved, otherwise null. */
export const getLoadedMountRuntimeHost = (): MountRuntimeHostComponent | null => loadedMountRuntimeHost;
