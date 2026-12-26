import { resolveActiveSettingsPath } from '../config/settingsFile';
import type { ControlPlaneDatabaseSettings } from './controlPlaneDatabase';
import { readControlPlaneDatabaseSettings } from './controlPlaneDatabase';
import { parseSqlServerConnectionUrl } from './sqlServerControlPlaneUrl';
import { isVerticalProductRuntimeEnabled } from '../verticals/serverVerticalImportBridge';
import { readInstallSettings } from './installSettingsStore';
import { ensureAuthSecuritySchema } from './controlPlaneAuthSchemaPatches';
import { ensureDbEnrichmentRunProgressLogColumn } from './controlPlaneEnrichmentSchemaPatches';
import {
  CONTROL_PLANE_BOOT_MARKER_KEYS,
  CONTROL_PLANE_RUNTIME_PATCHES_VERSION,
  isControlPlaneBootMarkerCurrent,
  markControlPlaneBootApplied,
} from './controlPlaneBootMarkers';
import { ensureUserProfileLegalEntityColumns, ensureNationalCodeCheckDropped } from './controlPlaneProfileSchemaPatches';
import { ensureSqlServerPerformanceIndexes } from './controlPlaneSqlServerIndexes';
import { ensureSqlServerUnicodeTextColumns } from './controlPlaneSqlServerUnicode';
import { ensureSampleMockSchema } from './ensureSampleMockSchema';
import { ensureScheduleAndAssigneeColumns } from './controlPlaneScheduleAssigneePatches';
import { ensureVerticalCoursesActivitiesSchema } from '../verticals/serverVerticalImportBridge';
import { ensureVerticalGeoResponsibilitySchema } from '../verticals/serverVerticalImportBridge';
import { ensureVerticalMemberDossierSatellitesSchema } from '../verticals/serverVerticalImportBridge';
import { ensureVerticalMemberImageFixEditorSchema } from '../verticals/serverVerticalImportBridge';
import { ensureVerticalMembersSelfRegistrationSchema } from '../verticals/serverVerticalImportBridge';
import { ensureVerticalNakhebinPhoneSchema } from '../verticals/serverVerticalImportBridge';

const shouldRunVerticalProductRuntimePatches = (): boolean => {
  if (!isVerticalProductRuntimeEnabled()) {
    return false;
  }
  const settingsPath = resolveActiveSettingsPath();
  const install = readInstallSettings(settingsPath);
  if (install.pending === true || install.databaseInitialized !== true) {
    return false;
  }
  const active = readControlPlaneDatabaseSettings(settingsPath);
  if (active.provider !== 'sqlserver') {
    return true;
  }
  const database = parseSqlServerConnectionUrl(active.url).database.trim().toLowerCase();
  return database.includes('private-vertical');
};

/**
 * Idempotent runtime DDL (sample mock, MSSQL unicode/index, profile/enrichment patches).
 * Skipped on normal restart when the boot marker matches {@link CONTROL_PLANE_RUNTIME_PATCHES_VERSION}.
 */
export const ensureControlPlaneRuntimePatches = async (
  settings: ControlPlaneDatabaseSettings,
  options: { force?: boolean },
): Promise<void> => {
  const { provider } = settings;
  if (
    !options.force
    && await isControlPlaneBootMarkerCurrent(
      provider,
      CONTROL_PLANE_BOOT_MARKER_KEYS.runtimePatches,
      CONTROL_PLANE_RUNTIME_PATCHES_VERSION,
    )
  ) {
    return;
  }

  await ensureSampleMockSchema(settings);

  await ensureSqlServerUnicodeTextColumns(provider);
  await ensureSqlServerPerformanceIndexes(provider);
  await ensureUserProfileLegalEntityColumns(provider);
  await ensureDbEnrichmentRunProgressLogColumn(provider);
  await ensureNationalCodeCheckDropped(provider);
  await ensureScheduleAndAssigneeColumns(provider);
  await ensureAuthSecuritySchema(provider);
  if (shouldRunVerticalProductRuntimePatches()) {
    await ensureVerticalNakhebinPhoneSchema(provider);
    await ensureVerticalMembersSelfRegistrationSchema();
    await ensureVerticalMemberImageFixEditorSchema();
    await ensureVerticalMemberDossierSatellitesSchema();
    await ensureVerticalCoursesActivitiesSchema();
    await ensureVerticalGeoResponsibilitySchema();
  }

  await markControlPlaneBootApplied(
    provider,
    CONTROL_PLANE_BOOT_MARKER_KEYS.runtimePatches,
    CONTROL_PLANE_RUNTIME_PATCHES_VERSION,
  );
};
