import React from 'react';
import { useOptionalCulture, useOptionalCultureT } from '../../core/culture/CultureContext';
import { AppRouteLoading } from '../../components/AppRouteLoading';
import { useOptionalPlatformConfig } from './PlatformConfigProvider';
import { PackagePageModule } from './PackagePageModule';
import { useAppBootQuery } from '../../shared/api/queries/boot';
import {
  buildPackagePageLoaderRef,
  type PackagePublicPage as PackagePublicPageContract,
} from '../../shared/api/contracts/package-manifest/packageSurface';
import { cn } from '../../lib/utils';
import { SURFACE_BG_CLASS, TEXT_DEFAULT_CLASS, TEXT_MUTED_CLASS } from '../../shared/ui/neutralTones';

export const PackagePublicPage: React.FC<{
  packageId: string;
  pageKey: string;
}> = ({ packageId, pageKey }) => {
  const t = useOptionalCultureT();
  const culture = useOptionalCulture();
  const platform = useOptionalPlatformConfig();
  const bootQuery = useAppBootQuery();
  const pages = bootQuery.data?.packagePublicPages ?? [];
  const listed = pages.some((page: PackagePublicPageContract) => (
    page.packageId === packageId && page.pageKey === pageKey
  ));

  if (bootQuery.isLoading && !bootQuery.data) {
    return <AppRouteLoading />;
  }

  if (!listed) {
    return (
      <div className={cn('flex h-screen w-full items-center justify-center px-6 text-center', SURFACE_BG_CLASS)}>
        <div>
          <p className={cn('text-sm font-semibold', TEXT_DEFAULT_CLASS)}>
            {t('packages.publicPage.unavailable')}
          </p>
          <p className={cn('mt-1 text-xs font-normal', TEXT_MUTED_CLASS)}>
            {t('packages.publicPage.unavailableHint')}
          </p>
        </div>
      </div>
    );
  }

  if (!platform || (culture && !culture.ready)) {
    return <AppRouteLoading />;
  }

  return <PackagePageModule loaderRef={buildPackagePageLoaderRef(packageId, pageKey)} />;
};
