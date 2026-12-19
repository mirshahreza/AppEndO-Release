-- Rebrand telemetry table EndOP → EndO (assistant product name).
-- Safe on databases that still use the EndOP-era name from baseline installs.
-- requires: dbo.base_users

IF OBJECT_ID(N'dbo.base_endo_proposal_outcomes', N'U') IS NULL
   AND OBJECT_ID(N'dbo.base_endop_proposal_outcomes', N'U') IS NOT NULL
BEGIN
  EXEC sp_rename N'dbo.base_endop_proposal_outcomes', N'base_endo_proposal_outcomes', N'OBJECT';
END;

IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.base_endo_proposal_outcomes') AND name = N'ix_endop_proposal_outcomes_created')
  EXEC sp_rename N'dbo.base_endo_proposal_outcomes.ix_endop_proposal_outcomes_created', N'ix_endo_proposal_outcomes_created', N'INDEX';

IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.base_endo_proposal_outcomes') AND name = N'ix_endop_proposal_outcomes_outcome_created')
  EXEC sp_rename N'dbo.base_endo_proposal_outcomes.ix_endop_proposal_outcomes_outcome_created', N'ix_endo_proposal_outcomes_outcome_created', N'INDEX';