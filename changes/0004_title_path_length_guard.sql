-- 0004 Make sure the officials title-path search column is the indexable 800-char prefix, and refuse longer values.
-- requires: dbo.base_info.title_path_ar
-- (publish 8 holds this change back, unrecorded, while a required table or column is missing and retries after its install steps)
-- NVARCHAR(800) is 1600 bytes, under SQL Server's 1700-byte index key limit.
-- This environment cannot read the production database, so the guard runs at apply time.
-- LEFT() of an NVARCHAR(MAX) column is still NVARCHAR(MAX), which cannot be an index key. The server's
-- title_path_ar and title_path_ar_search are NVARCHAR(MAX), so the search column is built with
-- CONVERT(NVARCHAR(800), ...) to make it indexable. A search column that is not a persisted computed
-- NVARCHAR(800) (for example the NVARCHAR(MAX) one already on the server) is dropped with the indexes
-- and statistics that use it, then recreated. No code reads title_path_ar_search; the search procedures
-- filter on title_path_ar. Idempotent: a correct column and index are left as they are.

DECLARE @needs_rebuild bit = 0;
IF COL_LENGTH(N'dbo.base_info', N'title_path_ar') IS NOT NULL
BEGIN
  IF COL_LENGTH(N'dbo.base_info', N'title_path_ar_search') IS NULL
    SET @needs_rebuild = 1;
  ELSE IF NOT EXISTS (
    SELECT 1
    FROM sys.computed_columns cc
    INNER JOIN sys.columns c ON c.object_id = cc.object_id AND c.column_id = cc.column_id
    WHERE cc.object_id = OBJECT_ID(N'dbo.base_info')
      AND cc.name = N'title_path_ar_search'
      AND cc.is_persisted = 1
      AND TYPE_NAME(c.user_type_id) = N'nvarchar'
      AND c.max_length = 1600
  )
    SET @needs_rebuild = 1;

  IF @needs_rebuild = 1 AND COL_LENGTH(N'dbo.base_info', N'title_path_ar_search') IS NOT NULL
  BEGIN
    DECLARE @drop nvarchar(max) = N'';
    SELECT @drop = @drop + N'DROP INDEX ' + QUOTENAME(i.name) + N' ON dbo.base_info;'
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID(N'dbo.base_info')
      AND i.index_id > 0
      AND EXISTS (
        SELECT 1 FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id AND ic.index_id = i.index_id
          AND ic.column_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.base_info'), N'title_path_ar_search', 'ColumnId')
      );
    SELECT @drop = @drop + N'DROP STATISTICS dbo.base_info.' + QUOTENAME(s.name) + N';'
    FROM sys.stats s
    WHERE s.object_id = OBJECT_ID(N'dbo.base_info')
      AND s.auto_created = 1
      AND EXISTS (
        SELECT 1 FROM sys.stats_columns sc
        WHERE sc.object_id = s.object_id AND sc.stats_id = s.stats_id
          AND sc.column_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.base_info'), N'title_path_ar_search', 'ColumnId')
      );
    IF @drop <> N'' EXEC sys.sp_executesql @drop;
    ALTER TABLE dbo.base_info DROP COLUMN title_path_ar_search;
  END

  IF @needs_rebuild = 1
    ALTER TABLE dbo.base_info ADD title_path_ar_search AS (CONVERT(NVARCHAR(800), LEFT(title_path_ar, 800))) PERSISTED;

  IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = N'IX_base_info_title_path_ar_search'
      AND object_id = OBJECT_ID(N'dbo.base_info')
  )
    CREATE INDEX IX_base_info_title_path_ar_search
      ON dbo.base_info (title_path_ar_search);
END

IF COL_LENGTH(N'dbo.base_info', N'title_path_ar') IS NOT NULL
BEGIN
  DECLARE @over int;
  SELECT @over = COUNT(*)
  FROM dbo.base_info
  WHERE title_path_ar IS NOT NULL AND LEN(title_path_ar) > 800;

  IF @over > 0
  BEGIN
    DECLARE @msg nvarchar(200) = CONCAT(
      N'title_path_ar exceeds the 800-character search prefix: ',
      @over,
      N' row(s)'
    );
    RAISERROR(@msg, 16, 1);
  END
END
