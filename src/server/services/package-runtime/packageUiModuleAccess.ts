import type { AuthRequestContext } from '../../middleware/auth.middleware';
import { listPageModuleFiles } from '../../../core/platform-registry/PlatformRegistryFileStore';
import { parsePackagePageLoaderRef } from '../../../shared/api/contracts/package-manifest/extensionUiRoutes';
import { userCanOpenPage } from '../feedback/feedbackPageAccess';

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
  return listPageModuleFiles().some((page) => {
    if (page.loaderKind !== 'package') return false;
    const ref = parsePackagePageLoaderRef(page.loaderRef ?? '');
    return ref?.packageId === packageId
      && normalizeKey(ref.pageKey) === key
      && userCanOpenPage(page.pageKey, auth);
  });
};
