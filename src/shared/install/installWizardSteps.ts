import type { LucideIcon } from 'lucide-react';
import { Cpu, HardDrive, Layers, Server, ShieldCheck } from 'lucide-react';
import type { ControlPlaneProviderId } from '../api/contracts/install/controlPlaneProviders';
import type { CacheDriver } from '../api/contracts/cache/types';
import { joinsExistingInstallation, type NodeCapability } from '../nodeCapabilities';
import type { AppSurfaceBoxTone } from '../ui/surfaceClasses';

export type InstallWizardStepId =
  | 'welcome'
  | 'database'
  | 'cache'
  | 'email'
  | 'admin'
  | 'capabilities'
  | 'summary';

/** The node types the wizard offers (issue #316). A type is only a name for its capabilities. */
export type InstallNodeType = 'full' | 'production' | 'service' | 'worker';

export const INSTALL_NODE_TYPES: readonly InstallNodeType[] = ['full', 'production', 'service', 'worker'];

export const INSTALL_NODE_TYPE_CAPABILITIES: Record<InstallNodeType, readonly NodeCapability[]> = {
  full: ['service', 'platform', 'worker'],
  production: ['service', 'administration', 'worker'],
  service: ['service'],
  worker: ['worker'],
};

export const INSTALL_NODE_TYPE_VISUAL: Record<InstallNodeType, { tone: AppSurfaceBoxTone; icon: LucideIcon }> = {
  full: { tone: 'indigo', icon: Layers },
  production: { tone: 'emerald', icon: ShieldCheck },
  service: { tone: 'cyan', icon: Server },
  worker: { tone: 'amber', icon: Cpu },
};

export const suggestNodeName = (nodeType: InstallNodeType): string => `${nodeType}-1`;

export const nodeTypeJoinsInstallation = (nodeType: InstallNodeType): boolean => (
  joinsExistingInstallation(INSTALL_NODE_TYPE_CAPABILITIES[nodeType])
);

/** The type saved by an earlier, unfinished install; undefined when the capabilities are no type. */
export const findInstallNodeType = (
  capabilities: readonly NodeCapability[],
): InstallNodeType | undefined => (
  INSTALL_NODE_TYPES.find((nodeType) => {
    const own = INSTALL_NODE_TYPE_CAPABILITIES[nodeType];
    return own.length === capabilities.length && own.every((capability) => capabilities.includes(capability));
  })
);

export const INSTALL_DATABASE_PROVIDER_VISUAL: Record<
  ControlPlaneProviderId,
  { tone: AppSurfaceBoxTone; iconClassName: string }
> = {
  postgresql: { tone: 'cyan', iconClassName: 'text-[#336791]' },
  mysql: { tone: 'amber', iconClassName: 'text-[#4479A1]' },
  sqlserver: { tone: 'indigo', iconClassName: 'text-[#CC2927]' },
  sqlite: { tone: 'slate', iconClassName: 'text-[#003B57]' },
};

export const INSTALL_CACHE_MODE_VISUAL: Record<CacheDriver, { tone: AppSurfaceBoxTone; icon: LucideIcon }> = {
  memory: { tone: 'indigo', icon: HardDrive },
  redis: { tone: 'amber', icon: Server },
};
