-- #242 — the agent (key and version) that answered a run, and the last skill it loaded.
-- requires: dbo.base_ai_agent_runs
IF OBJECT_ID(N'dbo.base_ai_agent_runs', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_ai_agent_runs', N'agent_key') IS NULL
  ALTER TABLE dbo.[base_ai_agent_runs] ADD [agent_key] nvarchar(200) NULL;
IF OBJECT_ID(N'dbo.base_ai_agent_runs', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_ai_agent_runs', N'agent_version') IS NULL
  ALTER TABLE dbo.[base_ai_agent_runs] ADD [agent_version] int NULL;
IF OBJECT_ID(N'dbo.base_ai_agent_runs', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_ai_agent_runs', N'skill_id') IS NULL
  ALTER TABLE dbo.[base_ai_agent_runs] ADD [skill_id] nvarchar(200) NULL;
