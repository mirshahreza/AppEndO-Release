import type { NextFunction, Request, Response } from 'express';
import type { NodeCapability } from '../../shared/nodeCapabilities';
import {
  buildNodeFeatureDeniedMessage,
  nodeServesFeature,
  resolveApiRouteFeature,
} from '../../shared/nodeFeatureRoutes';

/**
 * The routes themselves are taken out by `pruneNodeRoutes`. This also covers what has no route of
 * its own (server functions, package APIs) and a path that would fall into a wider `/:id` route.
 */
export const createNodeCapabilityMiddleware = (
  activeCapabilities: readonly NodeCapability[],
) => (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const pathname = (req.originalUrl || req.url || '').split('?')[0] || '';
  if (!pathname.startsWith('/api')) {
    next();
    return;
  }

  const feature = resolveApiRouteFeature(pathname, req.method);
  if (nodeServesFeature(activeCapabilities, feature)) {
    next();
    return;
  }

  res.status(404).json({
    success: false,
    error: buildNodeFeatureDeniedMessage(feature),
    requiredFeature: feature,
  });
};

export const assertNodeCapabilityForRoute = (
  activeCapabilities: readonly NodeCapability[],
  pathname: string,
  method: string,
): { allowed: true } | { allowed: false; message: string; statusCode: number } => {
  const feature = resolveApiRouteFeature(pathname, method);
  if (nodeServesFeature(activeCapabilities, feature)) {
    return { allowed: true };
  }

  return {
    allowed: false,
    statusCode: 404,
    message: buildNodeFeatureDeniedMessage(feature),
  };
};
