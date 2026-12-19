import { CONTROL_PLANE_SCHEMA_LAYER_IDS } from '../../config/controlPlaneSchemaOwnership';
import { SETTINGS_PATH } from '../config/settingsFile';
import { installVerticalSchemaSqlServer } from '../verticals/serverVerticalImportBridge';
import { ensureVerticalCoursesActivitiesSchema } from '../verticals/serverVerticalImportBridge';
import { ensureVerticalGeoResponsibilitySchema } from '../verticals/serverVerticalImportBridge';
import { ensureVerticalMemberDossierSatellitesSchema } from '../verticals/serverVerticalImportBridge';
import { ensureVerticalMemberImageFixEditorSchema } from '../verticals/serverVerticalImportBridge';
import { ensureVerticalMemberPhoneRequestsSchema } from '../verticals/serverVerticalImportBridge';
import { ensureVerticalMembersSelfRegistrationSchema } from '../verticals/serverVerticalImportBridge';
import { ensureVerticalNakhebinPhoneSchema } from '../verticals/serverVerticalImportBridge';
import {
  ensureVerticalDbObjects,
  resetVerticalDbObjectsInstallState,
} from '../verticals/serverVerticalImportBridge';
import { ensureControlPlaneInitialized } from './controlPlaneInit';
import { readControlPlaneDatabaseSettings } from './controlPlaneDatabase';
import { ensureControlPlaneFeatureTables } from './ensureControlPlaneFeatureTables';

type InstallControlPlaneExtensionSchemaOptions = {
  settingsPath?: string;
  /** Apply private-vertical core DDL, satellite patches, and dbo.vertical_* objects (SQL Server only). */
  vertical?: boolean;
  /** Re-run Sequelize feature ensures even when boot marker is current. */
  force?: boolean;
  /** Create missing control-plane tables before the extensions (default false). */
  ensureSchema?: boolean;
};

type InstallControlPlaneExtensionSchemaStep = {
  layerId: string;
  detail: string;
};

type InstallControlPlaneExtensionSchemaResult = {
  steps: InstallControlPlaneExtensionSchemaStep[];
};

const VERTICAL_SATELLITE_ENSURES: Array<{ id: string; run: () => Promise<void> }> = [
  { id: 'vertical-geo-responsibility', run: ensureVerticalGeoResponsibilitySchema },
  { id: 'vertical-courses-activities', run: ensureVerticalCoursesActivitiesSchema },
  { id: 'vertical-member-dossier-satellites', run: ensureVerticalMemberDossierSatellitesSchema },
  { id: 'vertical-member-phone-requests', run: ensureVerticalMemberPhoneRequestsSchema },
  { id: 'vertical-members-self-registration', run: ensureVerticalMembersSelfRegistrationSchema },
  { id: 'vertical-member-image-fix-editor', run: ensureVerticalMemberImageFixEditorSchema },
  { id: 'vertical-nakhebin-phone', run: ensureVerticalNakhebinPhoneSchema },
];

/**
 * Canonical operator path for the control-plane extension schema (feature tables + optional private-vertical).
 * Server boot still runs idempotent ensures; prefer this command for upgrades and CI.
 */
export async function installControlPlaneExtensionSchema(
  options: InstallControlPlaneExtensionSchemaOptions = {},
): Promise<InstallControlPlaneExtensionSchemaResult> {
  const settingsPath = options.settingsPath ?? SETTINGS_PATH;
  const steps: InstallControlPlaneExtensionSchemaStep[] = [];

  await ensureControlPlaneInitialized(settingsPath, { ensureSchema: options.ensureSchema === true });

  await ensureControlPlaneFeatureTables(settingsPath, { force: options.force === true });
  steps.push({
    layerId: CONTROL_PLANE_SCHEMA_LAYER_IDS.sequelizeFeatureExtensions,
    detail: options.force ? 'feature tables (forced)' : 'feature tables',
  });

  if (!options.vertical) {
    return { steps };
  }

  const { provider } = readControlPlaneDatabaseSettings(settingsPath);
  if (provider !== 'sqlserver') {
    throw new Error(
      `private-vertical extension schema requires sqlserver control plane (got ${provider}).`,
    );
  }

  const tableNames = await installVerticalSchemaSqlServer(settingsPath);
  steps.push({
    layerId: CONTROL_PLANE_SCHEMA_LAYER_IDS.verticalPackageCoreDdl,
    detail: `core tables (${tableNames.length} vertical_* present)`,
  });

  for (const satellite of VERTICAL_SATELLITE_ENSURES) {
    await satellite.run();
    steps.push({
      layerId: CONTROL_PLANE_SCHEMA_LAYER_IDS.verticalPackageSatelliteDdl,
      detail: satellite.id,
    });
  }

  if (options.force) {
    resetVerticalDbObjectsInstallState();
  }
  await ensureVerticalDbObjects();
  steps.push({
    layerId: CONTROL_PLANE_SCHEMA_LAYER_IDS.verticalPackageDbObjects,
    detail: 'dbo.vertical_* procedures/views (ensureVerticalDbObjects)',
  });

  return { steps };
}
