/**
 * Manual repair: remove duplicate idempotency_key rows from base_record_events (keep the lowest id per key).
 *
 * Why it exists: the unique index uq_record_events_idempotency cannot be built (the server cannot boot) while two
 * rows share a key. The ETL never deletes (see vertical-etl/__tests__/etlNeverDeletesGuard.test.ts), so a human runs this
 * on purpose, after reading the dry run. It lives outside scripts/vertical-etl for that reason.
 *
 *   npm run record-events:dedupe                          dry run: counts only, nothing changes
 *   npm run record-events:dedupe -- --apply               delete in small batches (the log stays small)
 *   npm run record-events:dedupe -- --apply --keep-copy   copy the removed rows to base_record_events_dup_quarantine first
 *
 * The target is the control-plane database of the active settings.json (never the legacy server).
 * A removed row leaves a gap in that subject's hash chain; --keep-copy keeps the rows if the chain must be audited.
 * Different rows with the same (subject_kind, subject_id, subject_seq) are NOT touched (they are different events).
 */
import { pathToFileURL } from 'node:url';

import sql from 'mssql';

import { connectMssqlControlPlane } from '../vertical-phase1/verticalDataSource';

export type RecordEventDedupeOptions = {
  apply: boolean;
  keepCopy: boolean;
  batchSize: number;
};

export type RecordEventDedupeResult = {
  totalBefore: number;
  duplicateRows: number;
  removed: number;
  totalAfter: number;
  remainingDuplicateKeys: number;
};

/**
 * One T-SQL batch (one connection, so the temp tables live through the loop). The columns of the quarantine copy
 * come from sys.columns, so a new column on base_record_events is copied without changing this file.
 */
export const buildRecordEventDedupeSql = (): string => String.raw`
SET NOCOUNT ON;
DECLARE @T SYSNAME = N'dbo.base_record_events';
DECLARE @Q SYSNAME = N'dbo.base_record_events_dup_quarantine';
CREATE TABLE #dup_ids (id BIGINT NOT NULL PRIMARY KEY);
INSERT INTO #dup_ids (id)
SELECT id FROM (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY idempotency_key ORDER BY id) AS rn
  FROM dbo.base_record_events WHERE idempotency_key IS NOT NULL
) x WHERE rn > 1;
DECLARE @duplicateRows BIGINT = (SELECT COUNT_BIG(*) FROM #dup_ids);
DECLARE @totalBefore BIGINT = (SELECT COUNT_BIG(*) FROM dbo.base_record_events);
DECLARE @removed BIGINT = 0, @rows INT = 1;

IF @apply = 1 AND @keepCopy = 1 AND @duplicateRows > 0
BEGIN
  DECLARE @select NVARCHAR(MAX) = (
    SELECT STRING_AGG(CAST(CASE WHEN c.name = N'id' THEN N'CAST([id] AS BIGINT) AS [id]' ELSE QUOTENAME(c.name) END AS NVARCHAR(MAX)), N', ')
           WITHIN GROUP (ORDER BY c.column_id)
    FROM sys.columns c WHERE c.object_id = OBJECT_ID(@T));
  DECLARE @cols NVARCHAR(MAX) = (
    SELECT STRING_AGG(CAST(QUOTENAME(c.name) AS NVARCHAR(MAX)), N', ') WITHIN GROUP (ORDER BY c.column_id)
    FROM sys.columns c WHERE c.object_id = OBJECT_ID(@T));
  IF OBJECT_ID(@Q) IS NULL
  BEGIN
    -- CAST drops IDENTITY, so the copies keep their original id.
    DECLARE @create NVARCHAR(MAX) = N'SELECT TOP (0) ' + @select + N' INTO ' + @Q + N' FROM ' + @T
      + N'; ALTER TABLE ' + @Q + N' ADD quarantined_at DATETIME2 NOT NULL CONSTRAINT DF_record_events_dup_quarantine_at DEFAULT SYSUTCDATETIME();';
    EXEC sp_executesql @create;
  END
  DECLARE @copySql NVARCHAR(MAX) = N'INSERT INTO ' + @Q + N' (' + @cols + N') SELECT ' + @cols + N' FROM ' + @T
    + N' WHERE id IN (SELECT id FROM #dup_ids) AND id NOT IN (SELECT id FROM ' + @Q + N');';
  EXEC sp_executesql @copySql;
END

IF @apply = 1
BEGIN
  CREATE TABLE #batch (id BIGINT NOT NULL PRIMARY KEY);
  WHILE @rows > 0
  BEGIN
    TRUNCATE TABLE #batch;
    INSERT INTO #batch (id) SELECT TOP (@batchSize) id FROM #dup_ids ORDER BY id;
    SET @rows = @@ROWCOUNT;
    IF @rows > 0
    BEGIN
      DELETE e FROM dbo.base_record_events e INNER JOIN #batch b ON b.id = e.id;
      DELETE d FROM #dup_ids d INNER JOIN #batch b ON b.id = d.id;
      SET @removed += @rows;
    END
  END
END

SELECT
  @totalBefore AS totalBefore,
  @duplicateRows AS duplicateRows,
  @removed AS removed,
  (SELECT COUNT_BIG(*) FROM dbo.base_record_events) AS totalAfter,
  (SELECT COUNT_BIG(*) FROM (SELECT idempotency_key FROM dbo.base_record_events GROUP BY idempotency_key HAVING COUNT_BIG(*) > 1) d) AS remainingDuplicateKeys;
`;

export async function dedupeRecordEvents(
  pool: sql.ConnectionPool,
  options: RecordEventDedupeOptions,
): Promise<RecordEventDedupeResult> {
  const request = pool.request();
  request.input('apply', sql.Bit, options.apply ? 1 : 0);
  request.input('keepCopy', sql.Bit, options.keepCopy ? 1 : 0);
  request.input('batchSize', sql.Int, Math.max(1000, Math.min(200_000, Math.floor(options.batchSize))));
  const row = (await request.query(buildRecordEventDedupeSql())).recordset[0] as Record<string, unknown>;
  return {
    totalBefore: Number(row.totalBefore),
    duplicateRows: Number(row.duplicateRows),
    removed: Number(row.removed),
    totalAfter: Number(row.totalAfter),
    remainingDuplicateKeys: Number(row.remainingDuplicateKeys),
  };
}

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const keepCopy = process.argv.includes('--keep-copy');
  const batchArg = process.argv.find((arg) => arg.startsWith('--batch='));
  const pool = await connectMssqlControlPlane();
  try {
    const result = await dedupeRecordEvents(pool, {
      apply,
      keepCopy,
      batchSize: batchArg ? Number(batchArg.slice('--batch='.length)) || 50_000 : 50_000,
    });
    console.log(
      '[record-events:dedupe] ' + (apply ? 'APPLIED' : 'dry run (add --apply to delete)') + ' ' + JSON.stringify(result),
    );
  } finally {
    await pool.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
