type DbPoolLimits = {
  max: number;
  min: number;
  idle: number;
  acquire: number;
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

/** Keep a handful of warm connections. 10s idle was reconnecting under thumbnail bursts. */
const DEFAULT_POOL_MIN = 4;
const DEFAULT_POOL_IDLE_MS = 5 * 60 * 1000;

let overrides: PoolOverrides = {};

const positiveInt = (value: unknown, fallback: number): number => {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback;
  }
  return Math.floor(parsed);
};

const readEnvInt = (name: string, fallback: number): number => (
  positiveInt(process.env[name], fallback)
);

/** Saved platform settings override env defaults until the next process reads them. */
export const setDbPoolOverrides = (next: PoolOverrides): void => {
  overrides = { ...next };
};

export const resetDbPoolOverridesForTests = (): void => {
  overrides = {};
};

export const resolveEdgePoolLimits = (): DbPoolLimits => ({
  max: overrides.edgePoolMax ?? readEnvInt('APPENDO_EDGE_POOL_MAX', 25),
  min: overrides.edgePoolMin ?? readEnvInt('APPENDO_EDGE_POOL_MIN', DEFAULT_POOL_MIN),
  idle: overrides.edgePoolIdleMs ?? readEnvInt('APPENDO_EDGE_POOL_IDLE_MS', DEFAULT_POOL_IDLE_MS),
  acquire: overrides.edgePoolAcquireMs ?? readEnvInt('APPENDO_EDGE_POOL_ACQUIRE_MS', 60_000),
});

export const resolveControlPlanePoolLimits = (): DbPoolLimits => ({
  max: overrides.mssqlPoolMax ?? readEnvInt('APPENDO_MSSQL_POOL_MAX', 20),
  min: overrides.mssqlPoolMin ?? readEnvInt('APPENDO_MSSQL_POOL_MIN', DEFAULT_POOL_MIN),
  idle: overrides.mssqlPoolIdleMs ?? readEnvInt('APPENDO_MSSQL_POOL_IDLE_MS', DEFAULT_POOL_IDLE_MS),
  acquire: readEnvInt('APPENDO_MSSQL_POOL_ACQUIRE_MS', 60_000),
});
