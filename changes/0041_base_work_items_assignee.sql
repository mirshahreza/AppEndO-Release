-- #326 — who a Work Item is assigned to, as columns the Inbox can filter and page on in SQL.
-- One of the two is set, from `assignment_evidence_json`: the user of a USER assignment, or the role of a ROLE assignment.
-- Idempotent. Dynamic SQL: the batch must compile before the columns exist.
-- requires: dbo.base_work_items.assignment_evidence_json
IF OBJECT_ID(N'dbo.base_work_items', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_work_items', N'resolved_user_id') IS NULL
  ALTER TABLE dbo.[base_work_items] ADD [resolved_user_id] bigint NULL;

IF OBJECT_ID(N'dbo.base_work_items', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_work_items', N'resolved_role_id') IS NULL
  ALTER TABLE dbo.[base_work_items] ADD [resolved_role_id] nvarchar(1000) NULL;

IF COL_LENGTH(N'dbo.base_work_items', N'resolved_user_id') IS NOT NULL
AND COL_LENGTH(N'dbo.base_work_items', N'resolved_role_id') IS NOT NULL
  EXEC sys.sp_executesql N'
UPDATE w
SET resolved_user_id = CASE WHEN e.resolved_type = N''USER'' THEN TRY_CONVERT(bigint, e.user_id) END,
    resolved_role_id = CASE WHEN e.resolved_type = N''ROLE'' THEN LEFT(e.role_id, 1000) END
FROM dbo.[base_work_items] AS w
CROSS APPLY (
  SELECT
    CASE WHEN ISJSON(w.assignment_evidence_json) = 1 THEN JSON_VALUE(w.assignment_evidence_json, ''$.resolvedType'') END AS resolved_type,
    CASE WHEN ISJSON(w.assignment_evidence_json) = 1 THEN JSON_VALUE(w.assignment_evidence_json, ''$.resolvedUserId'') END AS user_id,
    CASE WHEN ISJSON(w.assignment_evidence_json) = 1 THEN JSON_VALUE(w.assignment_evidence_json, ''$.resolvedRoleId'') END AS role_id
) AS e
WHERE w.resolved_user_id IS NULL AND w.resolved_role_id IS NULL AND w.assignment_evidence_json IS NOT NULL;';

IF COL_LENGTH(N'dbo.base_work_items', N'resolved_user_id') IS NOT NULL
AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.base_work_items') AND name = N'idx_base_work_items_resolved_user_inbox')
  EXEC sys.sp_executesql N'CREATE NONCLUSTERED INDEX [idx_base_work_items_resolved_user_inbox] ON dbo.[base_work_items] ([resolved_user_id], [status], [priority] DESC, [created_at], [id]);';

IF COL_LENGTH(N'dbo.base_work_items', N'resolved_role_id') IS NOT NULL
AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.base_work_items') AND name = N'idx_base_work_items_resolved_role_inbox')
  EXEC sys.sp_executesql N'CREATE NONCLUSTERED INDEX [idx_base_work_items_resolved_role_inbox] ON dbo.[base_work_items] ([resolved_role_id], [status], [priority] DESC, [created_at], [id]);';
