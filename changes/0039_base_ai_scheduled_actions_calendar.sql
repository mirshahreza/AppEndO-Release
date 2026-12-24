-- #203 — the calendar the day and month of a repeating schedule are in; NULL is Gregorian.
-- requires: dbo.base_ai_scheduled_actions
IF OBJECT_ID(N'dbo.base_ai_scheduled_actions', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_ai_scheduled_actions', N'calendar') IS NULL
  ALTER TABLE dbo.[base_ai_scheduled_actions] ADD [calendar] nvarchar(16) NULL;
