import type { NodeCapability } from '../../../shared/nodeCapabilities';
import { nodeServesFeature, resolveApiRouteFeature } from '../../../shared/nodeFeatureRoutes';
import { ALL_NODE_FEATURES, ASSISTANT_TOOL_FEATURES, type NodeFeature } from '../../../shared/nodeFeatures';
import { HttpError } from '../../errors/HttpError';

/**
 * What this process offers (issue #316). Set once when the server starts and never from a request,
 * so changing it needs access to the server and a restart. Null outside a server (scripts, tests):
 * nothing is left out there.
 */
let activeCapabilities: readonly NodeCapability[] | null = null;

export const setActiveNodeCapabilities = (capabilities: readonly NodeCapability[] | null): void => {
  activeCapabilities = capabilities ? [...capabilities] : null;
};

export const activeNodeHasFeature = (feature: NodeFeature): boolean => (
  activeCapabilities === null || nodeServesFeature(activeCapabilities, feature)
);

export const getActiveNodeFeatures = (): NodeFeature[] => ALL_NODE_FEATURES.filter(activeNodeHasFeature);

export const activeNodeServesRoute = (path: string, method: string): boolean => (
  activeCapabilities === null || nodeServesFeature(activeCapabilities, resolveApiRouteFeature(path, method))
);

/**
 * Built-in assistant tools this node leaves out. A worker runs the assistant's background tasks for
 * the other nodes, so it only leaves out the building tools.
 */
export const activeNodeOffersTool = (toolName: string): boolean => {
  const feature = ASSISTANT_TOOL_FEATURES[toolName];
  if (!feature || activeNodeHasFeature(feature)) return true;
  return feature !== 'development' && activeNodeHasFeature('worker');
};

/** Building is closed on this node, whatever the user's role. */
export const assertNodeOffersDevelopment = (message: string): void => {
  if (!activeNodeHasFeature('development')) {
    throw new HttpError(403, message, { code: 'node_without_development' });
  }
};
