import React, { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { bootstrapCultureRegistry } from '../../core/culture/CultureRegistry';
import { setPlatformWebFonts } from '../../core/culture/platformWebFontRegistry';
import { bootstrapCultureTranslationRuntime } from '../../core/culture/CultureTranslationOverrides';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { AppRouteLoading } from '../../components/AppRouteLoading';
import { AppButton } from '../../shared/ui/AppButton';
import type { PlatformRuntimeConfig } from '../../shared/api/contracts/platform/types';
import { useQueryClient } from '@tanstack/react-query';
import type { AppBootResponse } from '../../shared/api/contracts/boot/types';
import { bootQueryKeys, seedAppBootQueryCaches, useAppBootQuery } from '../../shared/api/queries/boot';
import {
  primePortalBrandCacheFromShells,
  readCachedPortalBrandForPathname,
} from '../../shared/lib/portalBrandCache';
import { isPublicAppPath } from './publicAppPaths';
import { preloadExperienceMountRuntimeProviders } from './LazyExperienceMountRuntimeProviders';
import { preloadStudioShellFeatureProviders } from '../../widgets/studio-shell/LazyStudioShellFeatureProviders';
import {
  getShellByKey,
  resolveExperienceMountForPathname,
} from './platformConfigHelpers';
import { hideClosedBuilderPages } from './closedBuilderPages';
import { normalizePlatformStudioToolsConfig } from '../../shared/api/contracts/studioTools/config';
import { rememberCulturePackIds } from './cultureMountSessionCache';
import { resolveStudioPageKeyForNavigation } from './resolveStudioPageKeyForNavigation';
import { resolvePortalShellFromPathname } from './PortalUrlResolver';
import { isVerticalPortalPath } from './clientVerticalExtension';
import { preloadShellLayoutEntry } from './resolvers';
import {
  preloadStudioPageChunk,
  scheduleIdleStudioPageWarmup,
} from '../routes/studioPageChunkPreload';
import {
  continueFirstPaintAfterBoot,
  startFirstPaintParallelLoads,
} from './firstPaintParallelLoads';

type PlatformConfigContextValue = {
  config: PlatformRuntimeConfig;
  version: string;
  /** Stable for the SPA session — routes must not read volatile CultureRegistry mid-render. */
  enabledCulturePackIds: readonly string[];
  refetch: () => Promise<unknown>;
};

const PlatformConfigContext = createContext<PlatformConfigContextValue | null>(null);

const PlatformConfigBootError: React.FC<{
  message: string;
  onRetry: () => void;
}> = ({ message, onRetry }) => {
  const t = useOptionalCultureT();

  return (
  <div className="flex min-h-screen w-full items-center justify-center bg-surface-loading p-6">
    <div className="w-full max-w-md rounded-xl border border-rose-200 bg-white p-6 shadow-sm">
      <h1 className="text-base font-semibold text-slate-900">{t('shell.platformConfigUnavailable')}</h1>
      <p className="mt-2 text-sm text-slate-600">{message}</p>
      <div className="mt-4">
        <AppButton intent="utility" size="sm" onClick={onRetry}>
          {t('errors.retry')}
        </AppButton>
      </div>
    </div>
  </div>
  );
};

/** Which runtime providers to warm for a path: a package portal's or the studio's. */
function runtimeProvidersWarmKind(pathname: string): 'portal' | 'studio' {
  return isVerticalPortalPath(pathname) ? 'portal' : 'studio';
}

export const PlatformConfigProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const t = useOptionalCultureT();
  const queryClient = useQueryClient();
  const { pathname } = useLocation();
  const isPublicRoute = isPublicAppPath(pathname);
  const {
    data: bootFromQuery,
    isLoading,
    isPending,
    isError,
    error,
    refetch,
  } = useAppBootQuery();
  const bootPayload = bootFromQuery
    ?? queryClient.getQueryData<AppBootResponse>(bootQueryKeys.active);

  useEffect(() => {
    startFirstPaintParallelLoads(pathname);
    if (bootPayload) {
      continueFirstPaintAfterBoot(bootPayload.runtimeConfig, pathname);
    }
  }, [bootPayload, pathname]);

  useEffect(() => {
    if (!bootPayload) {
      return;
    }

    bootstrapCultureRegistry({
      enabledCulturePackIds: bootPayload.cultures.enabledCulturePackIds,
      defaultCultureId: bootPayload.cultures.defaultCultureId,
      packs: bootPayload.cultures.packs ?? [],
    });
    seedAppBootQueryCaches(queryClient, bootPayload);
    setPlatformWebFonts(bootPayload.webFonts ?? []);
    bootstrapCultureTranslationRuntime(bootPayload.cultureTranslations);
    primePortalBrandCacheFromShells(bootPayload.runtimeConfig.shells);
  }, [bootPayload, queryClient]);

  const runtimeProvidersWarmKindRef = useRef<'portal' | 'studio' | null>(null);

  useEffect(() => {
    if (!bootPayload) {
      return;
    }
    const kind = runtimeProvidersWarmKind(pathname);
    if (runtimeProvidersWarmKindRef.current === kind) {
      return;
    }
    runtimeProvidersWarmKindRef.current = kind;
    if (kind === 'portal') {
      void preloadExperienceMountRuntimeProviders();
      return;
    }
    void preloadStudioShellFeatureProviders();
    void preloadExperienceMountRuntimeProviders();
  }, [bootPayload, pathname]);

  const portalNavWarmedRef = useRef(false);

  useEffect(() => {
    if (!bootPayload || isPublicRoute) {
      return;
    }
    if (isVerticalPortalPath(pathname)) {
      if (!portalNavWarmedRef.current) {
        portalNavWarmedRef.current = true;
        const mount = resolveExperienceMountForPathname(bootPayload.runtimeConfig, pathname);
        if (mount) {
          const pageKey = resolveStudioPageKeyForNavigation(
            bootPayload.runtimeConfig,
            mount.id,
            pathname,
          );
          preloadStudioPageChunk(bootPayload.runtimeConfig, bootPayload.runtimeConfig.version, pageKey);
          const portalShell = resolvePortalShellFromPathname(
            pathname,
            bootPayload.runtimeConfig,
            mount.id,
          );
          const shell = getShellByKey(bootPayload.runtimeConfig, portalShell.shellKey);
          if (shell?.enabled && shell.entry?.trim()) {
            preloadShellLayoutEntry(shell.entry);
          }
        }
        void import('./ExperienceHost');
      }
      return;
    }
    const mount = resolveExperienceMountForPathname(bootPayload.runtimeConfig, pathname);
    if (!mount) {
      return;
    }
    const pageKey = resolveStudioPageKeyForNavigation(
      bootPayload.runtimeConfig,
      mount.id,
      pathname,
    );
    preloadStudioPageChunk(bootPayload.runtimeConfig, bootPayload.runtimeConfig.version, pageKey);

    const portalShell = resolvePortalShellFromPathname(
      pathname,
      bootPayload.runtimeConfig,
      mount.id,
    );
    const shell = getShellByKey(bootPayload.runtimeConfig, portalShell.shellKey);
    if (shell?.enabled && shell.entry?.trim()) {
      preloadShellLayoutEntry(shell.entry);
    }

    void import('./ExperienceHost');
    scheduleIdleStudioPageWarmup(
      bootPayload.runtimeConfig,
      bootPayload.runtimeConfig.version,
      pageKey,
    );
  }, [bootPayload, isPublicRoute, pathname]);

  const stableCulturePackIdsRef = useRef<readonly string[]>([]);
  if (bootPayload?.cultures.enabledCulturePackIds?.length) {
    stableCulturePackIdsRef.current = bootPayload.cultures.enabledCulturePackIds;
    rememberCulturePackIds(bootPayload.cultures.enabledCulturePackIds);
  }

  const value = useMemo<PlatformConfigContextValue | null>(() => {
    if (!bootPayload) {
      return null;
    }

    primePortalBrandCacheFromShells(bootPayload.runtimeConfig.shells);

    const config = hideClosedBuilderPages(
      bootPayload.runtimeConfig,
      normalizePlatformStudioToolsConfig(bootPayload.studioTools),
      bootPayload.nodeFeatures,
    );

    return {
      config,
      version: config.version,
      enabledCulturePackIds: stableCulturePackIdsRef.current,
      refetch: async () => {
        await refetch();
      },
    };
  }, [bootPayload, refetch]);

  if (!value && !isPublicRoute) {
    const cachedBrand = readCachedPortalBrandForPathname(pathname);
    const bootStillPending = !bootPayload && (isPending || isLoading) && !isError;
    if (bootStillPending) {
      return (
        <AppRouteLoading
          logoSrc={cachedBrand?.logoUrl}
          logoAlt={cachedBrand?.title}
        />
      );
    }

    const message =
      error instanceof Error && error.message.trim()
        ? error.message
        : t('errors.platformConfigLoadFailed');
    return (
      <PlatformConfigBootError
        message={message}
        onRetry={() => {
          void refetch();
        }}
      />
    );
  }

  if (!value) {
    return <>{children}</>;
  }

  return (
    <PlatformConfigContext.Provider value={value}>{children}</PlatformConfigContext.Provider>
  );
};

export function usePlatformConfig(): PlatformConfigContextValue {
  const context = useContext(PlatformConfigContext);
  if (!context) {
    throw new Error('usePlatformConfig must be used within PlatformConfigProvider.');
  }
  return context;
}

export function useOptionalPlatformConfig(): PlatformConfigContextValue | null {
  return useContext(PlatformConfigContext);
}