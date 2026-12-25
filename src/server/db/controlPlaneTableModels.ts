import type { Model, ModelStatic, Sequelize } from 'sequelize';
import {
  getAiAgentApplySnapshotModel,
  getAiAgentRunModel,
  getAiAgentTraceModel,
  getAiChatSessionModel,
  getRoleMcpGrantModel,
} from '../domain/ai/aiControlPlaneSequelizeModels';
import { getVerifiedQueryModel } from '../domain/verified-queries/verifiedQuerySequelizeModels';
import { getDelegatedGrantModel } from '../domain/ai/delegatedGrantSequelizeModels';
import { getScheduledActionModel, getScheduledRunModel } from '../domain/ai/scheduledActionSequelizeModels';
import { getDocumentModel } from '../domain/documents/documentSequelizeModels';
import { getWorkflowAgentStepModel } from '../domain/ai/workflowAgentStepSequelizeModels';
import { getMcpClientModel } from '../domain/ai/mcpClientSequelizeModels';
import { getAgentStopModel } from '../domain/ai/agentStopSequelizeModels';
import { getAgentOverrideModel } from '../domain/ai/agentOverrideSequelizeModels';
import { getUserMemoryModel } from '../domain/ai/userMemorySequelizeModels';
import { getAiUsageModel } from '../domain/ai/aiUsageSequelizeModels';
import {
  getDbEnrichmentDomainModel,
  getDbEnrichmentItemModel,
  getDbEnrichmentQuestionModel,
  getDbEnrichmentRunModel,
  getDbEnrichmentSettingsModel,
  getDbEnrichmentTermModel,
  getDbEnrichmentTranslationModel,
  getDbEnrichmentEmbeddingModel,
  getDbEnrichmentQueryPatternModel,
  getDbEnrichmentQuerySuggestionModel,
} from '../domain/db-enrichment/dbEnrichmentSequelizeModels';
import { getSettingsProfileFieldModel, getSettingsSectionModel } from '../domain/settings/settingsSequelizeModels';
import { getBaseInfoModel, getContactMessageModel } from '../domain/base-info/baseInfoSequelizeModels';
import {
  getRoleAttributeModel,
  getSettingsAttributeModel,
  getUserAttributeModel,
} from '../domain/attributes/attributeSequelizeModels';
import {
  getScopeMembershipEventModel,
  getScopeMembershipModel,
  getScopeRoleMembershipEventModel,
  getScopeRoleMembershipModel,
} from '../domain/scope-memberships/scopeMembershipSequelizeModels';
import { getJobModel } from '../domain/jobs/jobSequelizeModel';
import { getStoredFileModel } from '../domain/files/storedFileSequelizeModels';
import {
  getAuthThrottleModel,
  getUserRecoveryCodeModel,
  getUserTotpModel,
} from '../domain/auth/authSecuritySequelizeModels';
import {
  getAuthRefreshTokenModel,
  getOtpChallengeModel,
  getRoleModel,
  getUserIdentityModel,
  getUserModel,
  getUserNotificationDigestItemModel,
  getUserNotificationModel,
  getUserNotificationPreferenceModel,
  getUserProfileModel,
  getUserRoleModel,
} from '../domain/users/userSequelizeModels';
import { getHotAppLogModel, getHotAuthAuditModel } from '../domain/retention/archiveSequelizeModels';
import {
  getSampleMockCommentModel,
  getSampleMockDetailModel,
  getSampleMockPersonModel,
  getSampleMockRecordModel,
  getSampleMockRecordTagModel,
  getSampleMockStatusModel,
  getSampleMockTagModel,
} from '../domain/sample-mock/sampleMockSequelizeModels';

import {
  getWorkItemAttachmentModel,
  getWorkItemCommentModel,
  getWorkItemDelegationRuleModel,
  getWorkItemEscalationModel,
  getWorkItemModel,
  getWorkItemSavedFilterModel,
  getWorkItemTransitionModel,
  getWorkflowBranchTokenModel,
  getWorkflowBusinessHoursCalendarModel,
  getWorkflowDeadLetterModel,
  getWorkflowDefinitionModel,
  getWorkflowDesignerViewModel,
  getWorkflowEventInboxModel,
  getWorkflowExecutionAttemptModel,
  getWorkflowInstanceModel,
  getWorkflowJoinArrivalModel,
  getWorkflowNodeInstanceModel,
  getWorkflowRevisionModel,
  getWorkflowSecretReferenceModel,
  getWorkflowSimulationRunModel,
  getWorkflowTraceModel,
  getWorkflowValidationReportModel,
  getWorkflowVectorDocumentModel,
  getWorkflowWaitModel,
  getWorkflowWebhookBindingModel,
} from '../domain/workflow/workflowSequelizeModels';

