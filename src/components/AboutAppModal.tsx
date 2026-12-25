import React, { Suspense, lazy, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Loader2, RefreshCw, X } from 'lucide-react';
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
import { AboutReleaseInfoPanel } from './about/AboutReleaseInfoPanel';
import {
  BORDER_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../shared/ui/neutralTones';

/** Release notes render Markdown, which brings the rich-text library; load it when they open. */
const AboutChangelogDialog = lazy(async () => ({
  default: (await import('./about/AboutChangelogDialog')).AboutChangelogDialog,
}));

interface AboutAppModalProps {
  open: boolean;
  onClose: () => void;
  brand?: ResolvedPortalBrand | null;
  /** When true, show private-vertical package version (auto-detected from `/private-vertical/` URL when omitted). */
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
  const publicPortal = getPublicPortalExtension();
  const showVerticalProductPackage = Boolean(publicPortal)
    && (showVerticalProductPackageVersion ?? publicPortal?.pathnameHasPortalSegment(pathname) ?? false);
  const [changelogOpen, setChangelogOpen] = useState(false);

  const releaseInfoQuery = useReleaseInfoQuery(open);
  const changelogQuery = useReleaseChangelogQuery(changelogOpen);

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
        shellWidthClassName="w-[662px] max-w-[calc(100vw-32px)]"
      >
        <DialogBody gradient={false} outerClassName="!mx-0 min-h-0 flex-1 overflow-y-auto" innerClassName="!p-0">
          <div className={`relative overflow-hidden border-b ${BORDER_DEFAULT_CLASS}`}>
            <div
              aria-hidden
              className="pointer-events-none absolute -left-10 -top-10 h-28 w-28 rounded-full bg-emerald-glow-a22 blur-3xl"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute -right-8 top-0 h-24 w-24 rounded-full bg-indigo-glow-a16 blur-3xl"
            />
            <div className="header-line-pattern relative bg-gradient-to-br from-primary-subtle/85 via-white to-white px-8 py-6">
              <div className="flex justify-center">
                <AppEndLogo src={brand?.logoUrl} alt={brand?.title} />
              </div>
            </div>
            {/* Outside the pattern box: that box makes every direct child position: relative. */}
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
          </div>

          <div
            className={cn('space-y-5 bg-surface-elevated p-6 sm:p-8', showVerticalProductPackage && 'text-start')}
            dir={showVerticalProductPackage ? 'rtl' : undefined}
            lang={showVerticalProductPackage ? 'ar' : undefined}
          >
            <div className="space-y-2">
              <h3 className={`text-xl font-bold ${TEXT_STRONG_CLASS}`}>{headline}</h3>
              <p className={`text-sm leading-relaxed whitespace-pre-wrap ${TEXT_MUTED_CLASS}`}>{body}</p>
            </div>

            {releaseInfoFailed ? (
              <div className="flex flex-wrap items-center gap-2" role="alert">
                <p className="text-xs font-semibold text-rose-600">{t('about.releaseInfoFailed')}</p>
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
              <p className={`flex items-center gap-2 text-sm ${TEXT_MUTED_CLASS}`} role="status">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                {t('about.release.loading')}
              </p>
            ) : (
              <AboutReleaseInfoPanel
                info={releaseInfoQuery.data}
                verticalProductReleaseContext={showVerticalProductPackage}
                onOpenChangelog={() => setChangelogOpen(true)}
              />
            )}
          </div>
        </DialogBody>
      </AppDialogShell>

      {changelogOpen ? (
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