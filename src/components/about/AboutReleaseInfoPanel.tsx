import React, { useCallback, useMemo, useState } from 'react';
import { Check, Copy, ScrollText } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { AppButton } from '../../shared/ui/AppButton';
import type { ReleaseInfoPayload } from '../../shared/api/contracts/releaseInfo/types';
import {
  formatBuildDateDisplay,
  formatReleaseInfoClipboardText,
  resolveDisplayedReleaseTag,
  shortCommitSha,
} from '../../shared/lib/releaseInfo/releaseInfoFormat';
import { cn } from '../../lib/utils';
import {
  BORDER_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../../shared/ui/neutralTones';

type AboutReleaseInfoPanelProps = {
  info: ReleaseInfoPayload;
  className?: string;
  onOpenChangelog: () => void;
  /** Installed product: Release shows its package tag; the platform name and the commit are not shown. */
  verticalProductReleaseContext?: boolean;
};

type RowProps = {
  label: string;
  value: string;
  mono?: boolean;
};

const InfoRow: React.FC<RowProps> = ({ label, value, mono = true }) => (
  <div className="grid grid-cols-[minmax(0,7.5rem)_1fr] gap-x-3 gap-y-0.5 items-baseline sm:grid-cols-[minmax(0,9rem)_1fr]">
    <dt className={cn('text-xs font-semibold', TEXT_MUTED_CLASS)}>{label}</dt>
    <dd className={cn('text-xs break-all', TEXT_STRONG_CLASS, mono && 'font-mono tabular-nums')}><bdi dir="ltr">{value}</bdi></dd>
  </div>
);

export const AboutReleaseInfoPanel: React.FC<AboutReleaseInfoPanelProps> = ({
  info,
  className,
  onOpenChangelog,
  verticalProductReleaseContext = false,
}) => {
  const t = useOptionalCultureT();
  const [copied, setCopied] = useState(false);
  const copyText = useMemo(
    () => formatReleaseInfoClipboardText(info, { verticalProductContext: verticalProductReleaseContext }),
    [info, verticalProductReleaseContext],
  );
  const releaseDisplay = resolveDisplayedReleaseTag(info, verticalProductReleaseContext);

  const handleCopy = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(copyText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard may be denied
    }
  }, [copyText]);

  const verticalProductPackage = info.verticalProductPackageVersion?.trim();

  return (
    <div
      className={cn('space-y-3 border-t pt-4 text-start', BORDER_DEFAULT_CLASS, className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className={cn('text-xs font-semibold', TEXT_MUTED_CLASS)}>{t('about.release.title')}</h4>
        <div className="flex flex-wrap items-center gap-2">
          <AppButton intent="secondary" size="sm" onClick={onOpenChangelog}>
            <ScrollText className="h-3.5 w-3.5" aria-hidden />
            {t('about.changelog.title')}
          </AppButton>
          <AppButton intent="secondary" size="sm" onClick={() => void handleCopy()}>
            <span className="inline-flex items-center gap-1.5">
              {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
              {copied ? t('about.release.copied') : t('about.release.copy')}
            </span>
          </AppButton>
        </div>
      </div>
      <dl className="space-y-2.5">
        <InfoRow label={t('about.release.release')} value={releaseDisplay} />
        <InfoRow label={t('about.release.package')} value={verticalProductPackage ? `v${verticalProductPackage}` : '—'} />
        <InfoRow label={t(verticalProductReleaseContext ? 'about.release.productStandards' : 'about.release.standards')} value={`v${info.standardsVersion}`} />
        <InfoRow label={t('about.release.buildDate')} value={formatBuildDateDisplay(info.buildDateUtc)} mono={false} />
        {verticalProductReleaseContext ? null : (
          <InfoRow label={t('about.release.commit')} value={shortCommitSha(info.commitSha)} />
        )}
      </dl>
    </div>
  );
};