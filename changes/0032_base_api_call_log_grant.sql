-- #243 — the delegated grant an operation ran under (a background run acting for its user).
-- requires: dbo.base_api_call_log
IF OBJECT_ID(N'dbo.base_api_call_log', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_api_call_log', N'grant_id') IS NULL
  ALTER TABLE dbo.[base_api_call_log] ADD [grant_id] nvarchar(36) NULL;
