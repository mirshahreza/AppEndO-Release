-- 0001 base_app_feedback review columns
-- requires: dbo.base_app_feedback
-- (publish 8 holds this change back, unrecorded, while a required table or column is missing and retries after its install steps)
-- Idempotent. Prod received these columns by hand on 2026-12-02.
-- Applies on SQL Server only. Refuses to run against the legacy MembersV2 host
-- (the runner checks the connection before executing this file).

IF OBJECT_ID(N'base_app_feedback', N'U') IS NOT NULL
AND COL_LENGTH(N'base_app_feedback', N'review_decision') IS NULL
  ALTER TABLE base_app_feedback ADD review_decision NVARCHAR(32) NOT NULL
    CONSTRAINT DF_base_app_feedback_review_decision DEFAULT N'PENDING';

IF OBJECT_ID(N'base_app_feedback', N'U') IS NOT NULL
AND COL_LENGTH(N'base_app_feedback', N'delivery_phase') IS NULL
  ALTER TABLE base_app_feedback ADD delivery_phase NVARCHAR(32) NOT NULL
    CONSTRAINT DF_base_app_feedback_delivery_phase DEFAULT N'NOT_STARTED';

IF OBJECT_ID(N'base_app_feedback', N'U') IS NOT NULL
AND COL_LENGTH(N'base_app_feedback', N'surface_kind') IS NULL
  ALTER TABLE base_app_feedback ADD surface_kind NVARCHAR(16) NULL;

IF OBJECT_ID(N'base_app_feedback', N'U') IS NOT NULL
AND COL_LENGTH(N'base_app_feedback', N'surface_key') IS NULL
  ALTER TABLE base_app_feedback ADD surface_key NVARCHAR(256) NULL;
