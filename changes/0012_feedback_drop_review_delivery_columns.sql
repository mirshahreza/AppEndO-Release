-- contract
-- requires: dbo.base_app_feedback
-- 0012 Drop base_app_feedback.review_decision and base_app_feedback.delivery_phase (#438).
-- CONTRACT step (destructive): run it only after 0011 has rewritten the statuses and the app build that
-- no longer reads these columns is live (`appendo release <product> <env> db --contract`).
-- Idempotent: does nothing when a column is already gone. Before each DROP COLUMN it removes what would
-- block it: default and check constraints on the column and indexes that use it.

DECLARE @obj INT = OBJECT_ID(N'dbo.base_app_feedback', N'U');
DECLARE @sql NVARCHAR(MAX) = N'';

IF @obj IS NOT NULL
BEGIN
  SELECT @sql += N'ALTER TABLE dbo.base_app_feedback DROP CONSTRAINT ' + QUOTENAME(dc.name) + N';' + CHAR(10)
  FROM sys.default_constraints dc
  JOIN sys.columns c ON c.object_id = dc.parent_object_id AND c.column_id = dc.parent_column_id
  WHERE dc.parent_object_id = @obj AND c.name IN (N'review_decision', N'delivery_phase');

  SELECT @sql += N'ALTER TABLE dbo.base_app_feedback DROP CONSTRAINT ' + QUOTENAME(cc.name) + N';' + CHAR(10)
  FROM sys.check_constraints cc
  WHERE cc.parent_object_id = @obj
    AND (cc.definition LIKE N'%review_decision%' OR cc.definition LIKE N'%delivery_phase%');

  SELECT @sql += N'DROP INDEX ' + QUOTENAME(i.name) + N' ON dbo.base_app_feedback;' + CHAR(10)
  FROM sys.indexes i
  WHERE i.object_id = @obj
    AND i.type > 0
    AND i.is_primary_key = 0
    AND i.is_unique_constraint = 0
    AND EXISTS (
      SELECT 1 FROM sys.index_columns ic
      JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
      WHERE ic.object_id = i.object_id AND ic.index_id = i.index_id
        AND c.name IN (N'review_decision', N'delivery_phase')
    );

  IF COL_LENGTH(N'dbo.base_app_feedback', N'review_decision') IS NOT NULL
    SET @sql += N'ALTER TABLE dbo.base_app_feedback DROP COLUMN review_decision;' + CHAR(10);
  IF COL_LENGTH(N'dbo.base_app_feedback', N'delivery_phase') IS NOT NULL
    SET @sql += N'ALTER TABLE dbo.base_app_feedback DROP COLUMN delivery_phase;' + CHAR(10);

  IF LEN(@sql) > 0
    EXEC sys.sp_executesql @sql;
END
