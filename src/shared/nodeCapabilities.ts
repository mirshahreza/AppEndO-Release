import type { InstallEnvVarGuide } from './api/contracts/install/types';

/**
 * `administration` is `platform` without the building tools: a production node is
 * `service,administration,worker`.
 */
export type NodeCapability = 'service' | 'platform' | 'administration' | 'worker';

export const NODE_CAPABILITY_ORDER: NodeCapability[] = ['service', 'platform', 'administration', 'worker'];

export const DEFAULT_NODE_CAPABILITIES: NodeCapability[] = ['service', 'platform', 'worker'];

/**
 * Whether the node only works next to a node that is already installed. Without `platform` or
 * `administration` nobody can manage an installation, so such a node joins an existing database.
 */
export const joinsExistingInstallation = (capabilities: readonly NodeCapability[]): boolean => (
  capabilities.length > 0
  && !capabilities.includes('platform')
  && !capabilities.includes('administration')
);

const NODE_CAPABILITY_LABELS: Record<NodeCapability, string> = {
  service: 'Service',
  platform: 'Platform',
  administration: 'Administration',
  worker: 'Worker',
};

const NODE_CAPABILITY_DESCRIPTIONS: Record<NodeCapability, string> = {
  service:
    'Serves end-user applications and their APIs. Multiple service nodes are allowed — use an external proxy or load balancer to spread traffic; nodes do not know about each other.',
  platform:
    'Runs the full built-in AppEndO stack (Studio, Designer, settings, system APIs). One node per deployment.',
  administration:
    'Runs the installation (users, settings, packages, logs) without any building tool. Takes the place of the platform node in production.',
  worker:
    'Runs the background jobs (scheduler, queue, execution). One node runs them at a time; the others wait to take over.',
};

export const hasNodeCapability = (
  capabilities: readonly NodeCapability[],
  capability: NodeCapability,
): boolean => capabilities.includes(capability);

export const nodeRunsBackgroundJobs = (capabilities: readonly NodeCapability[]): boolean => (
  hasNodeCapability(capabilities, 'worker')
);

export const parseNodeCapabilities = (value: unknown): NodeCapability[] | null => {
  if (!Array.isArray(value)) {
    return null;
  }

  const parsed: NodeCapability[] = [];
  for (const item of value) {
    const normalized = String(item ?? '').trim().toLowerCase();
    const capability = NODE_CAPABILITY_ORDER.find((known) => known === normalized);
    if (!capability) {
      return null;
    }
    if (!parsed.includes(capability)) {
      parsed.push(capability);
    }
  }

  return parsed.length > 0 ? parsed : null;
};

const legacyRoleToCapabilities = (role: string): NodeCapability[] | null => {
  if (role === 'worker') {
    return ['worker'];
  }
  if (role === 'standalone' || role === 'master' || role === 'dev') {
    return [...DEFAULT_NODE_CAPABILITIES];
  }
  return null;
};

export const normalizeNodeCapabilities = (input: {
  capabilities?: unknown;
  nodeRole?: unknown;
}): NodeCapability[] => {
  const parsed = parseNodeCapabilities(input.capabilities);
  if (parsed) {
    return NODE_CAPABILITY_ORDER.filter((capability) => parsed.includes(capability));
  }
  // A typo must not turn a restricted node into a full one.
  if (input.capabilities !== undefined && input.capabilities !== null) {
    throw new Error(
      `Unknown node capabilities: ${JSON.stringify(input.capabilities)}. Use one or more of ${NODE_CAPABILITY_ORDER.join(', ')}.`,
    );
  }

  const legacy = legacyRoleToCapabilities(String(input.nodeRole ?? '').trim().toLowerCase());
  if (legacy) {
    return legacy;
  }

  return [...DEFAULT_NODE_CAPABILITIES];
};

export const validateNodeCapabilities = (
  capabilities: NodeCapability[],
): { valid: true } | { valid: false; message: string } => {
  if (capabilities.length === 0) {
    return { valid: false, message: 'Select at least one node capability.' };
  }

  return { valid: true };
};

export const resolveActiveNodeCapabilities = (input: {
  capabilities?: unknown;
  nodeRole?: unknown;
}): NodeCapability[] => {
  const fromEnv = process.env.APPENDO_NODE_CAPABILITIES;
  if (fromEnv) {
    return normalizeNodeCapabilities({ capabilities: fromEnv.split(',') });
  }

  return normalizeNodeCapabilities(input);
};

export const resolveActiveNodeName = (runtimeNodeName: string): string => (
  String(process.env.APPENDO_NODE_NAME ?? runtimeNodeName).trim() || runtimeNodeName
);

export const buildCapabilityEnvGuide = (
  capabilities: NodeCapability[],
  nodeName: string,
): InstallEnvVarGuide[] => [
  {
    key: 'APPENDO_NODE_NAME',
    value: nodeName,
    note: 'Human-readable node identifier. Nodes do not coordinate with each other.',
  },
  {
    key: 'APPENDO_NODE_CAPABILITIES',
    value: capabilities.join(','),
    note: 'Comma-separated: service, platform, administration, worker. Shared infrastructure is PostgreSQL and optional Redis only.',
  },
];
