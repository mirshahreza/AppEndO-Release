import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ProductPortalEditorDialog, resolveProductPortalEditorParent } from './ProductPortalEditorDialog';

import type { PlatformMount } from '../../shared/api/contracts/platform/types';

import { resolveCultureFromPathname } from '../../core/culture/CultureUrlResolver';

import { resolveExperiencePageOutletKey } from './experiencePageOutletKey';
import { DynamicOutlet, MountRouteFallback } from './DynamicOutlet';

import { MountAuthGate } from './MountAuthGate';

import { usePlatformConfig } from './PlatformConfigProvider';

import { PlatformMountProvider } from './PlatformMountContext';

import { CultureProvider } from './CultureContext';
import { useAppBootQuery } from '../../shared/api/queries/boot';
import { useAuth } from '../../contexts/AuthContext';
import { noteAuthRedirect } from '../../shared/lib/authRedirectGuard';
import { isVerticalPackageEnabledOnBoot, isVerticalPortalListPath } from './clientVerticalExtension';
import {
  LazyExperienceMountRuntimeProviders,
  preloadExperienceMountRuntimeProviders,
} from './LazyExperienceMountRuntimeProviders';
import { prefetchDesignerPageDraftByPageKey } from './prefetchDesignerPageDraft';
import { preloadStudioPageChunk } from '../routes/studioPageChunkPreload';

import { resolveRouteBindingForPortalRemainder } from './platformConfigHelpers';
import { AppRouteLoading } from '../../components/AppRouteLoading';
import {
  getRememberedCultureMount,
  getRememberedCulturePackIds,
  rememberResolvedCultureMount,
  resolveExperienceCultureMount,
} from './cultureMountSessionCache';

import { PortalShell } from './PortalHost';

import { resolveLegacyRoutingRedirect } from './LegacyAdminUrlResolver';
import { resolvePortalCultureLockRedirect } from './portalCultureLock';
import { getDefaultCulturePackId, getEnabledCulturePackIds } from '../../core/culture/CultureRegistry';
import { resolvePortalFromPathname } from './PortalUrlResolver';

type ExperienceHostProps = {
  mountId: string;
};

const loginLocationForPath = (pathname: string, search: string): string => {
  const returnPath = `${pathname}${search}`;
  return `/login?return=${encodeURIComponent(returnPath)}`;
};

const ExperienceRuntimeDisabled: React.FC<{ mountId: string }> = ({ mountId }) => (
  <div className="flex min-h-screen items-center justify-center bg-surface-loading p-6">
    <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-700">
      Experience <span className="font-semibold">{mountId}</span> is disabled or missing.
    </div>
  </div>
);

