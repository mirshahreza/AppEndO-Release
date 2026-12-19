import { replaceCachedPlatformBlob } from './platformSettingsCache';
import { applyLiveDbPools } from '../../db/applyLiveDbPools';
import {
  rememberPerformanceSettings,
  readPerformanceSettings,
} from '../../domain/perf/performanceRuntime';
import { applySqlPerformanceSettings, readSqlPerformanceFacts } from '../../domain/perf/performanceSql';
import {
  PERFORMANCE_BLOB_KEY,
  performanceFieldWarning,
  recommendEdgePoolMax,
  recommendMssqlPoolMax,
  recommendSqlMaxMemoryMb,
  type PerformanceSettings,
} from '../../domain/perf/performanceSettings';
import { resolveControlPlanePoolLimits, resolveEdgePoolLimits } from '../../db/dbPoolConfig';

type PerformanceSettingsFieldView = {
  key: string;
  configured: number | boolean | null;
  effective: number | boolean | null;
  recommended: number | boolean | null;
  ruleKey: string | null;
  warning: 'far' | null;
  apply: 'online-sql' | 'pool-restart' | 'immediate';
};

type PerformanceSettingsView = {
  settings: PerformanceSettings;
  fields: PerformanceSettingsFieldView[];
  physicalMemoryMb: number | null;
  cpuCount: number;
  maxWorkerThreads: number | null;
  sqlAvailable: boolean;
  poolsAppliedLive: { edge: boolean; controlPlane: boolean };
};

