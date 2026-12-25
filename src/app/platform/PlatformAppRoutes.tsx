import React from 'react';
import { Navigate, Routes, Route, useLocation } from 'react-router-dom';
import { RouteNotFoundPage } from '../../shared/ui/RouteNotFoundPage';
import { AppRouteLoading } from '../../components/AppRouteLoading';
import { LazyBoundary, lazyComponent } from '../../components/lazyComponent';
import { InstallGate } from '../../components/InstallGate';
import {
  DashboardSnapshotPage,
  ForcedPasswordChangePage,
  ForgotPasswordPage,
  InstallPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from '../routes/lazyPages';
import { ComponentDesignerOutlinePreviewRoute } from './ComponentDesignerOutlinePreviewRoute';
import { useAuth } from '../../contexts/AuthContext';
import { useOptionalPlatformConfig } from './PlatformConfigProvider';
import { getDefaultCulturePackId, getEnabledCulturePackIds } from '../../core/culture/CultureRegistry';
import { getRememberedCulturePackIds } from './cultureMountSessionCache';
import { getNonCultureEnabledMounts } from './platformConfigHelpers';
import { RootZonePage } from './RootZonePage';
import { PublicCultureScope } from './PublicCultureScope';
import { resolveInvalidCulturePrefixRedirect } from './LegacyAdminUrlResolver';
import { getPublicPortalExtension } from './clientVerticalExtension';
import { resolvePortalCultureLessRedirect } from './portalCultureLock';
import type { PlatformRuntimeConfig } from '../../shared/api/contracts/platform/types';
import { useAppBootQuery } from '../../shared/api/queries/boot';
import { PackagePublicPage } from './PackagePublicPage';

/** With the providers it renders in, so the shell is not drawn before them and then started over. */
const ExperienceHost = lazyComponent(async () => {
  const [host] = await Promise.all([
    import('./ExperienceHost'),
    import('./LazyExperienceMountRuntimeProviders').then((module) => module.preloadExperienceMountRuntimeProviders()),
  ]);
  return host.ExperienceHost;
});

const UnmatchedPlatformRoute: React.FC<{
  config: PlatformRuntimeConfig;
  enabledCultureIds: readonly string[];
}> = ({ config, enabledCultureIds }) => {
  const { pathname, search, hash } = useLocation();
  const redirectPath = resolveInvalidCulturePrefixRedirect(pathname);
  if (redirectPath) {
    return <Navigate to={redirectPath} replace />;
  }
  // `/{portal}/…` without a culture opens under the portal's default culture (#126).
  const cultureLessPath = resolvePortalCultureLessRedirect(
    pathname,
    config,
    enabledCultureIds,
    getDefaultCulturePackId(),
  );
  if (cultureLessPath) {
    return <Navigate to={`${cultureLessPath}${search}${hash}`} replace />;
  }
  return <RouteNotFoundPage variant="fullscreen" />;
};

const packagePublicPageRoutes = (
  pages: Array<{ packageId: string; pageKey: string; routePattern: string }>,
  culturePrefix: string,
  version: string,
): React.ReactNode => pages.map((page) => (
  <Route
    key={`package-public:${culturePrefix}:${page.packageId}:${page.pageKey}:${version}`}
    path={culturePrefix ? `${culturePrefix}/${page.routePattern}` : page.routePattern}
    element={withPublicPackageCulture(
      <PackagePublicPage packageId={page.packageId} pageKey={page.pageKey} />,
    )}
  />
));

const BootedPlatformRoutes: React.FC = () => {
  const platformConfig = useOptionalPlatformConfig();
  const packagePublicPages = useAppBootQuery().data?.packagePublicPages ?? [];
  if (!platformConfig) {
    return <AppRouteLoading />;
  }
  const { config, version, enabledCulturePackIds } = platformConfig;
  const nonCultureMounts = getNonCultureEnabledMounts(config);
  const rememberedCulturePackIds = getRememberedCulturePackIds();
  const cultureRouteIds = (enabledCulturePackIds?.length ?? 0) > 0
    ? enabledCulturePackIds
    : rememberedCulturePackIds.length > 0
      ? rememberedCulturePackIds
      : getEnabledCulturePackIds();

  return (
    <Routes>
      <Route path="/" element={<RootZonePage />} />
      {nonCultureMounts.map((mount) => {
        const routePath = mount.pathPrefix.replace(/^\//, '');
        return (
          <Route
            key={`${mount.id}:${version}`}
            path={`${routePath}/*`}
            element={<ExperienceHost mountId={mount.id} />}
          />
        );
      })}
      {cultureRouteIds.map((cultureId) => (
        <Route
          key={`shared-dashboard-snapshot:${cultureId}:${version}`}
          path={`${cultureId}/shared/dashboard-snapshots/:snapshotId`}
          element={withPublicCulture(<DashboardSnapshotPage />)}
        />
      ))}
      {cultureRouteIds.map((cultureId) => (
        <React.Fragment key={`package-public:${cultureId}:${version}`}>
          {packagePublicPageRoutes(packagePublicPages, cultureId, version)}
        </React.Fragment>
      ))}
      {cultureRouteIds.map((cultureId) => (
        <Route
          key={`culture:${cultureId}`}
          path={`${cultureId}/*`}
          element={<ExperienceHost mountId={cultureId} />}
        />
      ))}
      <Route
        path="*"
        element={withPublicCulture(
          <UnmatchedPlatformRoute config={config} enabledCultureIds={cultureRouteIds} />,
        )}
      />
    </Routes>
  );
};

const withPublicCulture = (element: React.ReactElement) => (
  <PublicCultureScope>{element}</PublicCultureScope>
);

const withPublicPackageCulture = (element: React.ReactElement) => (
  <PublicCultureScope withPackageTranslations>{element}</PublicCultureScope>
);

/** Member-facing public portal routes registered by the installed vertical, per culture. */
const renderPublicPortalRoutes = (): React.ReactNode => {
  const portal = getPublicPortalExtension();
  if (!portal) {
    return null;
  }
  const { Gate } = portal;
  return (
    <>
      {getEnabledCulturePackIds().map((cultureId) => (
        <React.Fragment key={`public-portal-${cultureId}`}>
          {portal.routes.flatMap((route) => route.suffixPaths.map((suffixPath) => (
            <Route
              key={`${cultureId}:${route.key}:${suffixPath}`}
              path={`${cultureId}/${portal.portalSegment}${suffixPath}`}
              element={withPublicCulture(<Gate><route.Page /></Gate>)}
            />
          )))}
        </React.Fragment>
      ))}
      {portal.legacyRedirects.map((redirect) => (
        <Route
          key={`legacy-redirect:${redirect.path}`}
          path={redirect.path}
          element={<Navigate to={redirect.to} replace />}
        />
      ))}
    </>
  );
};

/**
 * #437 — a user who must change their password sees only the change-password screen. The server
 * serves such a session the anonymous boot, so the signed-in experiences never resolve; the gate
 * sits here, before experience routing.
 */
const SignedInPlatformRoutes: React.FC = () => {
  const { isAuthenticated, mustChangePassword } = useAuth();
  if (isAuthenticated && mustChangePassword) {
    return withPublicCulture(<ForcedPasswordChangePage />);
  }
  return <BootedPlatformRoutes />;
};

const PublicAndSignedInPlatformRoutes: React.FC = () => {
  const boot = useAppBootQuery().data;
  const bootVersion = boot?.runtimeConfig.version ?? 'v';
  const packagePublicPages = boot?.packagePublicPages ?? [];
  return (
    <Routes>
      <Route path="/install" element={withPublicCulture(<InstallPage />)} />
      <Route path="/login" element={withPublicCulture(<LoginPage />)} />
      {renderPublicPortalRoutes()}
      <Route path="/register" element={withPublicCulture(<RegisterPage />)} />
      <Route path="/forgot-password" element={withPublicCulture(<ForgotPasswordPage />)} />
      <Route path="/reset-password" element={withPublicCulture(<ResetPasswordPage />)} />
      <Route path="/verify-email" element={withPublicCulture(<VerifyEmailPage />)} />
      <Route path="/shared/dashboard-snapshots/:snapshotId" element={withPublicCulture(<DashboardSnapshotPage />)} />
      {packagePublicPageRoutes(packagePublicPages, '', bootVersion)}
      <Route path="/studio/component-preview" element={<ComponentDesignerOutlinePreviewRoute />} />
      <Route path="*" element={<SignedInPlatformRoutes />} />
    </Routes>
  );
};

export const PlatformAppRoutes: React.FC = () => (
  <InstallGate>
    <LazyBoundary fallback={<AppRouteLoading />}>
      <PublicAndSignedInPlatformRoutes />
    </LazyBoundary>
  </InstallGate>
);
