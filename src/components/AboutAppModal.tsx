import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';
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
import { cn } from '../lib/utils';
import { useReleaseChangelogQuery, useReleaseInfoQuery } from '../shared/api/queries/releaseInfo';
import { AboutReleaseInfoPanel } from './about/AboutReleaseInfoPanel';
import { AboutChangelogDialog } from './about/AboutChangelogDialog';
import { PROJECT_STANDARDS } from '../config/projectStandards';
import type { ReleaseInfoPayload } from '../shared/api/contracts/releaseInfo/types';

interface AboutAppModalProps {
  open: boolean;
  onClose: () => void;
  brand?: ResolvedPortalBrand | null;
  /** When true, show private-vertical package version (auto-detected from `/private-vertical/` URL when omitted). */
  showVerticalProductPackageVersion?: boolean;
}

function buildFallbackReleaseInfo(verticalPackageVersion: string): ReleaseInfoPayload {
  return {
    success: true,
    releaseTag: 'release/v0.0.0',
    platformVersion: '0.0.0',
    verticalProductPackageVersion: verticalPackageVersion,
    standardsVersion: PROJECT_STANDARDS.version,
    buildDateUtc: new Date().toISOString(),
    commitSha: '00000000',
  };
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
  const headline = showVerticalProductPackage && cultureAboutTitle !== verticalProductAboutTitleKey
    ? cultureAboutTitle
    : brand?.aboutTitle?.trim() || DEFAULT_PORTAL_ABOUT_TITLE;
  const body = showVerticalProductPackage && cultureAboutBody !== verticalProductAboutBodyKey
    ? cultureAboutBody
    : brand?.aboutBody?.trim() || DEFAULT_PORTAL_ABOUT_BODY;

  const releaseInfo =
  releaseInfoQuery.data
  ?? buildFallbackReleaseInfo(showVerticalProductPackage ? publicPortal?.packageVersion ?? '' : '');

  return (
    <>
      <AppDialogShell
        open={open}
        backdrop="admin"
        size="auto"
        onClose={onClose}
        onBackdropClick={onClose}
        ariaLabel={headline}
        shellOrbitBorder
        shellClassName="overflow-hidden p-0 w-[662px] max-w-[calc(100vw-32px)]"
      >
        <DialogBody gradient={false} outerClassName="!mx-0 flex-1 min-h-0" innerClassName="!p-0">
          <div className="relative overflow-hidden border-b border-slate-200">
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
          </div>

          <div
            className={cn('space-y-5 bg-surface-elevated p-6 sm:p-8', showVerticalProductPackage && 'text-start')}
            dir={showVerticalProductPackage ? 'rtl' : undefined}
            lang={showVerticalProductPackage ? 'ar' : undefined}
          >
            <div className="space-y-2">
              <h3 className="text-lg font-black tracking-tight text-slate-900">{headline}</h3>
              <p className="text-sm leading-relaxed text-slate-500 whitespace-pre-wrap">{body}</p>
            </div>

            <AboutReleaseInfoPanel
              info={releaseInfo}
              verticalProductReleaseContext={showVerticalProductPackage}
              onOpenChangelog={() => setChangelogOpen(true)}
            />
          </div>
        </DialogBody>
      </AppDialogShell>

      <AboutChangelogDialog
        open={changelogOpen}
        onClose={() => setChangelogOpen(false)}
        sections={changelogQuery.data?.sections ?? []}
        loading={changelogQuery.isLoading}
      />
    </>
  );
};