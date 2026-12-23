-- #203 — the outside program (`base_ai_mcp_clients.client_key`) an operation ran for.
-- requires: dbo.base_api_call_log
IF OBJECT_ID(N'dbo.base_api_call_log', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_api_call_log', N'mcp_client_id') IS NULL
  ALTER TABLE dbo.[base_api_call_log] ADD [mcp_client_id] nvarchar(36) NULL;