/**
 * The control-plane tables that init creates from their models when they are missing
 * (`ensureControlPlaneOwnedTables`), with the indexes and foreign keys in controlPlaneTableConstraints.ts.
 * Their columns are listed in scripts/ci/control-plane-model-columns.txt.
 */
export const CONTROL_PLANE_TABLE_MODELS: ReadonlyArray<(sequelize: Sequelize) => ModelStatic<Model>> = [
  getAiChatSessionModel,
  getAiAgentTraceModel,
  getAiAgentApplySnapshotModel,
  getAiAgentRunModel,
  getAgentOverrideModel,
  getAgentStopModel,
  getMcpClientModel,
  getDelegatedGrantModel,
  getScheduledActionModel,
  getScheduledRunModel,
  getWorkflowAgentStepModel,
  getDocumentModel,
  getVerifiedQueryModel,
  getUserMemoryModel,
  getAiUsageModel,
  getStoredFileModel,
  getRoleMcpGrantModel,
  getDbEnrichmentRunModel,
  getDbEnrichmentQuestionModel,
  getDbEnrichmentItemModel,
  getDbEnrichmentSettingsModel,
  getDbEnrichmentDomainModel,
  getDbEnrichmentTermModel,
  getDbEnrichmentTranslationModel,
  getDbEnrichmentEmbeddingModel,
  getDbEnrichmentQueryPatternModel,
  getDbEnrichmentQuerySuggestionModel,
  getHotAppLogModel,
  getHotAuthAuditModel,
  getSampleMockStatusModel,
  getSampleMockPersonModel,
  getSampleMockTagModel,
  getSampleMockRecordModel,
  getSampleMockDetailModel,
  getSampleMockCommentModel,
  getSampleMockRecordTagModel,
  getJobModel,
  getSettingsSectionModel,
  getSettingsProfileFieldModel,
  getBaseInfoModel,
  getContactMessageModel,
  getSettingsAttributeModel,
  getUserAttributeModel,
  getRoleAttributeModel,
  getScopeMembershipModel,
  getScopeMembershipEventModel,
  getScopeRoleMembershipModel,
  getScopeRoleMembershipEventModel,
  getUserModel,
  getUserProfileModel,
  getRoleModel,
  getUserRoleModel,
  getUserIdentityModel,
  getAuthRefreshTokenModel,
  getOtpChallengeModel,
  getAuthThrottleModel,
  getUserTotpModel,
  getUserRecoveryCodeModel,
  getUserNotificationModel,
  getUserNotificationPreferenceModel,
  getUserNotificationDigestItemModel,
  getWorkflowDefinitionModel,
  getWorkflowWebhookBindingModel,
  getWorkflowRevisionModel,
  getWorkflowInstanceModel,
  getWorkflowNodeInstanceModel,
  getWorkflowExecutionAttemptModel,
  getWorkflowWaitModel,
  getWorkflowEventInboxModel,
  getWorkItemModel,
  getWorkItemAttachmentModel,
  getWorkItemCommentModel,
  getWorkItemDelegationRuleModel,
  getWorkItemSavedFilterModel,
  getWorkflowBusinessHoursCalendarModel,
  getWorkItemTransitionModel,
  getWorkItemEscalationModel,
  getWorkflowDeadLetterModel,
  getWorkflowTraceModel,
  getWorkflowSimulationRunModel,
  getWorkflowValidationReportModel,
  getWorkflowDesignerViewModel,
  getWorkflowSecretReferenceModel,
  getWorkflowBranchTokenModel,
  getWorkflowJoinArrivalModel,
  getWorkflowVectorDocumentModel,
];

/** Table names of CONTROL_PLANE_TABLE_MODELS, lower case. */
export const listControlPlaneModelTableNames = (sequelize: Sequelize): Set<string> => new Set(
  CONTROL_PLANE_TABLE_MODELS.map((getModel) => {
    const name = getModel(sequelize).getTableName();
    return (typeof name === 'string' ? name : name.tableName).toLowerCase();
  }),
);
