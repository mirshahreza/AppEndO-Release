import { getControlPlaneSequelize } from './controlPlaneSequelize';
import { readControlPlaneDatabaseSettings } from './controlPlaneDatabase';
import { applySqlServerBaselineToEmptyDatabase } from './controlPlaneBaseline';
import { ensureControlPlaneOwnedTables } from './controlPlaneOwnedTables';
import { seedControlPlaneReferenceData, type ControlPlaneSeedOptions } from './controlPlaneSeed';
import { ensureControlPlaneRuntimePatches } from './controlPlaneRuntimePatches';
import { isDeployCopyOnlyMode } from '../../../scripts/deploy/bootstrapPlan';

let controlPlaneInitPromise: Promise<void> | null = null;

type ControlPlaneInitOptions = ControlPlaneSeedOptions & {
  /**
   * Create the control-plane tables that are missing (default true). On a SQL Server database with no
   * `base_*` table this runs the baseline first. Existing tables are never altered here.
   */
  ensureSchema?: boolean;
};

export function resetControlPlaneInitState(): void {
  controlPlaneInitPromise = null;
}

const runControlPlaneInit = async (
  settingsPath: string,
  options: ControlPlaneInitOptions = {},
): Promise<void> => {
  const settings = readControlPlaneDatabaseSettings(settingsPath);
  const sequelize = getControlPlaneSequelize();
  if (isDeployCopyOnlyMode()) {
    await sequelize.authenticate();
    return;
  }
  const ensureSchema = options.ensureSchema !== false;
  if (ensureSchema) {
    await applySqlServerBaselineToEmptyDatabase(sequelize);
    await ensureControlPlaneOwnedTables(sequelize);
  }
  await ensureControlPlaneRuntimePatches(settings, { force: ensureSchema });
  await seedControlPlaneReferenceData({ seedSampleData: options.seedSampleData });
};

/** Idempotent control-plane bootstrap: missing tables, runtime patches, reference and sample seed. */
export async function ensureControlPlaneInitialized(
  settingsPath: string,
  options: ControlPlaneInitOptions = {},
): Promise<void> {
  // Re-run when the schema must be ensured (install / reinstall): a resolved promise would skip it.
  if (controlPlaneInitPromise && options.ensureSchema !== false) {
    resetControlPlaneInitState();
  }

  if (!controlPlaneInitPromise) {
    controlPlaneInitPromise = runControlPlaneInit(settingsPath, options).catch((error) => {
      controlPlaneInitPromise = null;
      throw error;
    });
  }

  await controlPlaneInitPromise;
}
