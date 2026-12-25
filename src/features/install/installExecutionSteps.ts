import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import type { InstallStatusResponse } from '../../shared/api/contracts/install/types';
import { joinsExistingInstallation, type NodeCapability } from '../../shared/nodeCapabilities';
import type { InstallProgressStep } from './InstallProgressDialog';
import { getInstallExecutionStepDefs, type InstallExecutionStepId } from './installWizardI18n';

type InstallExecutionSkipFlags = Record<InstallExecutionStepId, boolean>;

/**
 * Skip install batch steps already persisted on the server (safe retry after dev reload).
 * The node type is always saved again, because it may have changed since the last attempt.
 */
export const resolveInstallExecutionSkipFlags = (
  status: InstallStatusResponse | undefined,
  capabilities: readonly NodeCapability[],
): InstallExecutionSkipFlags => {
  const install = status?.install;
  // A database prepared for the other kind of node does not count: joining never creates tables.
  const databaseReady = Boolean(install?.databaseInitialized)
    && joinsExistingInstallation(install?.capabilities ?? []) === joinsExistingInstallation(capabilities);

  return {
    capabilities: false,
    database: databaseReady,
    schema: databaseReady,
    cache: Boolean(status?.defaultCache),
    email: Boolean(install?.emailConfigured),
    admin: false,
    complete: false,
  };
};

export const createInstallExecutionStepsWithSkips = (
  skip: InstallExecutionSkipFlags,
  t: TranslationFn,
  joinsInstallation: boolean,
): InstallProgressStep[] => (
  getInstallExecutionStepDefs(t, joinsInstallation).map((step) => ({
    ...step,
    status: skip[step.id as InstallExecutionStepId] ? 'done' : 'pending',
  }))
);
