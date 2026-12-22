export const PERFORMANCE_BLOB_KEY = 'platformPerformance' as const;

const DEFAULT_EDGE_POOL_MAX = 25;
const DEFAULT_EDGE_POOL_ACQUIRE_MS = 60_000;
const DEFAULT_MSSQL_POOL_MAX = 20;
export const DEFAULT_MEMBER_DIRECTORY_COUNT_CACHE_TTL_MS = 30_000;
export const DEFAULT_DASHBOARD_WIDGET_CACHE_TTL_MS = 60_000;

export type PerformanceSettings = {
  /** Empty means do not change SQL Server max server memory. */
  sqlServerMaxMemoryMb: number | null;
  /** Empty means use APPENDO_EDGE_POOL_MAX or the built-in default. */
  edgePoolMax: number | null;
  /** Empty means use APPENDO_EDGE_POOL_MIN or the built-in default (0). */
  edgePoolMin: number | null;
  /** Empty means use APPENDO_EDGE_POOL_IDLE_MS or the built-in default (30 seconds). */
  edgePoolIdleMs: number | null;
  edgePoolAcquireMs: number | null;
  /** Empty means use APPENDO_MSSQL_POOL_MAX or the built-in default. */
  mssqlPoolMax: number | null;
  /** Empty means use APPENDO_MSSQL_POOL_MIN or the built-in default (0). */
  mssqlPoolMin: number | null;
  /** Empty means use APPENDO_MSSQL_POOL_IDLE_MS or the built-in default (30 seconds). */
  mssqlPoolIdleMs: number | null;
  /** Null means do not change the SQL Server option. */
  optimizeForAdHocWorkloads: boolean | null;
  memberDirectoryCountCacheTtlMs: number;
  dashboardWidgetCacheTtlMs: number;
  /** Full SQL text in the perf response header. Off avoids proxy 502s. */
  serverPerfHeaderDetail: boolean;
};

export const DEFAULT_PERFORMANCE_SETTINGS: PerformanceSettings = {
  sqlServerMaxMemoryMb: null,
  edgePoolMax: null,
  edgePoolMin: null,
  edgePoolIdleMs: null,
  edgePoolAcquireMs: null,
  mssqlPoolMax: null,
  mssqlPoolMin: null,
  mssqlPoolIdleMs: null,
  optimizeForAdHocWorkloads: null,
  memberDirectoryCountCacheTtlMs: DEFAULT_MEMBER_DIRECTORY_COUNT_CACHE_TTL_MS,
  dashboardWidgetCacheTtlMs: DEFAULT_DASHBOARD_WIDGET_CACHE_TTL_MS,
  serverPerfHeaderDetail: false,
};

export type PerformanceHostFacts = {
  physicalMemoryMb: number | null;
  cpuCount: number;
  maxWorkerThreads: number | null;
  sqlMaxMemoryInUseMb: number | null;
  optimizeForAdHocInUse: boolean | null;
  sqlAvailable: boolean;
};

type PerformanceFieldRecommendation = {
  value: number | boolean;
  ruleKey: string;
};

const positiveIntOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return null;
  }
  return Math.floor(parsed);
};

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, Math.floor(value)));

export const normalizePerformanceSettings = (raw: unknown): PerformanceSettings => {
  const record = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const ttlCount = positiveIntOrNull(record.memberDirectoryCountCacheTtlMs);
  const ttlWidgets = positiveIntOrNull(record.dashboardWidgetCacheTtlMs);
  const adHoc = record.optimizeForAdHocWorkloads;
  return {
    sqlServerMaxMemoryMb: positiveIntOrNull(record.sqlServerMaxMemoryMb),
    edgePoolMax: positiveIntOrNull(record.edgePoolMax),
    edgePoolMin: positiveIntOrNull(record.edgePoolMin),
    edgePoolIdleMs: positiveIntOrNull(record.edgePoolIdleMs),
    edgePoolAcquireMs: positiveIntOrNull(record.edgePoolAcquireMs),
    mssqlPoolMax: positiveIntOrNull(record.mssqlPoolMax),
    mssqlPoolMin: positiveIntOrNull(record.mssqlPoolMin),
    mssqlPoolIdleMs: positiveIntOrNull(record.mssqlPoolIdleMs),
    optimizeForAdHocWorkloads: typeof adHoc === 'boolean' ? adHoc : null,
    memberDirectoryCountCacheTtlMs: ttlCount ?? DEFAULT_MEMBER_DIRECTORY_COUNT_CACHE_TTL_MS,
    dashboardWidgetCacheTtlMs: ttlWidgets ?? DEFAULT_DASHBOARD_WIDGET_CACHE_TTL_MS,
    serverPerfHeaderDetail: record.serverPerfHeaderDetail === true,
  };
};

const defaultMaxWorkerThreads = (cpuCount: number): number => {
  const cpus = Math.max(1, cpuCount);
  if (cpus <= 4) {
    return 512;
  }
  return 512 + ((cpus - 4) * 16);
};

/** About 55% of RAM, never leaving less than 3 GB for the OS and Node, and never below 1024 MB. */
export const recommendSqlMaxMemoryMb = (physicalMemoryMb: number | null): PerformanceFieldRecommendation | null => {
  if (physicalMemoryMb == null || physicalMemoryMb < 1024) {
    return null;
  }
  const reserveMb = Math.max(3072, Math.round(physicalMemoryMb * 0.45));
  const fromPercent = Math.round(physicalMemoryMb * 0.55);
  const leavingReserve = physicalMemoryMb - reserveMb;
  const value = Math.max(1024, Math.min(fromPercent, leavingReserve));
  return { value, ruleKey: 'sqlMemory' };
};

