import { getSoftNavigationExtension } from './clientVerticalExtension';

/**
 * React key for `DynamicOutlet` — vertical record-detail section URLs must reuse one mount
 * (same page module + record + mode), not remount on every rail click.
 */
export function resolveExperiencePageOutletKey(pageKey: string, pathname: string): string {
  return getSoftNavigationExtension()?.resolveOutletKey(pageKey, pathname) ?? `${pageKey}:${pathname}`;
}

/** Shell formatted-reveal identity — keep record-detail section swaps from resetting the cover tree. */
export function resolveShellFormattedRevealResetKey(pathname: string): string {
  return getSoftNavigationExtension()?.resolveFormattedRevealResetKey(pathname) ?? pathname;
}
