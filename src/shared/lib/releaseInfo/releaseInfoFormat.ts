import type { ReleaseInfoPayload } from '../../api/contracts/releaseInfo/types';

/** Missing fields render as empty text; a half-filled release-info must not crash the About dialog. */
export function shortCommitSha(fullSha: string | null | undefined): string {
  const trimmed = (fullSha ?? '').trim();
  if (trimmed.length <= 8) return trimmed;
  return trimmed.slice(0, 8);
}

export function formatReleaseInfoClipboardText(
  info: ReleaseInfoPayload,
  options?: { verticalProductContext?: boolean },
): string {
  const productContext = options?.verticalProductContext === true;
  const lines = [
    ...(info.details?.runningPlatformVersion ? [`Platform: v${info.details.runningPlatformVersion}`] : []),
    ...(info.details?.packages ?? []).map((item) => `${item.name}: v${item.version}`),
    `${productContext ? 'Standards' : 'AppEndO Standards'}: v${info.standardsVersion ?? ''}`,
    `Build date: ${info.buildDateUtc ?? ''}`,
    ...(productContext ? [] : [`Commit: ${shortCommitSha(info.commitSha)}`]),
  ];
  return lines.join('\n');
}

export function formatBuildDateDisplay(buildDateUtc: string | null | undefined): string {
  if (!buildDateUtc) return '';
  const parsed = Date.parse(buildDateUtc);
  if (Number.isNaN(parsed)) return buildDateUtc;
  return new Date(parsed).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
}