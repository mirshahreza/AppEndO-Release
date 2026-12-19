import type { Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';

/** Refresh stored dashboard aggregates on this cadence. Serve the previous row while a refresh runs. */
const OPS_DASHBOARD_COUNT_REFRESH_MS = 5 * 60 * 1000;
/** Drop aggregates that no dashboard has read within this window. */
const OPS_DASHBOARD_COUNT_VIEW_WINDOW_MS = 10 * 60 * 1000;

type StoredCount = {
  payload: string;
  refreshedAtMs: number;
};

const memory = new Map<string, StoredCount>();
const refreshing = new Set<string>();
const computers = new Map<string, () => Promise<unknown>>();
const lastViewedAt = new Map<string, number>();
let tableReady: Promise<void> | null = null;

const ensureSql = (dialect: string): string => {
  if (dialect === 'mssql') {
    return `
      IF OBJECT_ID(N'dbo.base_ops_dashboard_counts', N'U') IS NULL
      CREATE TABLE dbo.base_ops_dashboard_counts (
        cache_key NVARCHAR(128) NOT NULL PRIMARY KEY,
        payload_json NVARCHAR(MAX) NOT NULL,
        refreshed_at DATETIME2 NOT NULL
      );`;
  }
  if (dialect === 'postgres') {
    return `
      CREATE TABLE IF NOT EXISTS base_ops_dashboard_counts (
        cache_key VARCHAR(128) PRIMARY KEY,
        payload_json TEXT NOT NULL,
        refreshed_at TIMESTAMP NOT NULL
      );`;
  }
  if (dialect === 'mysql') {
    return `
      CREATE TABLE IF NOT EXISTS base_ops_dashboard_counts (
        cache_key VARCHAR(128) PRIMARY KEY,
        payload_json LONGTEXT NOT NULL,
        refreshed_at DATETIME NOT NULL
      );`;
  }
  return `
    CREATE TABLE IF NOT EXISTS base_ops_dashboard_counts (
      cache_key TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      refreshed_at TEXT NOT NULL
    );`;
};

const ensureTable = (sequelize: Sequelize): Promise<void> => {
  if (!tableReady) {
    tableReady = sequelize.query(ensureSql(sequelize.getDialect())).then(() => undefined);
  }
  return tableReady;
};

const readRow = async (sequelize: Sequelize, cacheKey: string): Promise<StoredCount | undefined> => {
  const cached = memory.get(cacheKey);
  if (cached) {
    return cached;
  }
  await ensureTable(sequelize);
  const [rows] = await sequelize.query(
    `SELECT payload_json AS payload, refreshed_at AS refreshedAt
     FROM base_ops_dashboard_counts WHERE cache_key = :cacheKey`,
    { replacements: { cacheKey } },
  ) as [Array<{ payload?: string; refreshedAt?: string | Date }>, unknown];
  const row = rows[0];
  if (!row || typeof row.payload !== 'string') {
    return undefined;
  }
  const refreshedAtMs = row.refreshedAt instanceof Date
    ? row.refreshedAt.getTime()
    : Date.parse(String(row.refreshedAt));
  const stored = { payload: row.payload, refreshedAtMs: Number.isFinite(refreshedAtMs) ? refreshedAtMs : 0 };
  memory.set(cacheKey, stored);
  return stored;
};

const writeRow = async (sequelize: Sequelize, cacheKey: string, payload: string): Promise<void> => {
  await ensureTable(sequelize);
  const refreshedAt = new Date();
  memory.set(cacheKey, { payload, refreshedAtMs: refreshedAt.getTime() });
  const dialect = sequelize.getDialect();
  if (dialect === 'mssql') {
    await sequelize.query(
      `MERGE dbo.base_ops_dashboard_counts AS target
       USING (SELECT :cacheKey AS cache_key) AS source
       ON target.cache_key = source.cache_key
       WHEN MATCHED THEN UPDATE SET payload_json = :payload, refreshed_at = SYSUTCDATETIME()
       WHEN NOT MATCHED THEN INSERT (cache_key, payload_json, refreshed_at)
         VALUES (:cacheKey, :payload, SYSUTCDATETIME());`,
      { replacements: { cacheKey, payload } },
    );
    return;
  }
  if (dialect === 'sqlite') {
    await sequelize.query(
      `INSERT INTO base_ops_dashboard_counts (cache_key, payload_json, refreshed_at)
       VALUES (:cacheKey, :payload, :refreshedAt)
       ON CONFLICT(cache_key) DO UPDATE SET payload_json = excluded.payload_json, refreshed_at = excluded.refreshed_at`,
      { replacements: { cacheKey, payload, refreshedAt: refreshedAt.toISOString() } },
    );
    return;
  }
  if (dialect === 'mysql') {
    await sequelize.query(
      `INSERT INTO base_ops_dashboard_counts (cache_key, payload_json, refreshed_at)
       VALUES (:cacheKey, :payload, :refreshedAt)
       ON DUPLICATE KEY UPDATE payload_json = VALUES(payload_json), refreshed_at = VALUES(refreshed_at)`,
      { replacements: { cacheKey, payload, refreshedAt: refreshedAt.toISOString() } },
    );
    return;
  }
  await sequelize.query(
    `INSERT INTO base_ops_dashboard_counts (cache_key, payload_json, refreshed_at)
     VALUES (:cacheKey, :payload, :refreshedAt)
     ON CONFLICT (cache_key) DO UPDATE SET payload_json = EXCLUDED.payload_json, refreshed_at = EXCLUDED.refreshed_at`,
    { replacements: { cacheKey, payload, refreshedAt: refreshedAt.toISOString() } },
  );
};

export const readOpsDashboardCount = async <T>(
  cacheKey: string,
  compute: () => Promise<T>,
  sequelize: Sequelize = getControlPlaneSequelize(),
): Promise<T> => {
  computers.set(cacheKey, compute as () => Promise<unknown>);
  lastViewedAt.set(cacheKey, Date.now());
  const stored = await readRow(sequelize, cacheKey).catch(() => undefined);
  const fresh = stored && Date.now() - stored.refreshedAtMs < OPS_DASHBOARD_COUNT_REFRESH_MS;
  if (stored && fresh) {
    return JSON.parse(stored.payload) as T;
  }
  if (stored) {
    if (!refreshing.has(cacheKey)) {
      refreshing.add(cacheKey);
      void compute()
        .then((value) => writeRow(sequelize, cacheKey, JSON.stringify(value)))
        .catch(() => undefined)
        .finally(() => refreshing.delete(cacheKey));
    }
    return JSON.parse(stored.payload) as T;
  }
  const value = await compute();
  await writeRow(sequelize, cacheKey, JSON.stringify(value)).catch(() => undefined);
  return value;
};

/** Mark every stored aggregate stale. The next read serves the last payload and refreshes. */
export const invalidateOpsDashboardCounts = (): void => {
  let sequelize: Sequelize;
  try {
    sequelize = getControlPlaneSequelize();
  } catch {
    return;
  }
  for (const [key, row] of memory) {
    memory.set(key, { ...row, refreshedAtMs: 0 });
  }
  void ensureTable(sequelize)
    .then(() => sequelize.query(
      sequelize.getDialect() === 'sqlite'
        ? `UPDATE base_ops_dashboard_counts SET refreshed_at = '1970-01-01T00:00:00.000Z'`
        : `UPDATE base_ops_dashboard_counts SET refreshed_at = '1970-01-01T00:00:00.000Z'`,
    ))
    .catch(() => undefined);
};

const refreshAll = async (): Promise<void> => {
  const sequelize = getControlPlaneSequelize();
  const cutoff = Date.now() - OPS_DASHBOARD_COUNT_VIEW_WINDOW_MS;
  for (const key of [...computers.keys()]) {
    const viewed = lastViewedAt.get(key) ?? 0;
    if (viewed >= cutoff) continue;
    computers.delete(key);
    lastViewedAt.delete(key);
    memory.delete(key);
    void sequelize.query(
      `DELETE FROM base_ops_dashboard_counts WHERE cache_key = :cacheKey`,
      { replacements: { cacheKey: key } },
    ).catch(() => undefined);
  }
  for (const [key, compute] of computers) {
    if (refreshing.has(key)) {
      continue;
    }
    refreshing.add(key);
    try {
      const value = await compute();
      await writeRow(sequelize, key, JSON.stringify(value));
    } catch {
      // Keep the last stored payload when a refresh fails.
    } finally {
      refreshing.delete(key);
    }
  }
};

let timer: ReturnType<typeof setInterval> | undefined;

export const startOpsDashboardCountRefresh = (): void => {
  if (timer) {
    return;
  }
  timer = setInterval(() => {
    void refreshAll();
  }, OPS_DASHBOARD_COUNT_REFRESH_MS);
  timer.unref?.();
};

export const stopOpsDashboardCountRefresh = (): void => {
  if (!timer) {
    return;
  }
  clearInterval(timer);
  timer = undefined;
};
