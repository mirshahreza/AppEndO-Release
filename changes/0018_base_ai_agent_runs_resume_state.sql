-- #31 Phase 1 — a run that waits for the user's approval saves what it needs to go on
-- (messages, pending approvals, drafts, decisions) as JSON; it is cleared when the run ends.
-- requires: dbo.base_ai_agent_runs
IF OBJECT_ID(N'dbo.base_ai_agent_runs', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_ai_agent_runs', N'resume_state') IS NULL
  ALTER TABLE dbo.[base_ai_agent_runs] ADD [resume_state] nvarchar(max) NULL;
