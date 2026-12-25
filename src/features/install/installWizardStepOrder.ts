import {
  nodeTypeJoinsInstallation,
  type InstallNodeType,
  type InstallWizardStepId,
} from '../../shared/install/installWizardSteps';
import type { ControlPlaneProviderId } from '../../shared/api/contracts/install/controlPlaneProviders';

const MAIN_INSTALL_STEP_IDS: readonly InstallWizardStepId[] = [
  'welcome',
  'capabilities',
  'cache',
  'database',
  'admin',
  'email',
  'summary',
];

/** The cache, the admin account and email belong to the installation the node joins. */
const JOINING_NODE_STEP_IDS: readonly InstallWizardStepId[] = [
  'welcome',
  'capabilities',
  'database',
  'summary',
];

export const getInstallWizardStepIds = (nodeType: InstallNodeType): readonly InstallWizardStepId[] => (
  nodeTypeJoinsInstallation(nodeType) ? JOINING_NODE_STEP_IDS : MAIN_INSTALL_STEP_IDS
);

/**
 * Admin fields are required when replacing an existing control-plane schema,
 * and always for SQLite (a new file has no usable admin account).
 */
export const isInstallAdminStepEnabled = (
  overrideExistingObjects: boolean,
  provider?: ControlPlaneProviderId | string,
): boolean => overrideExistingObjects || provider === 'sqlite';
