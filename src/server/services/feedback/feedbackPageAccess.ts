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
  listRouteBindingFiles,
  readPageModuleFile,
} from '../../../core/platform-registry/PlatformRegistryFileStore';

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

/** Reads the platform registry and applies `canAuthOpenPage`. */
export const userCanOpenPage = (pageKey: string, auth: AuthRequestContext): boolean => {
  const key = pageKey.trim();
  if (!key) return false;
  return canAuthOpenPage({
    pageKey: key,
    auth,
    bindings: listRouteBindingFiles(),
    pageModule: readPageModuleFile(key),
  });
};

/** Distinct page keys the principal may open (for the page-comments hub). */
export const listAccessiblePageKeys = (auth: AuthRequestContext): string[] => {
  const bindings = listRouteBindingFiles();
  const pageKeys = new Set<string>();
  for (const binding of bindings) {
    if (!binding.enabled) continue;
    const pageKey = binding.pageKey?.trim();
    if (!pageKey) continue;
    if (canAuthOpenPage({
      pageKey,
      auth,
      bindings,
      pageModule: readPageModuleFile(pageKey),
    })) {
      pageKeys.add(pageKey);
    }
  }
  return [...pageKeys].sort((left, right) => left.localeCompare(right));
};
