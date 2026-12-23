import { normalizeRouteShape } from '../../../shared/api/contracts/api-catalog/routeShape';
import type { FunctionDocAccessPrincipal } from '../../../shared/api/openapi/buildManagedFunctionOpenApi';
import { guardRolesOf } from '../../middleware/routeGuardRoles';
import { getRouterMountPath, joinRoutePaths, type ExpressStackLayer } from '../../utils/systemApiRoutes';
import { ensurePackageServerModulesCurrent, getLoadedPackageServerModules } from './packageServerModuleRuntime.service';

type RouteRef = { method: string; path: string };
type PrefixGuard = { prefix: string; roles: readonly string[] };

const covers = (prefix: string, shape: string): boolean => (
  // A mount path that is not plain text cannot be compared: count its guard rather than miss it.
  !prefix || !/^[\w\-./:]+$/.test(prefix) || shape === prefix || shape.startsWith(`${prefix}/`)
);

/** The guards in front of a route, in Express order; null when the stack has no such route. */
const guardsInStack = (
  stack: ExpressStackLayer[],
  base: string,
  route: { method: string; shape: string },
  before: readonly PrefixGuard[],
): Array<readonly string[]> | null => {
  const guards = [...before];
  for (const layer of stack) {
    if (layer.route) {
      if (normalizeRouteShape(joinRoutePaths(base, layer.route.path)) !== route.shape || !layer.route.methods[route.method]) continue;
      const own = (layer.route.stack ?? []).map((item) => guardRolesOf(item.handle)).filter((roles) => roles !== undefined);
      return [...guards.filter((guard) => covers(guard.prefix, route.shape)).map((guard) => guard.roles), ...own];
    }
    const mount = joinRoutePaths(base, getRouterMountPath(layer));
    const nested = layer.handle?.stack;
    if (Array.isArray(nested)) {
      const found = guardsInStack(nested, mount, route, guards);
      if (found) return found;
      continue;
    }
    const roles = guardRolesOf(layer.handle);
    if (roles) guards.push({ prefix: mount === '/' ? '' : normalizeRouteShape(mount), roles });
  }
  return null;
};

/**
 * #203 — whom a route of a package's server module is for, read from the guards the package put in
 * front of it: `requireAuth` is any signed-in user, a role guard its roles, several guards all of
 * them. A route without a guard the platform knows is for admins only, and so is an unknown route.
 */
export const canReachPackageRoute = async (route: RouteRef, principal: FunctionDocAccessPrincipal): Promise<boolean> => {
  if (principal.isAdmin) return true;
  if (principal.isAuthenticated === false) return false;
  await ensurePackageServerModulesCurrent();
  const wanted = { method: route.method.toLowerCase(), shape: normalizeRouteShape(route.path) };
  const held = new Set((principal.roles ?? []).map((role) => role.toUpperCase()));
  for (const { router } of getLoadedPackageServerModules()) {
    const guards = router && guardsInStack((router as unknown as { stack: ExpressStackLayer[] }).stack, '', wanted, []);
    if (guards) return guards.length > 0 && guards.every((roles) => roles.length === 0 || roles.some((role) => held.has(role)));
  }
  return false;
};
