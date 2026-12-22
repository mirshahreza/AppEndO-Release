type DbPoolLimits = {
  max: number;
  min: number;
  idle: number;
  acquire: number;
  evict: number;
};

type PoolOverrides = {
  edgePoolMax?: number;
  edgePoolMin?: number;
  edgePoolIdleMs?: number;
  edgePoolAcquireMs?: number;
  mssqlPoolMax?: number;
  mssqlPoolMin?: number;
  mssqlPoolIdleMs?: number;
};

/**
 * Do not pin idle sockets. sequelize-pool never evicts below `min`, and MSSQL
 * `validate()` only checks `loggedIn`, so a firewall/NAT-dropped connection stays
 * in the pool and the next query waits out `requestTimeout`. Min 0 lets idle
 * connections close; 30s idle still covers a short burst without holding dead sockets.
 */
const DEFAULT_POOL_MIN = 0;
const DEFAULT_POOL_IDLE_MS = 30_000;
const DEFAULT_POOL_ACQUIRE_MS = 20_000;
const DEFAULT_POOL_EVICT_MS = 5_000;
const DEFAULT_MSSQL_CONNECT_TIMEOUT_MS = 60_000;
const DEFAULT_MSSQL_REQUEST_TIMEOUT_MS = 20_000;

let overrides: PoolOverrides = {};

const positiveInt = (value: unknown, fallback: number): number => {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback;
  }
  return Math.floor(parsed);
};

const nonNegativeInt = (value: unknown, fallback: number): number => {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return fallback;
  }
  return Math.floor(parsed);
};

const readEnvInt = (name: string, fallback: number): number => (
  positiveInt(process.env[name], fallback)
);

const readEnvNonNegativeInt = (name: string, fallback: number): number => (
  nonNegativeInt(process.env[name], fallback)
);

/** Saved platform settings override env defaults until the next process reads them. */
export const setDbPoolOverrides = (next: PoolOverrides): void => {
  overrides = { ...next };
};

export const resetDbPoolOverridesForTests = (): void => {
  overrides = {};
};

const poolEvictMs = (): number => readEnvInt('APPENDO_POOL_EVICT_MS', DEFAULT_POOL_EVICT_MS);

export const resolveEdgePoolLimits = (): DbPoolLimits => ({
  max: overrides.edgePoolMax ?? readEnvInt('APPENDO_EDGE_POOL_MAX', 25),
  min: overrides.edgePoolMin ?? readEnvNonNegativeInt('APPENDO_EDGE_POOL_MIN', DEFAULT_POOL_MIN),
  idle: overrides.edgePoolIdleMs ?? readEnvInt('APPENDO_EDGE_POOL_IDLE_MS', DEFAULT_POOL_IDLE_MS),
  acquire: overrides.edgePoolAcquireMs ?? readEnvInt('APPENDO_EDGE_POOL_ACQUIRE_MS', DEFAULT_POOL_ACQUIRE_MS),
  evict: poolEvictMs(),
});

export const resolveControlPlanePoolLimits = (): DbPoolLimits => ({
  max: overrides.mssqlPoolMax ?? readEnvInt('APPENDO_MSSQL_POOL_MAX', 20),
  min: overrides.mssqlPoolMin ?? readEnvNonNegativeInt('APPENDO_MSSQL_POOL_MIN', DEFAULT_POOL_MIN),
  idle: overrides.mssqlPoolIdleMs ?? readEnvInt('APPENDO_MSSQL_POOL_IDLE_MS', DEFAULT_POOL_IDLE_MS),
  acquire: readEnvInt('APPENDO_MSSQL_POOL_ACQUIRE_MS', DEFAULT_POOL_ACQUIRE_MS),
  evict: poolEvictMs(),
});

/** Cold SQL Server start can exceed 15s. Query timeout stays short so a dead socket cannot stall a click. */
export const resolveControlPlaneMssqlTimeouts = (): { connectTimeout: number; requestTimeout: number } => ({
  connectTimeout: readEnvInt('APPENDO_MSSQL_CONNECT_TIMEOUT_MS', DEFAULT_MSSQL_CONNECT_TIMEOUT_MS),
  requestTimeout: readEnvInt('APPENDO_MSSQL_REQUEST_TIMEOUT_MS', DEFAULT_MSSQL_REQUEST_TIMEOUT_MS),
});

export const resolveEdgeMssqlTimeouts = (): { connectTimeout: number; requestTimeout: number } => ({
  connectTimeout: readEnvInt('APPENDO_EDGE_CONNECT_TIMEOUT_MS', DEFAULT_MSSQL_CONNECT_TIMEOUT_MS),
  requestTimeout: readEnvInt('APPENDO_EDGE_REQUEST_TIMEOUT_MS', DEFAULT_MSSQL_REQUEST_TIMEOUT_MS),
});
