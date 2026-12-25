import React from 'react';
import { CalendarDays, GitCommitHorizontal, Package, ShieldCheck, Tag, type LucideIcon } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import type { ReleaseInfoPayload } from '../../shared/api/contracts/releaseInfo/types';
import {
  formatBuildDateDisplay,
  resolveDisplayedReleaseTag,
  shortCommitSha,
} from '../../shared/lib/releaseInfo/releaseInfoFormat';
import { cn } from '../../lib/utils';
import { UiSkeleton } from '../../shared/ui/UiSkeleton';
import {
  BORDER_DEFAULT_CLASS,
  DIVIDE_SUBTLE_CLASS,
  SURFACE_BG_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../shared/ui/neutralTones';
import { TYPE_BODY_CLASS } from '../../shared/ui/typographyRoles';

type AboutReleaseInfoPanelProps = {
  info: ReleaseInfoPayload;
  /** Installed product: Release shows its package tag; the platform name and the commit are not shown. */
  verticalProductReleaseContext?: boolean;
};

const LIST_CLASS = cn('divide-y overflow-hidden rounded-lg border text-start', BORDER_DEFAULT_CLASS, DIVIDE_SUBTLE_CLASS, SURFACE_BG_CLASS);
const ROW_CLASS = 'flex min-h-10 items-center justify-between gap-4 px-3 py-2';

type RowProps = {
  icon: LucideIcon;
  iconClassName: string;
  label: string;
  value: string;
};

const InfoRow: React.FC<RowProps> = ({ icon: Icon, iconClassName, label, value }) => (
  <div className={ROW_CLASS}>
    <dt className={cn('flex shrink-0 items-center gap-2', TYPE_BODY_CLASS, TEXT_SECONDARY_CLASS)}>
      <Icon className={cn('h-4 w-4 shrink-0', iconClassName)} aria-hidden />
      {label}
    </dt>
    <dd className={cn('min-w-0 break-words text-end text-sm font-semibold tabular-nums', TEXT_STRONG_CLASS)}>
      <bdi dir="ltr">{value}</bdi>
    </dd>
  </div>
);

export const AboutReleaseInfoPanel: React.FC<AboutReleaseInfoPanelProps> = ({
  info,
  verticalProductReleaseContext = false,
}) => {
  const t = useOptionalCultureT();
  const productPackageVersion = info.verticalProductPackageVersion?.trim();

  return (
    <dl aria-label={t('about.release.title')} className={LIST_CLASS}>
      <InfoRow
        icon={Tag}
        iconClassName="text-indigo-600"
        label={t('about.release.release')}
        value={resolveDisplayedReleaseTag(info, verticalProductReleaseContext)}
      />
      {/* A bare platform has no product package, so there is nothing to show. */}
      {productPackageVersion ? (
        <InfoRow
          icon={Package}
          iconClassName="text-violet-600"
          label={t('about.release.package')}
          value={`v${productPackageVersion}`}
        />
      ) : null}
      <InfoRow
        icon={ShieldCheck}
        iconClassName="text-emerald-600"
        label={t(verticalProductReleaseContext ? 'about.release.productStandards' : 'about.release.standards')}
        value={`v${info.standardsVersion}`}
      />
      <InfoRow
        icon={CalendarDays}
        iconClassName="text-amber-600"
        label={t('about.release.buildDate')}
        value={formatBuildDateDisplay(info.buildDateUtc)}
      />
      {verticalProductReleaseContext ? null : (
        <InfoRow
          icon={GitCommitHorizontal}
          iconClassName="text-cyan-600"
          label={t('about.release.commit')}
          value={shortCommitSha(info.commitSha)}
        />
      )}
    </dl>
  );
};

/** Same height as the four usual rows, so the dialog does not jump when the details arrive. */
export const AboutReleaseInfoSkeleton: React.FC = () => {
  const t = useOptionalCultureT();
  return (
    <div role="status" className={LIST_CLASS}>
      <span className="sr-only">{t('about.release.loading')}</span>
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className={ROW_CLASS} aria-hidden>
          <UiSkeleton className="h-4 w-28 rounded-sm" />
          <UiSkeleton className="h-4 w-20 rounded-sm" />
        </div>
      ))}
    </div>
  );
};
