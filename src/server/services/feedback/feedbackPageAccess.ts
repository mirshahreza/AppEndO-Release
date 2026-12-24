import type { AuthRequestContext } from '../../middleware/auth.middleware';
import type {
  PlatformPageModule,
  PlatformRouteBinding,
} from '../../../shared/api/contracts/platform/types';
import {
  canAccessManagedFunction,
  normalizeFunctionAccessControl,
  type FunctionAccessControl,
} from '../../../shared/api/contracts/server-functions/accessControl';
import { parsePlatformRouteBindingAuth } from '../../../shared/api/contracts/platform/platformAccessControl';
import {
  listPageModuleFiles,
  listRouteBindingFiles,
} from '../../../core/platform-registry/PlatformRegistryFileStore';
import { loadAllDeploymentPlatformRows, mergeDeploymentPlatformRows } from '../platform/packageDeploymentToPlatformRows';

/**
 * Who may read the comments of a page (#439): whoever may open the page. The same rule the
 * route guard (`RequireRouteBindingAccess`) applies: the binding's own auth, else the page
 * module's default roles. A page with no enabled binding, or a disabled page module, is
 * open to nobody but admins.
 */
const bindingAccessControl = (
  binding: PlatformRouteBinding,
  pageModule: PlatformPageModule | null,
): FunctionAccessControl => {
  if (binding.auth != null) return parsePlatformRouteBindingAuth(binding.auth);
  const defaultRoles = pageModule?.defaultRoles?.filter(Boolean) ?? [];
  if (defaultRoles.length === 0) return parsePlatformRouteBindingAuth(null);
  return normalizeFunctionAccessControl({
    accessMode: 'specific',
    allowRoles: defaultRoles,
    allowUsers: [],
    denyRoles: [],
    denyUsers: [],
  });
};

const roleNames = (auth: AuthRequestContext): string[] => {
  const roles = new Set<string>();
  for (const role of [...(auth.roles ?? []), auth.role ?? '']) {
    const normalized = String(role || '').trim().toUpperCase();
    if (normalized) roles.add(normalized);
  }
  return [...roles];
};

export const canAuthOpenPage = (input: {
  pageKey: string;
  auth: AuthRequestContext;
  bindings: PlatformRouteBinding[];
  pageModule: PlatformPageModule | null;
}): boolean => {
  const roles = roleNames(input.auth);
  const principal = {
    isAuthenticated: Boolean(input.auth.userId),
    isAdmin: roles.includes('ADMIN'),
    userId: input.auth.userId,
    roles,
  };
  if (principal.isAdmin) return true;
  if (input.pageModule && input.pageModule.enabled === false) return false;
  return input.bindings
    .filter((binding) => binding.enabled && binding.pageKey === input.pageKey)
    .some((binding) => canAccessManagedFunction(principal, bindingAccessControl(binding, input.pageModule)));
};

type InstalledPages = { pageModules: PlatformPageModule[]; bindings: PlatformRouteBinding[] };

/**
 * The pages of the platform registry and of the installed packages, merged as in the runtime config:
 * most packages keep their pages only in their deployment record.
 */
export const listInstalledPages = (): InstalledPages => mergeDeploymentPlatformRows({
  mounts: [],
  shells: [],
  shellRules: [],
  pageModules: listPageModuleFiles(),
  bindings: listRouteBindingFiles(),
}, loadAllDeploymentPlatformRows());

/** Applies `canAuthOpenPage` to an installed page. */
export const userCanOpenPage = (
  pageKey: string,
  auth: AuthRequestContext,
  pages: InstalledPages = listInstalledPages(),
): boolean => {
  const key = pageKey.trim();
  if (!key) return false;
  return canAuthOpenPage({
    pageKey: key,
    auth,
    bindings: pages.bindings,
    pageModule: pages.pageModules.find((page) => page.pageKey === key) ?? null,
  });
};

/** Distinct page keys the principal may open (for the page-comments hub). */
export const listAccessiblePageKeys = (auth: AuthRequestContext): string[] => {
  const pages = listInstalledPages();
  const pageKeys = new Set<string>();
  for (const binding of pages.bindings) {
    if (!binding.enabled) continue;
    const pageKey = binding.pageKey?.trim();
    if (pageKey && userCanOpenPage(pageKey, auth, pages)) pageKeys.add(pageKey);
  }
  return [...pageKeys].sort((left, right) => left.localeCompare(right));
};
