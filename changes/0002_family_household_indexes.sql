-- 0002 Family household lookups.
-- requires: dbo.vertical_nakhebin, dbo.vertical_members
-- (publish 8 holds this change back, unrecorded, while a required table or column is missing and retries after its install steps)
-- Split from the view-wide OR id IN (...) plan. Idempotent.

IF OBJECT_ID(N'dbo.vertical_nakhebin', N'U') IS NOT NULL
AND NOT EXISTS (
  SELECT 1 FROM sys.indexes
  WHERE name = N'IX_vertical_nakhebin_family_region'
    AND object_id = OBJECT_ID(N'dbo.vertical_nakhebin')
)
  CREATE INDEX IX_vertical_nakhebin_family_region
    ON dbo.vertical_nakhebin (family_code, region_id)
    INCLUDE (member_id);

IF OBJECT_ID(N'dbo.vertical_members', N'U') IS NOT NULL
AND NOT EXISTS (
  SELECT 1 FROM sys.indexes
  WHERE name = N'IX_vertical_members_family_code'
    AND object_id = OBJECT_ID(N'dbo.vertical_members')
)
  CREATE INDEX IX_vertical_members_family_code
    ON dbo.vertical_members (family_code);
