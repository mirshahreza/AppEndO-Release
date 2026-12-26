-- #326 — the few payload fields the jobs list shows (title, function, task, metadata), so the list does not read
-- `payload_json`, which holds whole chats for agent tasks. Null on jobs of an older version: the list then reads
-- their payload, so there is nothing to fill.
-- Idempotent.
-- requires: dbo.base_jobs
IF OBJECT_ID(N'dbo.base_jobs', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_jobs', N'list_payload_json') IS NULL
  ALTER TABLE dbo.[base_jobs] ADD [list_payload_json] nvarchar(max) NULL;
