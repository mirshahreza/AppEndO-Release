import React, { useId } from 'react';
import { CalendarDays, GitCommitHorizontal, Layers, Package, ShieldCheck, type LucideIcon } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import type { ReleaseInfoPayload } from '../../shared/api/contracts/releaseInfo/types';
import {
  formatBuildDateDisplay,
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
import { TYPE_BODY_CLASS, TYPE_SECTION_TITLE_CLASS } from '../../shared/ui/typographyRoles';

type AboutReleaseInfoPanelProps = {
  info: ReleaseInfoPayload;
  /** Installed product: the platform name and the commit are not shown. */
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
    <dt className={cn('flex min-w-0 items-center gap-2 break-words', TYPE_BODY_CLASS, TEXT_SECONDARY_CLASS)}>
      <Icon className={cn('h-4 w-4 shrink-0', iconClassName)} aria-hidden />
      {label}
    </dt>
    <dd className={cn('shrink-0 text-end text-sm font-semibold tabular-nums', TEXT_STRONG_CLASS)}>
      <bdi dir="ltr">{value}</bdi>
    </dd>
  </div>
);

export const AboutReleaseInfoPanel: React.FC<AboutReleaseInfoPanelProps> = ({
  info,
  verticalProductReleaseContext = false,
}) => {
  const t = useOptionalCultureT();
  const packagesTitleId = useId();
  const platformVersion = info.details?.runningPlatformVersion;
  const packages = info.details?.packages ?? [];

  return (
    <div className="space-y-4">
      {/* A bare platform has no package, so there is nothing to show. */}
      {packages.length > 0 ? (
        <section className="space-y-2">
          <h4 id={packagesTitleId} className={cn('text-start', TYPE_SECTION_TITLE_CLASS, TEXT_STRONG_CLASS)}>
            {t('about.packages.title')}
          </h4>
          <dl aria-labelledby={packagesTitleId} className={LIST_CLASS}>
            {packages.map((item) => (
              <InfoRow
                key={item.id}
                icon={Package}
                iconClassName="text-violet-600"
                label={item.name}
                value={`v${item.version}`}
              />
            ))}
          </dl>
        </section>
      ) : null}
      <dl aria-label={t('about.release.title')} className={LIST_CLASS}>
        {platformVersion ? (
          <InfoRow
            icon={Layers}
            iconClassName="text-indigo-600"
            label={t('about.release.platform')}
            value={`v${platformVersion}`}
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
    </div>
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
