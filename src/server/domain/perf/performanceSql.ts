import os from 'os';
import { QueryTypes } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import type { PerformanceHostFacts } from './performanceSettings';

type ConfigRow = {
  maxMemoryMb: number | null;
  adHoc: number | null;
};

type HostRow = {
  physicalMemoryMb: number | null;
  cpuCount: number | null;
  maxWorkers: number | null;
};

const toInt = (value: unknown): number | null => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.floor(parsed) : null;
};

const isSqlAlterSettingsDenied = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error);
  return /ALTER SETTINGS|permission was denied|does not have permission|error:\s*229\b|error:\s*15247\b/i.test(message);
};

const readHostFactsFromOs = (): Pick<PerformanceHostFacts, 'physicalMemoryMb' | 'cpuCount'> => ({
  physicalMemoryMb: Math.floor(os.totalmem() / (1024 * 1024)),
  cpuCount: Math.max(1, os.cpus().length),
});

export const readSqlPerformanceFacts = async (): Promise<PerformanceHostFacts> => {
  const osFacts = readHostFactsFromOs();
  const sequelize = getControlPlaneSequelize();
  if (sequelize.getDialect() !== 'mssql') {
    return {
      ...osFacts,
      maxWorkerThreads: null,
      sqlMaxMemoryInUseMb: null,
      optimizeForAdHocInUse: null,
      sqlAvailable: false,
    };
  }

  let config: ConfigRow | undefined;
  let host: HostRow | undefined;
  try {
    const rows = await sequelize.query<ConfigRow>(
      `SELECT
         (SELECT CAST(value_in_use AS int) FROM sys.configurations WHERE name = N'max server memory (MB)') AS maxMemoryMb,
         (SELECT CAST(value_in_use AS int) FROM sys.configurations WHERE name = N'optimize for ad hoc workloads') AS adHoc`,
      { type: QueryTypes.SELECT },
    );
    config = rows[0];
  } catch {
    config = undefined;
  }
  try {
    const rows = await sequelize.query<HostRow>(
      `SELECT
         physical_memory_kb / 1024 AS physicalMemoryMb,
         cpu_count AS cpuCount,
         max_workers_count AS maxWorkers
       FROM sys.dm_os_sys_info`,
      { type: QueryTypes.SELECT },
    );
    host = rows[0];
  } catch {
    host = undefined;
  }

  const adHoc = toInt(config?.adHoc);
  return {
    physicalMemoryMb: toInt(host?.physicalMemoryMb) ?? osFacts.physicalMemoryMb,
    cpuCount: toInt(host?.cpuCount) ?? osFacts.cpuCount,
    maxWorkerThreads: toInt(host?.maxWorkers),
    sqlMaxMemoryInUseMb: toInt(config?.maxMemoryMb),
    optimizeForAdHocInUse: adHoc == null ? null : adHoc === 1,
    sqlAvailable: config != null,
  };
};

export const applySqlPerformanceSettings = async (input: {
  sqlServerMaxMemoryMb: number | null;
  optimizeForAdHocWorkloads: boolean | null;
}): Promise<void> => {
  if (input.sqlServerMaxMemoryMb == null && input.optimizeForAdHocWorkloads == null) {
    return;
  }
  const sequelize = getControlPlaneSequelize();
  if (sequelize.getDialect() !== 'mssql') {
    return;
  }

  const batches: string[] = [
    "EXEC sp_configure 'show advanced options', 1;",
    'RECONFIGURE;',
  ];
  if (input.sqlServerMaxMemoryMb != null) {
    const mb = Math.floor(input.sqlServerMaxMemoryMb);
    batches.push(`EXEC sp_configure 'max server memory (MB)', ${mb};`, 'RECONFIGURE;');
  }
  if (input.optimizeForAdHocWorkloads != null) {
    const flag = input.optimizeForAdHocWorkloads ? 1 : 0;
    batches.push(`EXEC sp_configure 'optimize for ad hoc workloads', ${flag};`, 'RECONFIGURE;');
  }
  try {
    await sequelize.query(batches.join('\n'));
  } catch (error) {
    if (isSqlAlterSettingsDenied(error)) {
      throw new Error(
        'The database login cannot change SQL Server settings. Grant ALTER SETTINGS, then save again.',
      );
    }
    throw error;
  }
};
