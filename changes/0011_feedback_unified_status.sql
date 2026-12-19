-- 0011 base_app_feedback: one status lifecycle (#438)
-- requires: dbo.base_app_feedback
-- EXPAND step. Adds the NEEDS_INFO / DEFERRED columns and rewrites every ticket's status into the single
-- lifecycle NEW, UNDER_REVIEW, NEEDS_INFO, APPROVED, SHIPPED, ACCEPTED, REWORK, REJECTED, DUPLICATE,
-- DEFERRED, CLOSED. review_decision and delivery_phase are read here and dropped by 0012 (contract).
-- Idempotent: columns are added once; the rewrite only touches the old status values, and only while
-- review_decision / delivery_phase still exist. The votes table (base_app_feedback_votes) is a new table
-- and is created by the app at boot, like the other feedback tables.
--
-- Old (status, review_decision, delivery_phase) -> new status, first match wins:
--   status DUPLICATE                                  -> DUPLICATE
--   status WONT_FIX or review_decision REJECTED       -> REJECTED
--   delivery_phase ACCEPTED                           -> ACCEPTED
--   status RESOLVED                                   -> CLOSED
--   delivery_phase REWORK                             -> REWORK
--   delivery_phase SHIPPED                            -> SHIPPED
--   review_decision DEFERRED                          -> DEFERRED
--   review_decision APPROVED                          -> APPROVED
--   status TRIAGED or IN_PROGRESS                     -> UNDER_REVIEW
--   anything else                                     -> NEW

IF OBJECT_ID(N'dbo.base_app_feedback', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_app_feedback', N'deferred_until') IS NULL
  ALTER TABLE dbo.base_app_feedback ADD deferred_until DATETIMEOFFSET(7) NULL;

IF OBJECT_ID(N'dbo.base_app_feedback', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_app_feedback', N'needs_info_at') IS NULL
  ALTER TABLE dbo.base_app_feedback ADD needs_info_at DATETIMEOFFSET(7) NULL;

IF OBJECT_ID(N'dbo.base_app_feedback', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_app_feedback', N'needs_info_reminded_at') IS NULL
  ALTER TABLE dbo.base_app_feedback ADD needs_info_reminded_at DATETIMEOFFSET(7) NULL;

-- Dynamic SQL: the batch must compile on a database where the old columns are already gone.
IF OBJECT_ID(N'dbo.base_app_feedback', N'U') IS NOT NULL
AND COL_LENGTH(N'dbo.base_app_feedback', N'review_decision') IS NOT NULL
AND COL_LENGTH(N'dbo.base_app_feedback', N'delivery_phase') IS NOT NULL
  EXEC sys.sp_executesql N'
UPDATE dbo.base_app_feedback
SET status = CASE
    WHEN status = N''DUPLICATE'' THEN N''DUPLICATE''
    WHEN status = N''WONT_FIX'' OR review_decision = N''REJECTED'' THEN N''REJECTED''
    WHEN delivery_phase = N''ACCEPTED'' THEN N''ACCEPTED''
    WHEN status = N''RESOLVED'' THEN N''CLOSED''
    WHEN delivery_phase = N''REWORK'' THEN N''REWORK''
    WHEN delivery_phase = N''SHIPPED'' THEN N''SHIPPED''
    WHEN review_decision = N''DEFERRED'' THEN N''DEFERRED''
    WHEN review_decision = N''APPROVED'' THEN N''APPROVED''
    WHEN status IN (N''TRIAGED'', N''IN_PROGRESS'') THEN N''UNDER_REVIEW''
    ELSE N''NEW''
  END,
  resolved_at = CASE
    WHEN status = N''DUPLICATE'' OR status = N''WONT_FIX'' OR status = N''RESOLVED''
      OR review_decision = N''REJECTED'' OR delivery_phase = N''ACCEPTED''
    THEN COALESCE(resolved_at, updated_at, SYSDATETIMEOFFSET())
    ELSE NULL
  END
WHERE status IN (N''TRIAGED'', N''IN_PROGRESS'', N''RESOLVED'', N''WONT_FIX'')
   OR (status = N''NEW'' AND (review_decision <> N''PENDING'' OR delivery_phase <> N''NOT_STARTED''));';