export const recommendEdgePoolMax = (
  cpuCount: number,
  maxWorkerThreads: number | null,
): PerformanceFieldRecommendation => {
  const cpus = Math.max(1, cpuCount);
  const workers = maxWorkerThreads && maxWorkerThreads > 0
    ? maxWorkerThreads
    : defaultMaxWorkerThreads(cpus);
  const value = clamp(cpus * 4, 10, Math.min(50, Math.floor(workers / 8)));
  return { value, ruleKey: 'edgePool' };
};

export const recommendMssqlPoolMax = (
  cpuCount: number,
  maxWorkerThreads: number | null,
): PerformanceFieldRecommendation => {
  const cpus = Math.max(1, cpuCount);
  const workers = maxWorkerThreads && maxWorkerThreads > 0
    ? maxWorkerThreads
    : defaultMaxWorkerThreads(cpus);
  const value = clamp(cpus * 2, 8, Math.min(32, Math.floor(workers / 16)));
  return { value, ruleKey: 'mssqlPool' };
};

export const performanceFieldWarning = (
  configured: number | boolean | null,
  recommended: number | boolean | null,
): 'far' | null => {
  if (typeof configured !== 'number' || typeof recommended !== 'number' || recommended <= 0) {
    return null;
  }
  if (configured < recommended * 0.5 || configured > recommended * 2) {
    return 'far';
  }
  return null;
};

type PerformanceSettingsInput = {
  sqlServerMaxMemoryMb?: unknown;
  edgePoolMax?: unknown;
  edgePoolMin?: unknown;
  edgePoolIdleMs?: unknown;
  edgePoolAcquireMs?: unknown;
  mssqlPoolMax?: unknown;
  mssqlPoolMin?: unknown;
  mssqlPoolIdleMs?: unknown;
  optimizeForAdHocWorkloads?: unknown;
  memberDirectoryCountCacheTtlMs?: unknown;
  dashboardWidgetCacheTtlMs?: unknown;
  serverPerfHeaderDetail?: unknown;
};

export const parsePerformanceSettingsInput = (
  input: PerformanceSettingsInput,
): { settings: PerformanceSettings } | { error: string } => {
  const optional = (value: unknown, label: string): number | null | { error: string } => {
    if (value === null || value === undefined || value === '') {
      return null;
    }
    const parsed = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(parsed) || parsed < 1 || !Number.isInteger(parsed)) {
      return { error: `${label} must be a positive whole number, or empty.` };
    }
    return parsed;
  };

  const sqlMemory = optional(input.sqlServerMaxMemoryMb, 'SQL Server max memory');
  if (sqlMemory && typeof sqlMemory === 'object') return sqlMemory;
  const edgeMax = optional(input.edgePoolMax, 'Data API pool max');
  if (edgeMax && typeof edgeMax === 'object') return edgeMax;
  const edgeMin = optional(input.edgePoolMin, 'Data API pool min');
  if (edgeMin && typeof edgeMin === 'object') return edgeMin;
  const edgeIdle = optional(input.edgePoolIdleMs, 'Data API pool idle');
  if (edgeIdle && typeof edgeIdle === 'object') return edgeIdle;
  const edgeAcquire = optional(input.edgePoolAcquireMs, 'Data API acquire timeout');
  if (edgeAcquire && typeof edgeAcquire === 'object') return edgeAcquire;
  const mssqlMax = optional(input.mssqlPoolMax, 'Control-plane pool max');
  if (mssqlMax && typeof mssqlMax === 'object') return mssqlMax;
  const mssqlMin = optional(input.mssqlPoolMin, 'Control-plane pool min');
  if (mssqlMin && typeof mssqlMin === 'object') return mssqlMin;
  const mssqlIdle = optional(input.mssqlPoolIdleMs, 'Control-plane pool idle');
  if (mssqlIdle && typeof mssqlIdle === 'object') return mssqlIdle;
  const countTtl = optional(input.memberDirectoryCountCacheTtlMs, 'Member directory count cache');
  if (countTtl && typeof countTtl === 'object') return countTtl;
  const widgetTtl = optional(input.dashboardWidgetCacheTtlMs, 'Dashboard widget cache');
  if (widgetTtl && typeof widgetTtl === 'object') return widgetTtl;

  const adHoc = input.optimizeForAdHocWorkloads;
  if (adHoc !== null && adHoc !== undefined && typeof adHoc !== 'boolean') {
    return { error: 'Optimize for ad hoc workloads must be on, off, or unchanged.' };
  }

  return {
    settings: {
      sqlServerMaxMemoryMb: sqlMemory,
      edgePoolMax: edgeMax,
      edgePoolMin: edgeMin,
      edgePoolIdleMs: edgeIdle,
      edgePoolAcquireMs: edgeAcquire,
      mssqlPoolMax: mssqlMax,
      mssqlPoolMin: mssqlMin,
      mssqlPoolIdleMs: mssqlIdle,
      optimizeForAdHocWorkloads: typeof adHoc === 'boolean' ? adHoc : null,
      memberDirectoryCountCacheTtlMs: countTtl ?? DEFAULT_MEMBER_DIRECTORY_COUNT_CACHE_TTL_MS,
      dashboardWidgetCacheTtlMs: widgetTtl ?? DEFAULT_DASHBOARD_WIDGET_CACHE_TTL_MS,
      serverPerfHeaderDetail: input.serverPerfHeaderDetail === true,
    },
  };
};
