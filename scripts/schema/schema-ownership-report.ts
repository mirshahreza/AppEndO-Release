/**
 * Report live dbo objects against schema ownership layers.
 *
 *   npm run schema:ownership-report
 *   npm run schema:ownership-report -- --json
 */
import {
  CONTROL_PLANE_EXTERNALLY_MANAGED_TABLE_NAMES,
  CONTROL_PLANE_PACKAGE_TABLE_PREFIXES,
  CONTROL_PLANE_SCHEMA_OWNERSHIP_LAYERS,
} from '../../src/config/controlPlaneSchemaOwnership';
import { SETTINGS_PATH } from '../../src/server/config/settingsFile';
import { ensureControlPlaneInitialized } from '../../src/server/db/controlPlaneInit';
import { readControlPlaneDatabaseSettings } from '../../src/server/db/controlPlaneDatabase';
import { getControlPlaneSequelize, closeControlPlaneSequelize } from '../../src/server/db/controlPlaneSequelize';
import { listControlPlaneModelTableNames } from '../../src/server/db/controlPlaneTableModels';
import { QueryTypes } from 'sequelize';

const jsonOnly = process.argv.includes('--json');

const main = async (): Promise<void> => {
  await ensureControlPlaneInitialized(SETTINGS_PATH, { ensureSchema: false });
  const { provider } = readControlPlaneDatabaseSettings(SETTINGS_PATH);
  if (provider !== 'sqlserver') {
    throw new Error(`schema:ownership-report currently supports sqlserver only (got ${provider}).`);
  }
  const sequelize = getControlPlaneSequelize();
  const modelTables = listControlPlaneModelTableNames(sequelize);
  const featureTables = new Set<string>(CONTROL_PLANE_EXTERNALLY_MANAGED_TABLE_NAMES);
  const isPackageTable = (name: string): boolean => CONTROL_PLANE_PACKAGE_TABLE_PREFIXES.some((prefix) => name.startsWith(prefix));
  const tableRows = await sequelize.query<{ name: string }>(
    `SELECT name FROM sys.tables WHERE schema_id = SCHEMA_ID(N'dbo') ORDER BY name`,
    { type: QueryTypes.SELECT },
  );
  const viewRows = await sequelize.query<{ name: string }>(
    `SELECT name FROM sys.views WHERE schema_id = SCHEMA_ID(N'dbo') ORDER BY name`,
    { type: QueryTypes.SELECT },
  );
  const procRows = await sequelize.query<{ name: string }>(
    `
    SELECT name FROM sys.procedures
    WHERE schema_id = SCHEMA_ID(N'dbo') AND is_ms_shipped = 0
    ORDER BY name
    `,
    { type: QueryTypes.SELECT },
  );
  const tableNames = tableRows.map((r) => r.name);
  const viewNames = viewRows.map((r) => r.name);
  const procedureNames = procRows.map((r) => r.name);

  const byOwner: Record<'models' | 'features' | 'packages' | 'other', string[]> = {
    models: [],
    features: [],
    packages: [],
    other: [],
  };

  for (const name of tableNames) {
    const lower = name.toLowerCase();
    if (modelTables.has(lower)) byOwner.models.push(name);
    else if (featureTables.has(lower)) byOwner.features.push(name);
    else if (isPackageTable(lower)) byOwner.packages.push(name);
    else byOwner.other.push(name);
  }

  const countByPrefixes = (names: string[]): Record<string, number> => (
    Object.fromEntries(
      CONTROL_PLANE_PACKAGE_TABLE_PREFIXES.map((prefix) => [
        prefix,
        names.filter((n) => n.toLowerCase().startsWith(prefix)).length,
      ]),
    )
  );

  const prefixCounts = countByPrefixes(tableNames);
  const viewPrefixCounts = countByPrefixes(viewNames);
  const verticalProcedureCount = procedureNames.filter((n) => n.toLowerCase().startsWith('vertical_')).length;

  const report = {
    provider,
    tableCount: tableNames.length,
    viewCount: viewNames.length,
    procedureCount: procedureNames.length,
    verticalProcedureCount,
    layers: CONTROL_PLANE_SCHEMA_OWNERSHIP_LAYERS.map((layer) => ({
      id: layer.id,
      title: layer.title,
      upgradeCommand: layer.upgradeCommand,
      source: layer.source,
    })),
    classification: {
      modelTableCount: byOwner.models.length,
      featureTableCount: byOwner.features.length,
      packageTableCount: byOwner.packages.length,
      otherTableCount: byOwner.other.length,
      prefixCounts,
      viewPrefixCounts,
    },
    sampleOtherTables: byOwner.other.slice(0, 25),
    sampleViews: viewNames.filter((n) => isPackageTable(n.toLowerCase())).slice(0, 20),
  };

  if (jsonOnly) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  console.log(`[schema:ownership-report] provider=${provider} dbo tables=${report.tableCount} views=${report.viewCount} procs=${report.procedureCount}`);
  console.log(`  Model registry tables: ${report.classification.modelTableCount}`);
  console.log(`  Sequelize feature tables: ${report.classification.featureTableCount}`);
  console.log(`  Package prefix tables: ${report.classification.packageTableCount}`);
  console.log(`  Other tables: ${report.classification.otherTableCount}`);
  console.log(`  dbo.vertical_* procedures: ${report.verticalProcedureCount}`);
  console.log('  Table prefix counts:', prefixCounts);
  console.log('  View prefix counts:', viewPrefixCounts);
  console.log('\nUpgrade paths:');
  for (const layer of report.layers) {
    console.log(`  [${layer.id}] ${layer.upgradeCommand}`);
    console.log(`    source: ${layer.source}`);
  }
  if (report.sampleOtherTables.length > 0) {
    console.log('\nSample “other” tables (no known owner):');
    console.log(`  ${report.sampleOtherTables.join(', ')}`);
  }
  if (report.sampleViews.length > 0) {
    console.log('\nSample package views:');
    console.log(`  ${report.sampleViews.join(', ')}`);
  }
};

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[schema:ownership-report] failed: ${message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeControlPlaneSequelize().catch(() => undefined);
    await getControlPlaneSequelize().close().catch(() => undefined);
  });
