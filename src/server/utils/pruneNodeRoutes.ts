import type { Express } from 'express';
import type { NodeCapability } from '../../shared/nodeCapabilities';
import { nodeServesFeature, resolveApiRouteFeature } from '../../shared/nodeFeatureRoutes';
import { getRouterMountPath, joinRoutePaths, type ExpressStackLayer } from './systemApiRoutes';

const ALL_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

const routeMethods = (methods: Record<string, boolean>): string[] => {
  const named = Object.keys(methods).filter((method) => methods[method] && method !== '_all');
  return methods._all || named.length === 0 ? ALL_METHODS : named.map((method) => method.toUpperCase());
};

const pruneStack = (stack: ExpressStackLayer[], basePath: string, capabilities: readonly NodeCapability[]): number => {
  let removed = 0;
  for (let index = stack.length - 1; index >= 0; index -= 1) {
    const layer = stack[index]!;
    if (layer.route) {
      const { path, methods } = layer.route;
      const paths = (Array.isArray(path) ? path : [path]).map((item) => joinRoutePaths(basePath, String(item)));
      const offered = paths.some((full) => !full.startsWith('/api/') || routeMethods(methods).some((method) => (
        nodeServesFeature(capabilities, resolveApiRouteFeature(full, method))
      )));
      if (!offered) {
        stack.splice(index, 1);
        removed += 1;
      }
    } else if (layer.name === 'router' && Array.isArray(layer.handle?.stack)) {
      removed += pruneStack(layer.handle.stack, joinRoutePaths(basePath, getRouterMountPath(layer)), capabilities);
    }
  }
  return removed;
};

/**
 * Takes the routes of features this node does not offer out of the app (issue #316), so their
 * handlers cannot be reached by any path, role or middleware mistake. Call it after mounting.
 */
export const pruneNodeRoutes = (app: Express, capabilities: readonly NodeCapability[]): number => {
  const stack = (app as unknown as { _router?: { stack?: ExpressStackLayer[] } })._router?.stack;
  return stack ? pruneStack(stack, '', capabilities) : 0;
};
