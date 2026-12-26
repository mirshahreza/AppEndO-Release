-- #326 — finding the wait of a finished child workflow, and the recent agent tasks each claim looks at, read the whole
-- table. Measured with 100,000 waits and 50,000 jobs: 1,622 page reads -> 5, and 53,595 -> 19.
-- Idempotent.
-- requires: dbo.base_workflow_waits, dbo.base_jobs
IF OBJECT_ID(N'dbo.base_workflow_waits', N'U') IS NOT NULL
AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.base_workflow_waits') AND name = N'idx_base_workflow_waits_child_instance')
  CREATE NONCLUSTERED INDEX [idx_base_workflow_waits_child_instance] ON dbo.[base_workflow_waits] ([child_instance_id]);

IF OBJECT_ID(N'dbo.base_jobs', N'U') IS NOT NULL
AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.base_jobs') AND name = N'idx_jobs_type_started')
  CREATE NONCLUSTERED INDEX [idx_jobs_type_started] ON dbo.[base_jobs] ([job_type], [started_at]);
