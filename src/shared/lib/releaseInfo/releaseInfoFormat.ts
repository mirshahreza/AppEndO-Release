import type { ReleaseInfoPayload } from '../../api/contracts/releaseInfo/types';

/** Missing fields render as empty text; a half-filled release-info must not crash the About dialog. */
export function shortCommitSha(fullSha: string | null | undefined): string {
  const trimmed = (fullSha ?? '').trim();
  if (trimmed.length <= 8) return trimmed;
  return trimmed.slice(0, 8);
}

// appendo-package:private-vertical:start
export function verticalProductPackageReleaseTag(verticalProductPackageVersion: string | null | undefined): string {
  const trimmed = (verticalProductPackageVersion ?? '').trim();
  return trimmed ? `private-vertical/v${trimmed}` : 'private-vertical/v0.0.0';
}
// appendo-package:private-vertical:end

export function resolveDisplayedReleaseTag(info: ReleaseInfoPayload, verticalProductContext: boolean): string {
  // appendo-package:private-vertical:start
  if (verticalProductContext && info.platformVersion?.trim()) {
    return verticalProductPackageReleaseTag(info.platformVersion);
  }
  // appendo-package:private-vertical:end
  return info.releaseTag ?? '';
}

export function formatReleaseInfoClipboardText(
  info: ReleaseInfoPayload,
  options?: { verticalProductContext?: boolean },
): string {
  const productContext = options?.verticalProductContext === true;
  const releaseLine = resolveDisplayedReleaseTag(info, productContext);
  const lines = [
    `Release: ${releaseLine}`,
    // appendo-package:private-vertical:start
    `private-vertical package: v${info.verticalProductPackageVersion ?? ''}`,
    // appendo-package:private-vertical:end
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