-- #326 — the scheduled task and cron slot a job ran for, as columns. The unique index lets the database refuse a
-- second job for the same slot. A manual run or a retry has a task but no slot.
-- `scheduled_task_id` is case-sensitive, like the task ids in the scheduler settings.
-- Old duplicates stay: only the first job of a slot gets `cron_slot`.
-- Idempotent. Dynamic SQL: the batch must compile before the columns exist.
-- requires: dbo.base_jobs.payload_json
IF OBJECT_ID(N'dbo.base_jobs', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_jobs', N'scheduled_task_id') IS NULL
  ALTER TABLE dbo.[base_jobs] ADD [scheduled_task_id] nvarchar(64) COLLATE Latin1_General_100_BIN2 NULL;

IF OBJECT_ID(N'dbo.base_jobs', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_jobs', N'cron_slot') IS NULL
  ALTER TABLE dbo.[base_jobs] ADD [cron_slot] nvarchar(32) NULL;

IF COL_LENGTH(N'dbo.base_jobs', N'scheduled_task_id') IS NOT NULL
AND COL_LENGTH(N'dbo.base_jobs', N'cron_slot') IS NOT NULL
  EXEC sys.sp_executesql N'
WITH meta AS (
  SELECT j.id,
    CASE WHEN ISJSON(j.payload_json) = 1 THEN JSON_VALUE(j.payload_json, ''$.metadata.scheduledTaskId'') END COLLATE Latin1_General_100_BIN2 AS task_id,
    CASE WHEN ISJSON(j.payload_json) = 1 THEN JSON_VALUE(j.payload_json, ''$.metadata.cronSlot'') END AS slot,
    CASE WHEN ISJSON(j.payload_json) = 1 THEN JSON_VALUE(j.payload_json, ''$.metadata.retriedFromJobId'') END AS retried_from
  FROM dbo.[base_jobs] AS j
  WHERE j.job_type = N''edge_function'' AND j.scheduled_task_id IS NULL
), ranked AS (
  SELECT id, task_id, slot, retried_from,
    ROW_NUMBER() OVER (PARTITION BY task_id, slot, CASE WHEN retried_from IS NULL THEN 0 ELSE 1 END ORDER BY id) AS place
  FROM meta
  WHERE LEN(task_id) BETWEEN 1 AND 64
)
UPDATE j
SET scheduled_task_id = r.task_id,
    cron_slot = CASE WHEN r.place = 1 AND r.retried_from IS NULL AND LEN(r.slot) BETWEEN 1 AND 32 THEN r.slot END
FROM dbo.[base_jobs] AS j
JOIN ranked AS r ON r.id = j.id;';

IF COL_LENGTH(N'dbo.base_jobs', N'scheduled_task_id') IS NOT NULL
AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.base_jobs') AND name = N'idx_jobs_scheduled_task')
  EXEC sys.sp_executesql N'CREATE NONCLUSTERED INDEX [idx_jobs_scheduled_task] ON dbo.[base_jobs] ([scheduled_task_id], [id]);';

IF COL_LENGTH(N'dbo.base_jobs', N'cron_slot') IS NOT NULL
AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.base_jobs') AND name = N'uq_jobs_scheduled_task_slot')
  EXEC sys.sp_executesql N'CREATE UNIQUE NONCLUSTERED INDEX [uq_jobs_scheduled_task_slot] ON dbo.[base_jobs] ([scheduled_task_id], [cron_slot]) WHERE ([cron_slot] IS NOT NULL);';
