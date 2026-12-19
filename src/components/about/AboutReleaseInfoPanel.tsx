import React, { useCallback, useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { AppButton } from '../../shared/ui/AppButton';
import type { ReleaseInfoPayload } from '../../shared/api/contracts/releaseInfo/types';
import {
  formatBuildDateDisplay,
  formatReleaseInfoClipboardText,
  resolveDisplayedReleaseTag,
  shortCommitSha,
} from '../../shared/lib/releaseInfo/releaseInfoFormat';
import { cn } from '../../lib/utils';

type AboutReleaseInfoPanelProps = {
  info: ReleaseInfoPayload;
  className?: string;
  onOpenChangelog: () => void;
  /** When true, Release shows the private-vertical package tag (`private-vertical/vX.Y.Z`). */
  verticalProductReleaseContext?: boolean;
};

type RowProps = {
  label: string;
  value: string;
  mono?: boolean;
};

const InfoRow: React.FC<RowProps> = ({ label, value, mono = true }) => (
  <div className="grid grid-cols-[minmax(0,7.5rem)_1fr] gap-x-3 gap-y-0.5 items-baseline sm:grid-cols-[minmax(0,9rem)_1fr]">
    <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</dt>
    <dd className={cn('text-xs text-slate-800 break-all', mono && 'font-mono tabular-nums')}>{value}</dd>
  </div>
);

export const AboutReleaseInfoPanel: React.FC<AboutReleaseInfoPanelProps> = ({
  info,
  className,
  onOpenChangelog,
  verticalProductReleaseContext = false,
}) => {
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
      dir="ltr"
      lang="en"
      className={cn(
        'rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 space-y-3 text-left',
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Build & release</p>
        <div className="flex flex-wrap items-center gap-2">
          <AppButton intent="secondary" size="sm" onClick={onOpenChangelog}>
            Changelog
          </AppButton>
          <AppButton intent="secondary" size="sm" onClick={() => void handleCopy()}>
            <span className="inline-flex items-center gap-1.5">
              {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
              {copied ? 'Copied' : 'Copy version info'}
            </span>
          </AppButton>
        </div>
      </div>
      <dl className="space-y-2.5">
        <InfoRow label="Release" value={releaseDisplay} />
        <InfoRow label="private-vertical package" value={verticalProductPackage ? `v${verticalProductPackage}` : '—'} />
        <InfoRow label="AppEndO Standards" value={`v${info.standardsVersion}`} />
        <InfoRow label="Build date" value={formatBuildDateDisplay(info.buildDateUtc)} mono={false} />
        <InfoRow label="Commit" value={shortCommitSha(info.commitSha)} />
      </dl>
    </div>
  );
};