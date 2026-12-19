import { getSoftNavigationExtension } from './clientVerticalExtension';

/** Route-family switches that must not run the shell formatted-reveal cover. */
export const isShellSoftNavigation = (fromPathname: string, toPathname: string): boolean => {
  const vertical = getSoftNavigationExtension();
  return Boolean(
    vertical
    && (
      vertical.isRecordDetailSoftNavigation(fromPathname, toPathname)
      || vertical.isPortalSoftNavigation(fromPathname, toPathname)
    ),
  );
};
