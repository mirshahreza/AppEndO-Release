import { ensureApiCatalogTables } from '../domain/api-catalog/apiCatalogSequelizeModels';
import { ensureBaseInfoCultureTextTable } from '../domain/base-info/baseInfoCultureTextSequelizeModel';
import { ensureBaseInfoTitlePathTable } from '../domain/base-info/baseInfoTitlePathSequelizeModel';
import { ensureComponentUsageTables } from '../domain/component-usage/componentUsageSequelizeModels';
import { ensureDashboardCanvasTables } from '../domain/dashboard-canvas/dashboardCanvasSequelizeModels';
import { ensureProposalOutcomeTables } from '../domain/endo-telemetry/proposalOutcomeSequelizeModel';
import { ensureEdgeDataSourcesTable } from '../domain/data-sources/edgeDataSourceSequelizeModel';
import { ensureFeedbackTables } from '../domain/feedback/feedbackSequelizeModels';
import { ensureProductIdeaTable } from '../domain/idea-foundry/ideaFoundrySequelizeModel';
import { ensureRecordEventTables } from '../domain/record-events/recordEventSequelizeModels';
import { ensureCredentialVaultTable } from '../domain/security/credentialVault/credentialVaultSequelizeModel';
import { ensureUserMessageDispatchTables } from '../domain/user-message-dispatches/userMessageDispatchSequelizeModels';
import { ensurePersonalInboxArchivedTables } from '../domain/personal-inbox/personalInboxArchivedSequelizeModels';
import { ensurePersonalInboxFolderTables } from '../domain/personal-inbox/personalInboxFolderSequelizeModels';
import { ensurePersonalInboxSeenTable } from '../domain/personal-inbox/personalInboxSeenSequelizeModels';
import { ensurePersonalInboxCorrespondenceTable } from '../domain/personal-inbox/personalInboxCorrespondenceSequelizeModels';
import { ensurePersonalInboxProjectionTables } from '../domain/personal-inbox/personalInboxProjectionSequelizeModels';
import { ensureWorkbookTable } from '../domain/workbooks/workbookSequelizeModel';
import { ensureFileManagerStorageRootTable } from '../domain/file-manager/fileManagerStorageRootSequelize';
import { ensureVerticalBusinessRuleDocTable } from '../verticals/serverVerticalImportBridge';
import { ensureDirectMessageTables } from '../domain/direct-messages/directMessageSequelizeModels';
import {
  CONTROL_PLANE_BOOT_MARKER_KEYS,
  CONTROL_PLANE_SEQUELIZE_FEATURE_SCHEMA_VERSION,
  isControlPlaneBootMarkerCurrent,
  markControlPlaneBootApplied,
} from './controlPlaneBootMarkers';
import { markControlPlaneSequelizeBootSyncComplete } from './controlPlaneSequelize';
import { readControlPlaneDatabaseSettings } from './controlPlaneDatabase';

const FEATURE_TABLE_ENSURES: Array<() => Promise<void>> = [
  ensureBaseInfoCultureTextTable,
  ensureBaseInfoTitlePathTable,
  ensureWorkbookTable,
  ensureFileManagerStorageRootTable,
  ensureProductIdeaTable,
  ensureCredentialVaultTable,
  ensureEdgeDataSourcesTable,
  ensureDashboardCanvasTables,
  ensureRecordEventTables,
  ensureUserMessageDispatchTables,
  ensurePersonalInboxProjectionTables,
  ensurePersonalInboxArchivedTables,
  ensurePersonalInboxFolderTables,
  ensurePersonalInboxSeenTable,
  ensurePersonalInboxCorrespondenceTable,
  ensureComponentUsageTables,
  ensureVerticalBusinessRuleDocTable,
  ensureDirectMessageTables,
  ensureFeedbackTables,
  ensureApiCatalogTables,
  ensureProposalOutcomeTables,
];

type EnsureControlPlaneFeatureTablesOptions = {
  /** Skip boot marker and re-apply all feature ensures (operator / CI). */
  force?: boolean;
};

/** Idempotent Sequelize feature tables — parallel on server engines, serial on SQLite. */
export async function ensureControlPlaneFeatureTables(
  settingsPath: string,
  options?: EnsureControlPlaneFeatureTablesOptions,
): Promise<void> {
  const { provider } = readControlPlaneDatabaseSettings(settingsPath);
  if (
    !options?.force
    && (await isControlPlaneBootMarkerCurrent(
      provider,
      CONTROL_PLANE_BOOT_MARKER_KEYS.sequelizeFeatureTables,
      CONTROL_PLANE_SEQUELIZE_FEATURE_SCHEMA_VERSION,
    ))
  ) {
    markControlPlaneSequelizeBootSyncComplete();
    return;
  }
  if (provider === 'sqlite') {
    for (const ensure of FEATURE_TABLE_ENSURES) {
      await ensure();
    }
    await markControlPlaneBootApplied(
      provider,
      CONTROL_PLANE_BOOT_MARKER_KEYS.sequelizeFeatureTables,
      CONTROL_PLANE_SEQUELIZE_FEATURE_SCHEMA_VERSION,
    );
    markControlPlaneSequelizeBootSyncComplete();
    return;
  }
  await Promise.all(FEATURE_TABLE_ENSURES.map((ensure) => ensure()));
  await markControlPlaneBootApplied(
    provider,
    CONTROL_PLANE_BOOT_MARKER_KEYS.sequelizeFeatureTables,
    CONTROL_PLANE_SEQUELIZE_FEATURE_SCHEMA_VERSION,
  );
  markControlPlaneSequelizeBootSyncComplete();
}
