-- A UNIQUE constraint of SQL Server counts empty (NULL) values as equal, so the whole database could hold one workflow
-- wait without a work item (event, timer, subflow) and one user without an email. Unique indexes over the filled values
-- take their place, under the same names. A duplicate email or work item is still refused.
-- Idempotent.
-- requires: dbo.base_workflow_waits, dbo.base_users
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.base_workflow_waits_work_item_id_key', N'UQ') IS NOT NULL
  ALTER TABLE dbo.[base_workflow_waits] DROP CONSTRAINT [base_workflow_waits_work_item_id_key];
IF OBJECT_ID(N'dbo.base_workflow_waits', N'U') IS NOT NULL
AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.base_workflow_waits') AND name = N'base_workflow_waits_work_item_id_key')
  EXEC sys.sp_executesql N'CREATE UNIQUE NONCLUSTERED INDEX [base_workflow_waits_work_item_id_key] ON dbo.[base_workflow_waits] ([work_item_id]) WHERE ([work_item_id] IS NOT NULL);';

IF OBJECT_ID(N'dbo.base_users_email_key', N'UQ') IS NOT NULL
  ALTER TABLE dbo.[base_users] DROP CONSTRAINT [base_users_email_key];
IF OBJECT_ID(N'dbo.base_users', N'U') IS NOT NULL
AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.base_users') AND name = N'base_users_email_key')
  EXEC sys.sp_executesql N'CREATE UNIQUE NONCLUSTERED INDEX [base_users_email_key] ON dbo.[base_users] ([email]) WHERE ([email] IS NOT NULL);';

COMMIT TRANSACTION;
