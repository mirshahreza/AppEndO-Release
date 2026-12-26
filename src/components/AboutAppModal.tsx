import React, { Suspense, lazy, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { RefreshCw, X } from 'lucide-react';
import { hasRequiredRole } from '../app/guards/roleAccess';
import { useAuth } from '../contexts/AuthContext';
import { useOptionalCultureT } from '../core/culture/CultureContext';
import { getPublicPortalExtension } from '../app/platform/clientVerticalExtension';
import { AppEndLogo } from './AppEndLogo';
import {
  AppDialogShell,
  DialogBody,
} from '../shared/ui/dialog';
import {
  DEFAULT_PORTAL_ABOUT_BODY,
  DEFAULT_PORTAL_ABOUT_TITLE,
  type ResolvedPortalBrand,
} from '../shared/api/contracts/platform/portalBrand';
import { AppButton } from '../shared/ui/AppButton';
import { cn } from '../lib/utils';
import { useReleaseChangelogQuery, useReleaseInfoQuery } from '../shared/api/queries/releaseInfo';
import { AboutDialogFooter } from './about/AboutDialogFooter';
import { AboutReleaseInfoPanel, AboutReleaseInfoSkeleton } from './about/AboutReleaseInfoPanel';
import { TEXT_SECONDARY_CLASS, TEXT_STRONG_CLASS } from '../shared/ui/neutralTones';
import { TYPE_BODY_CLASS, TYPE_PAGE_TITLE_CLASS } from '../shared/ui/typographyRoles';

/** Release notes render Markdown, which brings the rich-text library; load it when they open. */
const AboutChangelogDialog = lazy(async () => ({
  default: (await import('./about/AboutChangelogDialog')).AboutChangelogDialog,
}));

interface AboutAppModalProps {
  open: boolean;
  onClose: () => void;
  brand?: ResolvedPortalBrand | null;
  /** When true, use the installed product's own About text (auto-detected from `/private-vertical/` URL when omitted). */
  showVerticalProductPackageVersion?: boolean;
}

export const AboutAppModal = ({
  open,
  onClose,
  brand = null,
  showVerticalProductPackageVersion,
}: AboutAppModalProps) => {
  const t = useOptionalCultureT();
  const { pathname } = useLocation();
  const { currentUser } = useAuth();
  // Versions, build details and release notes are technical: other users see the logo, name and description.
  const canSeeTechnicalInfo = hasRequiredRole(currentUser, ['ADMIN', 'DEVELOPER']);
  const publicPortal = getPublicPortalExtension();
  const showVerticalProductPackage = Boolean(publicPortal)
    && (showVerticalProductPackageVersion ?? publicPortal?.pathnameHasPortalSegment(pathname) ?? false);
  const [changelogOpen, setChangelogOpen] = useState(false);

  const releaseInfoQuery = useReleaseInfoQuery(open && canSeeTechnicalInfo);
  const changelogQuery = useReleaseChangelogQuery(changelogOpen && canSeeTechnicalInfo);

  const verticalProductAboutTitleKey = 'vertical.selfReg.portal.aboutTitle';
  const verticalProductAboutBodyKey = 'vertical.selfReg.portal.aboutBody';
  const cultureAboutTitle = t(verticalProductAboutTitleKey);
  const cultureAboutBody = t(verticalProductAboutBodyKey);
  // A portal without its own text carries the built-in English one: show that in the user's language.
  const brandTitle = brand?.aboutTitle?.trim();
  const brandBody = brand?.aboutBody?.trim();
  const headline = showVerticalProductPackage && cultureAboutTitle !== verticalProductAboutTitleKey
    ? cultureAboutTitle
    : brandTitle && brandTitle !== DEFAULT_PORTAL_ABOUT_TITLE ? brandTitle : t('about.defaultTitle');
  const body = showVerticalProductPackage && cultureAboutBody !== verticalProductAboutBodyKey
    ? cultureAboutBody
    : brandBody && brandBody !== DEFAULT_PORTAL_ABOUT_BODY ? brandBody : t('about.defaultBody');

  // The queries also resolve for a refused request, so its body must not reach the panels.
  const releaseInfoFailed = releaseInfoQuery.isError || Boolean(releaseInfoQuery.data && !releaseInfoQuery.data.success);
  const changelogFailed = changelogQuery.isError || Boolean(changelogQuery.data && !changelogQuery.data.success);

  return (
    <>
      <AppDialogShell
        open={open}
        backdrop="admin"
        size="auto"
        compactPresentation="card"
        onClose={onClose}
        closeOnEscape={!changelogOpen}
        onBackdropClick={onClose}
        ariaLabel={headline}
        shellOrbitBorder
        shellClassName="overflow-hidden p-0"
        shellWidthClassName="w-[480px] max-w-[calc(100vw-32px)]"
      >
        <div className="flex min-h-0 flex-1 flex-col" {...(showVerticalProductPackage ? { dir: 'rtl', lang: 'ar' } : {})}>
          <DialogBody gradient={false} outerClassName="!mx-0 min-h-0 flex-1 overflow-y-auto" innerClassName="!p-0">
            <div className="absolute end-3 top-3 z-[2]">
              <AppButton
                closeIcon
                size="icon-sm"
                onClick={onClose}
                title={t('actions.close')}
                aria-label={t('actions.close')}
              >
                <X className="h-4 w-4" />
              </AppButton>
            </div>

            <div className="space-y-6 bg-gradient-to-b from-primary-subtle/60 to-transparent to-40% px-6 pb-6 pt-10 sm:px-8">
              <div className="flex flex-col items-center text-center">
                <AppEndLogo src={brand?.logoUrl} alt={brand?.title} />
                <h3 className={cn('mt-6 text-balance', TYPE_PAGE_TITLE_CLASS, TEXT_STRONG_CLASS)}>{headline}</h3>
                <p className={cn('mt-2 whitespace-pre-wrap text-pretty leading-relaxed', TYPE_BODY_CLASS, TEXT_SECONDARY_CLASS)}>{body}</p>
              </div>

              {!canSeeTechnicalInfo ? null : releaseInfoFailed ? (
                <div className="flex flex-wrap items-center justify-center gap-2" role="alert">
                  <p className="text-sm text-rose-600">{t('about.releaseInfoFailed')}</p>
                  <AppButton
                    intent="utility"
                    size="sm"
                    disabled={releaseInfoQuery.isFetching}
                    onClick={() => { void releaseInfoQuery.refetch(); }}
                  >
                    <RefreshCw className={cn('h-3.5 w-3.5', releaseInfoQuery.isFetching && 'animate-spin')} aria-hidden />
                    {t('errors.retry')}
                  </AppButton>
                </div>
              ) : !releaseInfoQuery.data ? (
                <AboutReleaseInfoSkeleton />
              ) : (
                <AboutReleaseInfoPanel
                  info={releaseInfoQuery.data}
                  verticalProductReleaseContext={showVerticalProductPackage}
                />
              )}
            </div>
          </DialogBody>
          {canSeeTechnicalInfo ? (
            <AboutDialogFooter
              info={releaseInfoFailed ? undefined : releaseInfoQuery.data}
              verticalProductReleaseContext={showVerticalProductPackage}
              onOpenChangelog={() => setChangelogOpen(true)}
            />
          ) : null}
        </div>
      </AppDialogShell>

      {changelogOpen && canSeeTechnicalInfo ? (
        <Suspense fallback={null}>
          <AboutChangelogDialog
            open
            onClose={() => setChangelogOpen(false)}
            sections={changelogQuery.data?.sections ?? []}
            loading={changelogQuery.isLoading}
            failed={changelogFailed}
            isRetrying={changelogQuery.isFetching}
            onRetry={() => { void changelogQuery.refetch(); }}
          />
        </Suspense>
      ) : null}
    </>
  );
};