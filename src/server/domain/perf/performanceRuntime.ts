import { getCachedPlatformBlob } from '../../services/settings/platformSettingsCache';
import { setDbPoolOverrides } from '../../db/dbPoolConfig';
import {
  DEFAULT_DASHBOARD_WIDGET_CACHE_TTL_MS,
  DEFAULT_MEMBER_DIRECTORY_COUNT_CACHE_TTL_MS,
  DEFAULT_PERFORMANCE_SETTINGS,
  normalizePerformanceSettings,
  PERFORMANCE_BLOB_KEY,
  type PerformanceSettings,
} from './performanceSettings';

let memorySettings: PerformanceSettings = { ...DEFAULT_PERFORMANCE_SETTINGS };

export const readPerformanceSettings = (): PerformanceSettings => {
  const cached = getCachedPlatformBlob(PERFORMANCE_BLOB_KEY);
  if (cached) {
    return normalizePerformanceSettings(cached);
  }
  return memorySettings;
};

export const rememberPerformanceSettings = (settings: PerformanceSettings): void => {
  memorySettings = settings;
  setDbPoolOverrides({
    edgePoolMax: settings.edgePoolMax ?? undefined,
    edgePoolMin: settings.edgePoolMin ?? undefined,
    edgePoolIdleMs: settings.edgePoolIdleMs ?? undefined,
    edgePoolAcquireMs: settings.edgePoolAcquireMs ?? undefined,
    mssqlPoolMax: settings.mssqlPoolMax ?? undefined,
    mssqlPoolMin: settings.mssqlPoolMin ?? undefined,
    mssqlPoolIdleMs: settings.mssqlPoolIdleMs ?? undefined,
  });
};

export const memberDirectoryCountCacheTtlMs = (): number => (
  readPerformanceSettings().memberDirectoryCountCacheTtlMs || DEFAULT_MEMBER_DIRECTORY_COUNT_CACHE_TTL_MS
);

export const dashboardWidgetCacheTtlMs = (): number => (
  readPerformanceSettings().dashboardWidgetCacheTtlMs || DEFAULT_DASHBOARD_WIDGET_CACHE_TTL_MS
);

export const serverPerfHeaderDetailEnabled = (): boolean => {
  if (process.env.APPENDO_SERVER_PERF_HEADER_DETAIL === '1') {
    return true;
  }
  return readPerformanceSettings().serverPerfHeaderDetail === true;
};

const resetPerformanceRuntimeForTests = (): void => {
  memorySettings = { ...DEFAULT_PERFORMANCE_SETTINGS };
  setDbPoolOverrides({});
};