const ExperiencePageOutlet: React.FC<{ mount: PlatformMount }> = ({ mount }) => {
  const { pathname } = useLocation();
  const { config, version } = usePlatformConfig();
  const applicationResolved = resolvePortalFromPathname(pathname, config);
  const binding = resolveRouteBindingForPortalRemainder(
    config,
    mount.id,
    applicationResolved.pageRemainderPath,
    applicationResolved.portalSegment,
  );
  // Closing an editor dialog remounts the list once so it shows the saved record.
  const [listRefreshNonce, setListRefreshNonce] = useState(0);
  const openEditorListPathRef = useRef<string | null>(null);
  const openEditorListPath = binding
    ? resolveProductPortalEditorParent(config, mount.id, pathname, applicationResolved.portalSegment, binding)?.path ?? null
    : null;
  useEffect(() => {
    const previous = openEditorListPathRef.current;
    openEditorListPathRef.current = openEditorListPath;
    if (previous && !openEditorListPath && pathname === previous) {
      setListRefreshNonce((value) => value + 1);
    }
  }, [openEditorListPath, pathname]);

  useEffect(() => {
    const pageKey = binding?.pageKey?.trim();
    if (!pageKey || !isVerticalPortalListPath(pathname)) {
      return;
    }
    const run = () => prefetchDesignerPageDraftByPageKey(config, pageKey);
    if (typeof window.requestIdleCallback === 'function') {
      const handle = window.requestIdleCallback(run, { timeout: 400 });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = globalThis.setTimeout(run, 0);
    return () => globalThis.clearTimeout(timer);
  }, [binding?.pageKey, config, pathname]);

  useLayoutEffect(() => {
    const pageKey = binding?.pageKey?.trim();
    if (pageKey && !isVerticalPortalListPath(pathname)) {
      preloadStudioPageChunk(config, version, pageKey);
    }
  }, [
    applicationResolved.pageRemainderPath,
    applicationResolved.portalSegment,
    binding?.pageKey,
    config,
    pathname,
    version,
  ]);

  if (binding) {
    // Product portals open record editors (`{list}/edit/{id}`, `{list}/new`) as a dialog over the list.
    const editorParent = resolveProductPortalEditorParent(
      config,
      mount.id,
      pathname,
      applicationResolved.portalSegment,
      binding,
    );
    const listBinding = editorParent?.binding ?? binding;
    const listPath = editorParent?.path ?? pathname;
    return (
      <>
        <DynamicOutlet
          key={`${resolveExperiencePageOutletKey(listBinding.pageKey, listPath)}:${listRefreshNonce}`}
          binding={listBinding}
        />
        {editorParent ? (
          <ProductPortalEditorDialog key={pathname} binding={binding} listPath={editorParent.path} />
        ) : null}
      </>
    );
  }

  return <MountRouteFallback />;
};

const ExperienceRoutes: React.FC<{ mount: PlatformMount }> = ({ mount }) => {
  const { version } = usePlatformConfig();

  return (
    <Routes key={version}>
      <Route element={<PortalShell />}>
        <Route index element={<ExperiencePageOutlet mount={mount} />} />
        <Route path="*" element={<ExperiencePageOutlet mount={mount} />} />
      </Route>
    </Routes>
  );
};

export const ExperienceHost: React.FC<ExperienceHostProps> = ({ mountId }) => {
  const { pathname, search } = useLocation();
  const { config, enabledCulturePackIds } = usePlatformConfig();
  const bootQuery = useAppBootQuery();
  const boot = bootQuery.data;
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const rememberedCulturePackIds = getRememberedCulturePackIds();
  const cultureRouteOptions = (enabledCulturePackIds?.length ?? 0) > 0
    ? { enabledCulturePackIds }
    : rememberedCulturePackIds.length > 0
      ? { enabledCulturePackIds: rememberedCulturePackIds }
      : undefined;
  const resolvedMount = resolveExperienceCultureMount(
    config,
    mountId,
    pathname,
    cultureRouteOptions,
  );
  if (resolvedMount?.enabled && resolvedMount.pathPrefix?.trim()) {
    rememberResolvedCultureMount(resolvedMount);
  }
  const rememberedMount = getRememberedCultureMount(mountId);
  const activeMount =
    (resolvedMount?.enabled && resolvedMount.pathPrefix?.trim() ? resolvedMount : null)
    ?? (rememberedMount?.id === mountId.trim() ? rememberedMount : null);
  const { cultureId } = resolveCultureFromPathname(pathname);
  const includeVerticalMountHost = isVerticalPackageEnabledOnBoot(boot);
  const legacyRedirectPath = resolveLegacyRoutingRedirect(pathname, config);
  const cultureLockRedirectPath = legacyRedirectPath
    ? null
    : resolvePortalCultureLockRedirect(
      pathname,
      config,
      cultureRouteOptions?.enabledCulturePackIds ?? getEnabledCulturePackIds(),
      getDefaultCulturePackId(),
    );
  const runtimeMountCount = Math.max(
    boot?.runtimeConfig.mounts?.length ?? 0,
    config.mounts?.length ?? 0,
  );
  const bootReloading = authLoading
    || (runtimeMountCount === 0
      && (bootQuery.isLoading || bootQuery.isPending || bootQuery.isFetching));
  const unauthenticatedLoginRedirectRef = useRef<'pending' | 'ok' | 'blocked'>('pending');
  const unauthenticatedLoginRedirectKeyRef = useRef('');

  useEffect(() => {
    void preloadExperienceMountRuntimeProviders();
  }, []);

  if (legacyRedirectPath) {
    return <Navigate to={`${legacyRedirectPath}${search}`} replace />;
  }

  if (cultureLockRedirectPath) {
    return <Navigate to={`${cultureLockRedirectPath}${search}`} replace />;
  }

  if (!activeMount) {
    if (bootReloading) {
      return <AppRouteLoading />;
    }
    if (!isAuthenticated) {
      const loginReturnKey = `${pathname}${search}`;
      if (unauthenticatedLoginRedirectKeyRef.current !== loginReturnKey) {
        unauthenticatedLoginRedirectKeyRef.current = loginReturnKey;
        unauthenticatedLoginRedirectRef.current = 'pending';
      }
      if (unauthenticatedLoginRedirectRef.current === 'pending') {
        unauthenticatedLoginRedirectRef.current = noteAuthRedirect();
      }
      const loginTarget = unauthenticatedLoginRedirectRef.current === 'blocked'
        ? '/login'
        : loginLocationForPath(pathname, search);
      return <Navigate to={loginTarget} replace />;
    }
    return <ExperienceRuntimeDisabled mountId={mountId} />;
  }

  return (
    <MountAuthGate mount={activeMount}>
      <PlatformMountProvider mount={activeMount}>
        <CultureProvider cultureId={cultureId} timezoneOverride={activeMount.timezoneOverride} fallback={<AppRouteLoading />}>
          <LazyExperienceMountRuntimeProviders includeVerticalMountHost={includeVerticalMountHost}>
            <ExperienceRoutes mount={activeMount} />
          </LazyExperienceMountRuntimeProviders>
        </CultureProvider>
      </PlatformMountProvider>
    </MountAuthGate>
  );
};
