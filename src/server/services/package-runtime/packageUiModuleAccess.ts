import type { AuthRequestContext } from '../../middleware/auth.middleware';
import { parsePackagePageLoaderRef } from '../../../shared/api/contracts/package-manifest/extensionUiRoutes';
import { listInstalledPages, userCanOpenPage } from '../feedback/feedbackPageAccess';

const normalizeKey = (value: string): string => value.trim().toLowerCase();

/**
 * A signed-in user may load the code of a package page they may open. A module that no page
 * uses stays ADMIN only.
 */
export const userCanLoadPackageUiModule = (
  packageId: string,
  moduleKey: string,
  auth: AuthRequestContext | undefined,
): boolean => {
  const key = normalizeKey(moduleKey);
  if (!auth?.userId || !packageId || !key) return false;
  const pages = listInstalledPages();
  return pages.pageModules.some((page) => {
    if (page.loaderKind !== 'package') return false;
    const ref = parsePackagePageLoaderRef(page.loaderRef ?? '');
    return ref?.packageId === packageId
      && normalizeKey(ref.pageKey) === key
      && userCanOpenPage(page.pageKey, auth, pages);
  });
};