const viewFrom = async (settings: PerformanceSettings): Promise<PerformanceSettingsView> => {
  const facts = await readSqlPerformanceFacts();
  const edge = resolveEdgePoolLimits();
  const control = resolveControlPlanePoolLimits();
  const sqlRecommendation = recommendSqlMaxMemoryMb(facts.physicalMemoryMb);
  const edgeRecommendation = recommendEdgePoolMax(facts.cpuCount, facts.maxWorkerThreads);
  const poolRecommendation = recommendMssqlPoolMax(facts.cpuCount, facts.maxWorkerThreads);
  const fields: PerformanceSettingsFieldView[] = [
    {
      key: 'sqlServerMaxMemoryMb',
      configured: settings.sqlServerMaxMemoryMb,
      effective: facts.sqlMaxMemoryInUseMb,
      recommended: sqlRecommendation?.value ?? null,
      ruleKey: sqlRecommendation?.ruleKey ?? null,
      warning: performanceFieldWarning(settings.sqlServerMaxMemoryMb, sqlRecommendation?.value ?? null),
      apply: 'online-sql',
    },
    {
      key: 'edgePoolMax',
      configured: settings.edgePoolMax,
      effective: edge.max,
      recommended: edgeRecommendation.value,
      ruleKey: edgeRecommendation.ruleKey,
      warning: performanceFieldWarning(settings.edgePoolMax, edgeRecommendation.value),
      apply: 'pool-restart',
    },
    {
      key: 'edgePoolMin',
      configured: settings.edgePoolMin,
      effective: edge.min,
      recommended: 4,
      ruleKey: 'edgePoolMin',
      warning: performanceFieldWarning(settings.edgePoolMin, 4),
      apply: 'pool-restart',
    },
    {
      key: 'edgePoolIdleMs',
      configured: settings.edgePoolIdleMs,
      effective: edge.idle,
      recommended: 300_000,
      ruleKey: 'edgePoolIdle',
      warning: performanceFieldWarning(settings.edgePoolIdleMs, 300_000),
      apply: 'pool-restart',
    },
    {
      key: 'edgePoolAcquireMs',
      configured: settings.edgePoolAcquireMs,
      effective: edge.acquire,
      recommended: 60_000,
      ruleKey: 'edgeAcquire',
      warning: performanceFieldWarning(settings.edgePoolAcquireMs, 60_000),
      apply: 'pool-restart',
    },
    {
      key: 'mssqlPoolMax',
      configured: settings.mssqlPoolMax,
      effective: control.max,
      recommended: poolRecommendation.value,
      ruleKey: poolRecommendation.ruleKey,
      warning: performanceFieldWarning(settings.mssqlPoolMax, poolRecommendation.value),
      apply: 'pool-restart',
    },
    {
      key: 'mssqlPoolMin',
      configured: settings.mssqlPoolMin,
      effective: control.min,
      recommended: 4,
      ruleKey: 'mssqlPoolMin',
      warning: performanceFieldWarning(settings.mssqlPoolMin, 4),
      apply: 'pool-restart',
    },
    {
      key: 'mssqlPoolIdleMs',
      configured: settings.mssqlPoolIdleMs,
      effective: control.idle,
      recommended: 300_000,
      ruleKey: 'mssqlPoolIdle',
      warning: performanceFieldWarning(settings.mssqlPoolIdleMs, 300_000),
      apply: 'pool-restart',
    },
    {
      key: 'optimizeForAdHocWorkloads',
      configured: settings.optimizeForAdHocWorkloads,
      effective: facts.optimizeForAdHocInUse,
      recommended: true,
      ruleKey: 'adHoc',
      warning: null,
      apply: 'online-sql',
    },
    {
      key: 'memberDirectoryCountCacheTtlMs',
      configured: settings.memberDirectoryCountCacheTtlMs,
      effective: settings.memberDirectoryCountCacheTtlMs,
      recommended: 30_000,
      ruleKey: 'countCache',
      warning: performanceFieldWarning(settings.memberDirectoryCountCacheTtlMs, 30_000),
      apply: 'immediate',
    },
    {
      key: 'dashboardWidgetCacheTtlMs',
      configured: settings.dashboardWidgetCacheTtlMs,
      effective: settings.dashboardWidgetCacheTtlMs,
      recommended: 60_000,
      ruleKey: 'widgetCache',
      warning: performanceFieldWarning(settings.dashboardWidgetCacheTtlMs, 60_000),
      apply: 'immediate',
    },
    {
      key: 'serverPerfHeaderDetail',
      configured: settings.serverPerfHeaderDetail,
      effective: settings.serverPerfHeaderDetail,
      recommended: false,
      ruleKey: 'perfHeader',
      warning: null,
      apply: 'immediate',
    },
  ];
  return {
    settings,
    fields,
    physicalMemoryMb: facts.physicalMemoryMb,
    cpuCount: facts.cpuCount,
    maxWorkerThreads: facts.maxWorkerThreads,
    sqlAvailable: facts.sqlAvailable,
    poolsAppliedLive: { edge: false, controlPlane: false },
  };
};

export const getPerformanceSettingsView = async (): Promise<PerformanceSettingsView> => (
  viewFrom(readPerformanceSettings())
);

export const savePerformanceSettings = async (
  settings: PerformanceSettings,
  actorId: number | null,
): Promise<PerformanceSettingsView> => {
  rememberPerformanceSettings(settings);
  await replaceCachedPlatformBlob(
    PERFORMANCE_BLOB_KEY,
    settings as unknown as Record<string, unknown>,
    actorId,
  );
  await applySqlPerformanceSettings({
    sqlServerMaxMemoryMb: settings.sqlServerMaxMemoryMb,
    optimizeForAdHocWorkloads: settings.optimizeForAdHocWorkloads,
  });
  const poolsAppliedLive = applyLiveDbPools();
  const view = await viewFrom(settings);
  return { ...view, poolsAppliedLive };
};

/** Boot: apply saved SQL options and resize pools that are already open. */
export const applySavedPerformanceSettingsOnBoot = async (): Promise<void> => {
  const settings = readPerformanceSettings();
  rememberPerformanceSettings(settings);
  try {
    await applySqlPerformanceSettings({
      sqlServerMaxMemoryMb: settings.sqlServerMaxMemoryMb,
      optimizeForAdHocWorkloads: settings.optimizeForAdHocWorkloads,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn('[performance-settings] SQL apply on boot skipped.', message);
  }
  applyLiveDbPools();
};
