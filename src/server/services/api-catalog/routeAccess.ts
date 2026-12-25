import {
  canAccessFunctionDoc,
  type FunctionDocAccessPrincipal,
  type ManagedFunctionOpenApiInput,
} from '../../../shared/api/openapi/buildManagedFunctionOpenApi';
import { activeNodeServesRoute } from '../node/activeNode';
import { openApiSpecService } from '../openApiSpec.service';
import { canReachPackageRoute } from '../package-runtime/packageRouteAccess';
import type { RouteAccessChecker } from './operationRegistry';
import { normalizeRouteShape } from '../../../shared/api/contracts/api-catalog/routeShape';
import { principalMayUseRawData } from '../../../shared/api/contracts/ai/rawDataAccess';

const ROUTE_INDEX_TTL_MS = 30_000;

const routeKey = (method: string, path: string): string => `${method.toUpperCase()} ${normalizeRouteShape(path)}`;

/**
 * #31 decision 14 — routes that run caller-written SQL or read a database outside the Data API
 * layer: every Data Sources route (SQL execute, schema objects, analytics pivot), the Data Model
 * datasheet and the Data API try endpoint. ADMIN / DEVELOPER only, whatever Function Access
 * Control a discovered route defaults to; their Express guards are admin-only as well.
 */
const RAW_DATA_ROUTE_PATTERN = /^\/api\/(data-sources(\/|$)|data-api\/models\/:\/datasheet(\/|$)|data-api\/definitions\/:\/try$)/i;

export const isRawDataRoutePath = (path: string): boolean => RAW_DATA_ROUTE_PATTERN.test(normalizeRouteShape(path));

/**
 * Same access rule the route's own guard applies to catalogued routes (Function Access Control on
 * the built-in or managed function). A route of a package's server module follows the guards the
 * package put in front of it (#203); any other route that is not catalogued is for admins only, like
 * `createBuiltInRouteGuard('ADMIN')`. The Express route is still the real gate (R1); this decides
 * only what EndO may see and attempt (R2).
 */
export const createRouteAccessChecker = (
  loadRoutes: () => Promise<ManagedFunctionOpenApiInput[]> = () => openApiSpecService.listAllRouteInputs(),
): RouteAccessChecker => {
  let index: Promise<Map<string, ManagedFunctionOpenApiInput>> | null = null;
  let loadedAt = 0;
  const getIndex = () => {
    // Function access can change in Studio; a short TTL keeps EndO in step without a hook.
    if (!index || Date.now() - loadedAt > ROUTE_INDEX_TTL_MS) {
      loadedAt = Date.now();
      index = loadRoutes().then((routes) => new Map(routes.map((route) => [routeKey(route.method, route.path), route])));
      index.catch(() => { index = null; });
    }
    return index;
  };
  return async (route, principal: FunctionDocAccessPrincipal) => {
    if (!activeNodeServesRoute(route.path, route.method)) return false;
    if (isRawDataRoutePath(route.path) && !principalMayUseRawData(principal)) return false;
    const input = (await getIndex()).get(routeKey(route.method, route.path));
    if (!input) return canReachPackageRoute(route, principal);
    return canAccessFunctionDoc(principal, input);
  };
};
