import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';

/**
 * Workflow engine, designer and Work Item tables.
 * BIGINT ids come back as strings on SQL Server and PostgreSQL. Column defaults mirror the
 * database defaults so a created row comes back complete on every dialect.
 */

type Row<T extends object> = Model<T, Partial<T>> & T;

export type WorkflowDefinitionAttributes = {
  id: string;
  scopeKey: string;
  key: string;
  lifecycleStatus: string;
  draftDefinitionJson: string;
  draftVersion: number;
  currentPublishedRevisionId: string | null;
  nextRevisionNumber: number;
  createdFromDefinitionId: string | null;
  createdFromRevisionId: string | null;
  creationMode: string;
  stateVersion: number;
  createdAt: Date | null;
  createdBy: string | null;
  updatedAt: Date | null;
  updatedBy: string | null;
  lastPublishedAt: Date | null;
  lastPublishedBy: string | null;
  lastUnpublishedAt: Date | null;
  lastUnpublishedBy: string | null;
};

export const getWorkflowDefinitionModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowDefinitionAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowDefinitionAttributes>>(
    sequelize,
    'WorkflowDefinition',
    'base_workflow_definitions',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      scopeKey: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'global', field: 'scope_key' },
      key: { type: DataTypes.STRING(1000), allowNull: false },
      lifecycleStatus: {
        type: DataTypes.STRING(1000),
        allowNull: false,
        defaultValue: 'DRAFT',
        field: 'lifecycle_status',
      },
      draftDefinitionJson: { type: DataTypes.TEXT, allowNull: false, field: 'draft_definition_json' },
      draftVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1, field: 'draft_version' },
      currentPublishedRevisionId: { type: DataTypes.BIGINT, allowNull: true, field: 'current_published_revision_id' },
      nextRevisionNumber: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1, field: 'next_revision_number' },
      createdFromDefinitionId: { type: DataTypes.BIGINT, allowNull: true, field: 'created_from_definition_id' },
      createdFromRevisionId: { type: DataTypes.BIGINT, allowNull: true, field: 'created_from_revision_id' },
      creationMode: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'NEW', field: 'creation_mode' },
      stateVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'state_version' },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
      createdBy: { type: DataTypes.BIGINT, allowNull: true, field: 'created_by' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
      updatedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by' },
      lastPublishedAt: { type: DataTypes.DATE, allowNull: true, field: 'last_published_at' },
      lastPublishedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'last_published_by' },
      lastUnpublishedAt: { type: DataTypes.DATE, allowNull: true, field: 'last_unpublished_at' },
      lastUnpublishedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'last_unpublished_by' },
    },
  );

export type WorkflowWebhookBindingAttributes = {
  id: string;
  workflowDefinitionId: string;
  workflowRevisionId: string;
  secretHash: string;
  enabled: boolean;
  rotatedAt: Date | null;
  createdAt: Date;
  createdBy: string | null;
};

export const getWorkflowWebhookBindingModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowWebhookBindingAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowWebhookBindingAttributes>>(
    sequelize,
    'WorkflowWebhookBinding',
    'base_workflow_webhook_bindings',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      workflowDefinitionId: { type: DataTypes.BIGINT, allowNull: false, field: 'workflow_definition_id' },
      workflowRevisionId: { type: DataTypes.BIGINT, allowNull: false, field: 'workflow_revision_id' },
      secretHash: { type: DataTypes.STRING(1000), allowNull: false, field: 'secret_hash' },
      enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      rotatedAt: { type: DataTypes.DATE, allowNull: true, field: 'rotated_at' },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
      createdBy: { type: DataTypes.BIGINT, allowNull: true, field: 'created_by' },
    },
  );

export type WorkflowRevisionAttributes = {
  id: string;
  workflowDefinitionId: string;
  revisionNumber: number;
  sourceDraftVersion: number;
  definitionJson: string;
  actionBindingsJson: string;
  schemaProjectionsJson: string | null;
  semanticFingerprint: string;
  publicationStatus: string;
  bindingStatus: string;
  validationReportId: string | null;
  stateVersion: number;
  publishedAt: Date | null;
  createdAt: Date | null;
  createdBy: string | null;
  updatedAt: Date | null;
  updatedBy: string | null;
};

export const getWorkflowRevisionModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowRevisionAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowRevisionAttributes>>(
    sequelize,
    'WorkflowRevision',
    'base_workflow_revisions',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      workflowDefinitionId: { type: DataTypes.BIGINT, allowNull: false, field: 'workflow_definition_id' },
      revisionNumber: { type: DataTypes.INTEGER, allowNull: false, field: 'revision_number' },
      sourceDraftVersion: { type: DataTypes.INTEGER, allowNull: false, field: 'source_draft_version' },
      definitionJson: { type: DataTypes.TEXT, allowNull: false, field: 'definition_json' },
      actionBindingsJson: { type: DataTypes.TEXT, allowNull: false, field: 'action_bindings_json' },
      schemaProjectionsJson: { type: DataTypes.TEXT, allowNull: true, field: 'schema_projections_json' },
      semanticFingerprint: { type: DataTypes.STRING(1000), allowNull: false, field: 'semantic_fingerprint' },
      publicationStatus: { type: DataTypes.STRING(1000), allowNull: false, field: 'publication_status' },
      bindingStatus: { type: DataTypes.STRING(1000), allowNull: false, field: 'binding_status' },
      validationReportId: { type: DataTypes.BIGINT, allowNull: true, field: 'validation_report_id' },
      stateVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'state_version' },
      publishedAt: { type: DataTypes.DATE, allowNull: true, field: 'published_at' },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
      createdBy: { type: DataTypes.BIGINT, allowNull: true, field: 'created_by' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
      updatedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by' },
    },
  );

export type WorkflowInstanceAttributes = {
  id: string;
  workflowRevisionId: string;
  status: string;
  inputJson: string | null;
  contextJson: string | null;
  outputJson: string | null;
  startedByType: string;
  startedById: string | null;
  startType: string | null;
  nextTraceSequenceNumber: number;
  stateVersion: number;
  createdAt: Date | null;
  updatedAt: Date | null;
};

export const getWorkflowInstanceModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowInstanceAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowInstanceAttributes>>(
    sequelize,
    'WorkflowInstance',
    'base_workflow_instances',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      workflowRevisionId: { type: DataTypes.BIGINT, allowNull: false, field: 'workflow_revision_id' },
      status: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'CREATED' },
      inputJson: { type: DataTypes.TEXT, allowNull: true, field: 'input_json' },
      contextJson: { type: DataTypes.TEXT, allowNull: true, field: 'context_json' },
      outputJson: { type: DataTypes.TEXT, allowNull: true, field: 'output_json' },
      startedByType: { type: DataTypes.STRING(1000), allowNull: false, field: 'started_by_type' },
      startedById: { type: DataTypes.BIGINT, allowNull: true, field: 'started_by_id' },
      startType: { type: DataTypes.STRING(1000), allowNull: true, field: 'start_type' },
      nextTraceSequenceNumber: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1,
        field: 'next_trace_sequence_number',
      },
      stateVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'state_version' },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
    },
  );

export type WorkflowNodeInstanceAttributes = {
  id: string;
  workflowInstanceId: string;
  semanticNodeKey: string;
  status: string;
  selectedIncomingEdgeKey: string | null;
  branchTokenId: string | null;
  joinGroupKey: string | null;
  inputJson: string | null;
  outputJson: string | null;
  nextEligibleAt: Date | null;
  leaseOwnerId: string | null;
  leaseExpiresAt: Date | null;
  nextAttemptNumber: number;
  stateVersion: number;
  createdAt: Date | null;
  updatedAt: Date | null;
};

export const getWorkflowNodeInstanceModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowNodeInstanceAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowNodeInstanceAttributes>>(
    sequelize,
    'WorkflowNodeInstance',
    'base_workflow_node_instances',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      workflowInstanceId: { type: DataTypes.BIGINT, allowNull: false, field: 'workflow_instance_id' },
      semanticNodeKey: { type: DataTypes.STRING(1000), allowNull: false, field: 'semantic_node_key' },
      status: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'PENDING' },
      selectedIncomingEdgeKey: { type: DataTypes.STRING(1000), allowNull: true, field: 'selected_incoming_edge_key' },
      branchTokenId: { type: DataTypes.BIGINT, allowNull: true, field: 'branch_token_id' },
      joinGroupKey: { type: DataTypes.STRING(1000), allowNull: true, field: 'join_group_key' },
      inputJson: { type: DataTypes.TEXT, allowNull: true, field: 'input_json' },
      outputJson: { type: DataTypes.TEXT, allowNull: true, field: 'output_json' },
      nextEligibleAt: { type: DataTypes.DATE, allowNull: true, field: 'next_eligible_at' },
      leaseOwnerId: { type: DataTypes.STRING(1000), allowNull: true, field: 'lease_owner_id' },
      leaseExpiresAt: { type: DataTypes.DATE, allowNull: true, field: 'lease_expires_at' },
      nextAttemptNumber: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1, field: 'next_attempt_number' },
      stateVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'state_version' },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
    },
  );

export type WorkflowExecutionAttemptAttributes = {
  id: string;
  workflowInstanceId: string;
  nodeInstanceId: string;
  attemptNumber: number;
  actionKey: string | null;
  actionVersion: string | null;
  logicalInvocationId: string;
  idempotencyKey: string;
  status: string;
  selectedProviderId: string | null;
  selectedProviderVersion: string | null;
  selectedProviderFingerprint: string | null;
  deadlineAt: Date | null;
  logicalInvocationWindowMs: number | null;
  startedAt: Date | null;
  completedAt: Date | null;
  errorClass: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  resultMetadataJson: string | null;
  stateVersion: number;
  createdAt: Date | null;
  updatedAt: Date | null;
};

export const getWorkflowExecutionAttemptModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowExecutionAttemptAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowExecutionAttemptAttributes>>(
    sequelize,
    'WorkflowExecutionAttempt',
    'base_workflow_execution_attempts',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      workflowInstanceId: { type: DataTypes.BIGINT, allowNull: false, field: 'workflow_instance_id' },
      nodeInstanceId: { type: DataTypes.BIGINT, allowNull: false, field: 'node_instance_id' },
      attemptNumber: { type: DataTypes.INTEGER, allowNull: false, field: 'attempt_number' },
      actionKey: { type: DataTypes.STRING(1000), allowNull: true, field: 'action_key' },
      actionVersion: { type: DataTypes.STRING(1000), allowNull: true, field: 'action_version' },
      logicalInvocationId: { type: DataTypes.STRING(1000), allowNull: false, field: 'logical_invocation_id' },
      idempotencyKey: { type: DataTypes.STRING(1000), allowNull: false, field: 'idempotency_key' },
      status: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'STARTED' },
      selectedProviderId: { type: DataTypes.STRING(1000), allowNull: true, field: 'selected_provider_id' },
      selectedProviderVersion: { type: DataTypes.STRING(1000), allowNull: true, field: 'selected_provider_version' },
      selectedProviderFingerprint: {
        type: DataTypes.STRING(1000),
        allowNull: true,
        field: 'selected_provider_fingerprint',
      },
      deadlineAt: { type: DataTypes.DATE, allowNull: true, field: 'deadline_at' },
      logicalInvocationWindowMs: { type: DataTypes.INTEGER, allowNull: true, field: 'logical_invocation_window_ms' },
      startedAt: { type: DataTypes.DATE, allowNull: true, field: 'started_at' },
      completedAt: { type: DataTypes.DATE, allowNull: true, field: 'completed_at' },
      errorClass: { type: DataTypes.STRING(1000), allowNull: true, field: 'error_class' },
      errorCode: { type: DataTypes.STRING(1000), allowNull: true, field: 'error_code' },
      errorMessage: { type: DataTypes.TEXT, allowNull: true, field: 'error_message' },
      resultMetadataJson: { type: DataTypes.TEXT, allowNull: true, field: 'result_metadata_json' },
      stateVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'state_version' },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
    },
  );

export type WorkflowWaitAttributes = {
  id: string;
  workflowInstanceId: string;
  owningNodeInstanceId: string;
  waitType: string;
  status: string;
  dueAt: Date | null;
  timeoutAt: Date | null;
  eventName: string | null;
  correlationKey: string | null;
  correlationValueHash: string | null;
  correlationEncoderVersion: string | null;
  correlationHashAlgorithm: string | null;
  childInstanceId: string | null;
  workItemId: string | null;
  satisfiedAt: Date | null;
  resultPayloadJson: string | null;
  stateVersion: number;
  createdAt: Date | null;
  updatedAt: Date | null;
};

export const getWorkflowWaitModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowWaitAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowWaitAttributes>>(sequelize, 'WorkflowWait', 'base_workflow_waits', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
    workflowInstanceId: { type: DataTypes.BIGINT, allowNull: false, field: 'workflow_instance_id' },
    owningNodeInstanceId: { type: DataTypes.BIGINT, allowNull: false, field: 'owning_node_instance_id' },
    waitType: { type: DataTypes.STRING(1000), allowNull: false, field: 'wait_type' },
    status: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'ACTIVE' },
    dueAt: { type: DataTypes.DATE, allowNull: true, field: 'due_at' },
    timeoutAt: { type: DataTypes.DATE, allowNull: true, field: 'timeout_at' },
    eventName: { type: DataTypes.STRING(1000), allowNull: true, field: 'event_name' },
    correlationKey: { type: DataTypes.STRING(1000), allowNull: true, field: 'correlation_key' },
    correlationValueHash: { type: DataTypes.STRING(1000), allowNull: true, field: 'correlation_value_hash' },
    correlationEncoderVersion: { type: DataTypes.STRING(1000), allowNull: true, field: 'correlation_encoder_version' },
    correlationHashAlgorithm: { type: DataTypes.STRING(1000), allowNull: true, field: 'correlation_hash_algorithm' },
    childInstanceId: { type: DataTypes.BIGINT, allowNull: true, field: 'child_instance_id' },
    workItemId: { type: DataTypes.BIGINT, allowNull: true, field: 'work_item_id' },
    satisfiedAt: { type: DataTypes.DATE, allowNull: true, field: 'satisfied_at' },
    resultPayloadJson: { type: DataTypes.TEXT, allowNull: true, field: 'result_payload_json' },
    stateVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'state_version' },
    createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
    updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
  });

export type WorkflowEventInboxAttributes = {
  id: string;
  eventName: string;
  providerEventId: string | null;
  eventSourceIdentity: string;
  correlationEncoderVersion: string | null;
  correlationHashAlgorithm: string | null;
  correlationValueHash: string | null;
  payloadJson: string | null;
  source: string | null;
  receivedAt: Date;
  processedAt: Date | null;
  status: string;
  deduplicationKey: string;
  recheckUntil: Date | null;
  leaseOwnerId: string | null;
  leaseExpiresAt: Date | null;
  stateVersion: number;
  createdAt: Date | null;
  updatedAt: Date | null;
};

export const getWorkflowEventInboxModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowEventInboxAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowEventInboxAttributes>>(
    sequelize,
    'WorkflowEventInbox',
    'base_workflow_event_inbox',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      eventName: { type: DataTypes.STRING(1000), allowNull: false, field: 'event_name' },
      providerEventId: { type: DataTypes.STRING(1000), allowNull: true, field: 'provider_event_id' },
      eventSourceIdentity: { type: DataTypes.STRING(1000), allowNull: false, field: 'event_source_identity' },
      correlationEncoderVersion: {
        type: DataTypes.STRING(1000),
        allowNull: true,
        field: 'correlation_encoder_version',
      },
      correlationHashAlgorithm: { type: DataTypes.STRING(1000), allowNull: true, field: 'correlation_hash_algorithm' },
      correlationValueHash: { type: DataTypes.STRING(1000), allowNull: true, field: 'correlation_value_hash' },
      payloadJson: { type: DataTypes.TEXT, allowNull: true, field: 'payload_json' },
      source: { type: DataTypes.STRING(1000), allowNull: true },
      receivedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'received_at' },
      processedAt: { type: DataTypes.DATE, allowNull: true, field: 'processed_at' },
      status: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'RECEIVED' },
      deduplicationKey: { type: DataTypes.STRING(1000), allowNull: false, field: 'deduplication_key' },
      recheckUntil: { type: DataTypes.DATE, allowNull: true, field: 'recheck_until' },
      leaseOwnerId: { type: DataTypes.STRING(1000), allowNull: true, field: 'lease_owner_id' },
      leaseExpiresAt: { type: DataTypes.DATE, allowNull: true, field: 'lease_expires_at' },
      stateVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'state_version' },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
    },
  );

export type WorkItemAttributes = {
  id: string;
  workflowInstanceId: string;
  nodeInstanceId: string;
  workItemType: string;
  status: string;
  assignmentStrategy: string | null;
  assignmentEvidenceJson: string | null;
  claimedByUserId: string | null;
  priority: number;
  allowedOutcomesJson: string;
  inputJson: string;
  outputSchemaJson: string | null;
  outputJson: string | null;
  outcome: string | null;
  titleText: string;
  summaryText: string | null;
  claimedAt: Date | null;
  completedAt: Date | null;
  stateVersion: number;
  createdAt: Date | null;
  updatedAt: Date | null;
  dueAt: Date | null;
  followUpAt: Date | null;
  approvalGroupKey: string | null;
  /** The assignee in `assignmentEvidenceJson`, as columns: written together with it (`resolvedAssigneeOf`). */
  resolvedUserId: string | null;
  resolvedRoleId: string | null;
};

export const getWorkItemModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkItemAttributes>> =>
  defineControlPlaneTableModel<Row<WorkItemAttributes>>(sequelize, 'WorkItem', 'base_work_items', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
    workflowInstanceId: { type: DataTypes.BIGINT, allowNull: false, field: 'workflow_instance_id' },
    nodeInstanceId: { type: DataTypes.BIGINT, allowNull: false, field: 'node_instance_id' },
    workItemType: { type: DataTypes.STRING(1000), allowNull: false, field: 'work_item_type' },
    status: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'OPEN' },
    assignmentStrategy: { type: DataTypes.STRING(1000), allowNull: true, field: 'assignment_strategy' },
    assignmentEvidenceJson: { type: DataTypes.TEXT, allowNull: true, field: 'assignment_evidence_json' },
    claimedByUserId: { type: DataTypes.BIGINT, allowNull: true, field: 'claimed_by_user_id' },
    priority: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    allowedOutcomesJson: { type: DataTypes.TEXT, allowNull: false, defaultValue: '[]', field: 'allowed_outcomes_json' },
    inputJson: { type: DataTypes.TEXT, allowNull: false, field: 'input_json' },
    outputSchemaJson: { type: DataTypes.TEXT, allowNull: true, field: 'output_schema_json' },
    outputJson: { type: DataTypes.TEXT, allowNull: true, field: 'output_json' },
    outcome: { type: DataTypes.STRING(1000), allowNull: true },
    titleText: { type: DataTypes.STRING(1000), allowNull: false, field: 'title_text' },
    summaryText: { type: DataTypes.TEXT, allowNull: true, field: 'summary_text' },
    claimedAt: { type: DataTypes.DATE, allowNull: true, field: 'claimed_at' },
    completedAt: { type: DataTypes.DATE, allowNull: true, field: 'completed_at' },
    stateVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'state_version' },
    createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
    updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
    dueAt: { type: DataTypes.DATE, allowNull: true, field: 'due_at' },
    followUpAt: { type: DataTypes.DATE, allowNull: true, field: 'follow_up_at' },
    approvalGroupKey: { type: DataTypes.STRING(1000), allowNull: true, field: 'approval_group_key' },
    resolvedUserId: { type: DataTypes.BIGINT, allowNull: true, field: 'resolved_user_id' },
    resolvedRoleId: { type: DataTypes.STRING(1000), allowNull: true, field: 'resolved_role_id' },
  });

export type WorkItemAttachmentAttributes = {
  id: string;
  workItemId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  data: Buffer;
  uploadedByUserId: string;
  createdAt: Date;
};

export const getWorkItemAttachmentModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkItemAttachmentAttributes>> =>
  defineControlPlaneTableModel<Row<WorkItemAttachmentAttributes>>(
    sequelize,
    'WorkItemAttachment',
    'base_work_item_attachments',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      workItemId: { type: DataTypes.BIGINT, allowNull: false, field: 'work_item_id' },
      filename: { type: DataTypes.STRING(1000), allowNull: false },
      mimeType: { type: DataTypes.STRING(1000), allowNull: false, field: 'mime_type' },
      sizeBytes: { type: DataTypes.INTEGER, allowNull: false, field: 'size_bytes' },
      data: { type: DataTypes.BLOB, allowNull: false },
      uploadedByUserId: { type: DataTypes.BIGINT, allowNull: false, field: 'uploaded_by_user_id' },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
    },
  );

export type WorkItemCommentAttributes = {
  id: string;
  workItemId: string;
  authorUserId: string;
  text: string;
  mentionedUserIdsJson: string | null;
  createdAt: Date;
};

export const getWorkItemCommentModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkItemCommentAttributes>> =>
  defineControlPlaneTableModel<Row<WorkItemCommentAttributes>>(sequelize, 'WorkItemComment', 'base_work_item_comments', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
    workItemId: { type: DataTypes.BIGINT, allowNull: false, field: 'work_item_id' },
    authorUserId: { type: DataTypes.BIGINT, allowNull: false, field: 'author_user_id' },
    text: { type: DataTypes.TEXT, allowNull: false },
    mentionedUserIdsJson: { type: DataTypes.TEXT, allowNull: true, field: 'mentioned_user_ids_json' },
    createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
  });

export type WorkItemDelegationRuleAttributes = {
  id: string;
  userId: string;
  delegateUserId: string;
  startAt: Date;
  endAt: Date;
  createdAt: Date;
};

export const getWorkItemDelegationRuleModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkItemDelegationRuleAttributes>> =>
  defineControlPlaneTableModel<Row<WorkItemDelegationRuleAttributes>>(
    sequelize,
    'WorkItemDelegationRule',
    'base_work_item_delegation_rules',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      userId: { type: DataTypes.BIGINT, allowNull: false, field: 'user_id' },
      delegateUserId: { type: DataTypes.BIGINT, allowNull: false, field: 'delegate_user_id' },
      startAt: { type: DataTypes.DATE, allowNull: false, field: 'start_at' },
      endAt: { type: DataTypes.DATE, allowNull: false, field: 'end_at' },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
    },
  );

export type WorkItemSavedFilterAttributes = {
  id: string;
  userId: string;
  name: string;
  filterJson: string;
  createdAt: Date;
};

export const getWorkItemSavedFilterModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkItemSavedFilterAttributes>> =>
  defineControlPlaneTableModel<Row<WorkItemSavedFilterAttributes>>(
    sequelize,
    'WorkItemSavedFilter',
    'base_work_item_saved_filters',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      userId: { type: DataTypes.BIGINT, allowNull: false, field: 'user_id' },
      name: { type: DataTypes.STRING(1000), allowNull: false },
      filterJson: { type: DataTypes.TEXT, allowNull: false, field: 'filter_json' },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
    },
  );

export type WorkflowBusinessHoursCalendarAttributes = {
  id: number;
  timezone: string;
  workingDaysJson: string;
  startTime: string;
  endTime: string;
  holidaysJson: string;
  updatedAt: Date;
};

export const getWorkflowBusinessHoursCalendarModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowBusinessHoursCalendarAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowBusinessHoursCalendarAttributes>>(
    sequelize,
    'WorkflowBusinessHoursCalendar',
    'base_workflow_business_hours_calendar',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, allowNull: false, defaultValue: 1 },
      timezone: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'UTC' },
      workingDaysJson: {
        type: DataTypes.TEXT,
        allowNull: false,
        defaultValue: '[1,2,3,4,5]',
        field: 'working_days_json',
      },
      startTime: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: '09:00', field: 'start_time' },
      endTime: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: '17:00', field: 'end_time' },
      holidaysJson: { type: DataTypes.TEXT, allowNull: false, defaultValue: '[]', field: 'holidays_json' },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'updated_at' },
    },
  );

export type WorkItemTransitionAttributes = {
  id: string;
  workItemId: string;
  fromStatus: string;
  toStatus: string;
  transitionType: string;
  actorType: string;
  actorId: string | null;
  reasonCode: string | null;
  evidenceJson: string | null;
  occurredAt: Date;
  workItemStateVersionAfter: number;
};

export const getWorkItemTransitionModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkItemTransitionAttributes>> =>
  defineControlPlaneTableModel<Row<WorkItemTransitionAttributes>>(
    sequelize,
    'WorkItemTransition',
    'base_work_item_transitions',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      workItemId: { type: DataTypes.BIGINT, allowNull: false, field: 'work_item_id' },
      fromStatus: { type: DataTypes.STRING(1000), allowNull: false, field: 'from_status' },
      toStatus: { type: DataTypes.STRING(1000), allowNull: false, field: 'to_status' },
      transitionType: { type: DataTypes.STRING(1000), allowNull: false, field: 'transition_type' },
      actorType: { type: DataTypes.STRING(1000), allowNull: false, field: 'actor_type' },
      actorId: { type: DataTypes.BIGINT, allowNull: true, field: 'actor_id' },
      reasonCode: { type: DataTypes.STRING(1000), allowNull: true, field: 'reason_code' },
      evidenceJson: { type: DataTypes.TEXT, allowNull: true, field: 'evidence_json' },
      occurredAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'occurred_at' },
      workItemStateVersionAfter: { type: DataTypes.INTEGER, allowNull: false, field: 'work_item_state_version_after' },
    },
  );

export type WorkItemEscalationAttributes = {
  id: string;
  workItemId: string;
  policyStepKey: string;
  executionNumber: number;
  status: string;
  actionType: string;
  actorType: string;
  startedAt: Date;
  completedAt: Date | null;
  errorCode: string | null;
  evidenceJson: string | null;
  createdAt: Date | null;
};

export const getWorkItemEscalationModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkItemEscalationAttributes>> =>
  defineControlPlaneTableModel<Row<WorkItemEscalationAttributes>>(
    sequelize,
    'WorkItemEscalation',
    'base_work_item_escalations',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      workItemId: { type: DataTypes.BIGINT, allowNull: false, field: 'work_item_id' },
      policyStepKey: { type: DataTypes.STRING(1000), allowNull: false, field: 'policy_step_key' },
      executionNumber: { type: DataTypes.INTEGER, allowNull: false, field: 'execution_number' },
      status: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'STARTED' },
      actionType: { type: DataTypes.STRING(1000), allowNull: false, field: 'action_type' },
      actorType: {
        type: DataTypes.STRING(1000),
        allowNull: false,
        defaultValue: 'SYSTEM_ESCALATION',
        field: 'actor_type',
      },
      startedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'started_at' },
      completedAt: { type: DataTypes.DATE, allowNull: true, field: 'completed_at' },
      errorCode: { type: DataTypes.STRING(1000), allowNull: true, field: 'error_code' },
      evidenceJson: { type: DataTypes.TEXT, allowNull: true, field: 'evidence_json' },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
    },
  );

export type WorkflowDeadLetterAttributes = {
  id: string;
  workflowInstanceId: string;
  nodeInstanceId: string;
  attemptId: string | null;
  nodeKey: string;
  status: string;
  errorCode: string | null;
  errorClass: string | null;
  errorMessage: string | null;
  evidenceJson: string | null;
  resolvedByUserId: string | null;
  resolvedAt: Date | null;
  resolutionNote: string | null;
  stateVersion: number;
  createdAt: Date | null;
  updatedAt: Date | null;
};

export const getWorkflowDeadLetterModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowDeadLetterAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowDeadLetterAttributes>>(
    sequelize,
    'WorkflowDeadLetter',
    'base_workflow_dead_letters',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      workflowInstanceId: { type: DataTypes.BIGINT, allowNull: false, field: 'workflow_instance_id' },
      nodeInstanceId: { type: DataTypes.BIGINT, allowNull: false, field: 'node_instance_id' },
      attemptId: { type: DataTypes.BIGINT, allowNull: true, field: 'attempt_id' },
      nodeKey: { type: DataTypes.STRING(1000), allowNull: false, field: 'node_key' },
      status: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'OPEN' },
      errorCode: { type: DataTypes.STRING(1000), allowNull: true, field: 'error_code' },
      errorClass: { type: DataTypes.STRING(1000), allowNull: true, field: 'error_class' },
      errorMessage: { type: DataTypes.TEXT, allowNull: true, field: 'error_message' },
      evidenceJson: { type: DataTypes.TEXT, allowNull: true, field: 'evidence_json' },
      resolvedByUserId: { type: DataTypes.BIGINT, allowNull: true, field: 'resolved_by_user_id' },
      resolvedAt: { type: DataTypes.DATE, allowNull: true, field: 'resolved_at' },
      resolutionNote: { type: DataTypes.TEXT, allowNull: true, field: 'resolution_note' },
      stateVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'state_version' },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
    },
  );

export type WorkflowTraceAttributes = {
  id: string;
  workflowInstanceId: string;
  nodeInstanceId: string | null;
  sequenceNumber: number;
  traceType: string;
  payloadSchemaVersion: number;
  occurredAt: Date;
  actorType: string;
  actorId: string | null;
  coreEvidenceJson: string;
  diagnosticPayloadJson: string | null;
  dataClassification: string;
};

export const getWorkflowTraceModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowTraceAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowTraceAttributes>>(sequelize, 'WorkflowTrace', 'base_workflow_traces', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
    workflowInstanceId: { type: DataTypes.BIGINT, allowNull: false, field: 'workflow_instance_id' },
    nodeInstanceId: { type: DataTypes.BIGINT, allowNull: true, field: 'node_instance_id' },
    sequenceNumber: { type: DataTypes.INTEGER, allowNull: false, field: 'sequence_number' },
    traceType: { type: DataTypes.STRING(1000), allowNull: false, field: 'trace_type' },
    payloadSchemaVersion: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
      field: 'payload_schema_version',
    },
    occurredAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'occurred_at' },
    actorType: { type: DataTypes.STRING(1000), allowNull: false, field: 'actor_type' },
    actorId: { type: DataTypes.BIGINT, allowNull: true, field: 'actor_id' },
    coreEvidenceJson: { type: DataTypes.TEXT, allowNull: false, field: 'core_evidence_json' },
    diagnosticPayloadJson: { type: DataTypes.TEXT, allowNull: true, field: 'diagnostic_payload_json' },
    dataClassification: {
      type: DataTypes.STRING(1000),
      allowNull: false,
      defaultValue: 'INTERNAL',
      field: 'data_classification',
    },
  });

export type WorkflowSimulationRunAttributes = {
  id: string;
  workflowDefinitionId: string;
  sourceDraftVersion: number | null;
  sourceRevisionId: string | null;
  simulationResolvedSnapshotFingerprint: string;
  mode: string;
  startNodeKey: string | null;
  scenarioKey: string | null;
  fixtureSetFingerprint: string;
  status: string;
  resultSummaryJson: string | null;
  createdByType: string;
  createdById: string | null;
  createdAt: Date;
  completedAt: Date | null;
  stateVersion: number;
};

export const getWorkflowSimulationRunModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowSimulationRunAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowSimulationRunAttributes>>(
    sequelize,
    'WorkflowSimulationRun',
    'base_workflow_simulation_runs',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      workflowDefinitionId: { type: DataTypes.BIGINT, allowNull: false, field: 'workflow_definition_id' },
      sourceDraftVersion: { type: DataTypes.INTEGER, allowNull: true, field: 'source_draft_version' },
      sourceRevisionId: { type: DataTypes.BIGINT, allowNull: true, field: 'source_revision_id' },
      simulationResolvedSnapshotFingerprint: {
        type: DataTypes.STRING(1000),
        allowNull: false,
        field: 'simulation_resolved_snapshot_fingerprint',
      },
      mode: { type: DataTypes.STRING(1000), allowNull: false },
      startNodeKey: { type: DataTypes.STRING(1000), allowNull: true, field: 'start_node_key' },
      scenarioKey: { type: DataTypes.STRING(1000), allowNull: true, field: 'scenario_key' },
      fixtureSetFingerprint: { type: DataTypes.STRING(1000), allowNull: false, field: 'fixture_set_fingerprint' },
      status: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'RUNNING' },
      resultSummaryJson: { type: DataTypes.TEXT, allowNull: true, field: 'result_summary_json' },
      createdByType: { type: DataTypes.STRING(1000), allowNull: false, field: 'created_by_type' },
      createdById: { type: DataTypes.BIGINT, allowNull: true, field: 'created_by_id' },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
      completedAt: { type: DataTypes.DATE, allowNull: true, field: 'completed_at' },
      stateVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'state_version' },
    },
  );

export type WorkflowValidationReportAttributes = {
  id: string;
  workflowDefinitionId: string;
  revisionId: string | null;
  draftVersion: number;
  status: string;
  validatorVersion: string;
  issuesJson: string;
  coverageSummaryJson: string | null;
  createdAt: Date;
};

export const getWorkflowValidationReportModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowValidationReportAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowValidationReportAttributes>>(
    sequelize,
    'WorkflowValidationReport',
    'base_workflow_validation_reports',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      workflowDefinitionId: { type: DataTypes.BIGINT, allowNull: false, field: 'workflow_definition_id' },
      revisionId: { type: DataTypes.BIGINT, allowNull: true, field: 'revision_id' },
      draftVersion: { type: DataTypes.INTEGER, allowNull: false, field: 'draft_version' },
      status: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'PASSED' },
      validatorVersion: { type: DataTypes.STRING(1000), allowNull: false, field: 'validator_version' },
      issuesJson: { type: DataTypes.TEXT, allowNull: false, field: 'issues_json' },
      coverageSummaryJson: { type: DataTypes.TEXT, allowNull: true, field: 'coverage_summary_json' },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
    },
  );

export type WorkflowDesignerViewAttributes = {
  id: string;
  workflowDefinitionId: string;
  workflowRevisionId: string | null;
  draftVersion: number | null;
  viewSchemaVersion: number;
  viewJson: string;
  draftIdentityKey: string;
  revisionIdentityKey: string;
  updatedBy: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
};

export const getWorkflowDesignerViewModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowDesignerViewAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowDesignerViewAttributes>>(
    sequelize,
    'WorkflowDesignerView',
    'base_workflow_designer_views',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      workflowDefinitionId: { type: DataTypes.BIGINT, allowNull: false, field: 'workflow_definition_id' },
      workflowRevisionId: { type: DataTypes.BIGINT, allowNull: true, field: 'workflow_revision_id' },
      draftVersion: { type: DataTypes.INTEGER, allowNull: true, field: 'draft_version' },
      viewSchemaVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1, field: 'view_schema_version' },
      viewJson: { type: DataTypes.TEXT, allowNull: false, field: 'view_json' },
      draftIdentityKey: { type: DataTypes.STRING(1000), allowNull: false, field: 'draft_identity_key' },
      revisionIdentityKey: { type: DataTypes.STRING(1000), allowNull: false, field: 'revision_identity_key' },
      updatedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by' },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
    },
  );

export type WorkflowSecretReferenceAttributes = {
  id: string;
  name: string;
  label: string;
  description: string | null;
  encryptedValueJson: string | null;
  createdAt: Date | null;
  createdBy: string | null;
  updatedAt: Date | null;
  updatedBy: string | null;
};

export const getWorkflowSecretReferenceModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowSecretReferenceAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowSecretReferenceAttributes>>(
    sequelize,
    'WorkflowSecretReference',
    'base_workflow_secret_references',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      name: { type: DataTypes.STRING(1000), allowNull: false, field: 'name' },
      label: { type: DataTypes.STRING(1000), allowNull: false, field: 'label' },
      description: { type: DataTypes.TEXT, allowNull: true, field: 'description' },
      encryptedValueJson: { type: DataTypes.TEXT, allowNull: true, field: 'encrypted_value_json' },
      createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
      createdBy: { type: DataTypes.BIGINT, allowNull: true, field: 'created_by' },
      updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
      updatedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by' },
    },
  );

export type WorkflowBranchTokenAttributes = {
  id: string;
  workflowInstanceId: string;
  splitNodeKey: string;
  joinNodeKey: string;
  branchEdgeKey: string;
  status: string;
  stateVersion: number;
  createdAt: Date;
  terminalAt: Date | null;
};

export const getWorkflowBranchTokenModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowBranchTokenAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowBranchTokenAttributes>>(
    sequelize,
    'WorkflowBranchToken',
    'base_workflow_branch_tokens',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      workflowInstanceId: { type: DataTypes.BIGINT, allowNull: false, field: 'workflow_instance_id' },
      splitNodeKey: { type: DataTypes.STRING(1000), allowNull: false, field: 'split_node_key' },
      joinNodeKey: { type: DataTypes.STRING(1000), allowNull: false, field: 'join_node_key' },
      branchEdgeKey: { type: DataTypes.STRING(1000), allowNull: false, field: 'branch_edge_key' },
      status: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'ACTIVE' },
      stateVersion: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'state_version' },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
      terminalAt: { type: DataTypes.DATE, allowNull: true, field: 'terminal_at' },
    },
  );

export type WorkflowJoinArrivalAttributes = {
  id: string;
  workflowInstanceId: string;
  joinNodeInstanceId: string;
  branchTokenId: string;
  arrivedAt: Date;
};

export const getWorkflowJoinArrivalModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowJoinArrivalAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowJoinArrivalAttributes>>(
    sequelize,
    'WorkflowJoinArrival',
    'base_workflow_join_arrivals',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      workflowInstanceId: { type: DataTypes.BIGINT, allowNull: false, field: 'workflow_instance_id' },
      joinNodeInstanceId: { type: DataTypes.BIGINT, allowNull: false, field: 'join_node_instance_id' },
      branchTokenId: { type: DataTypes.BIGINT, allowNull: false, field: 'branch_token_id' },
      arrivedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'arrived_at' },
    },
  );

export type WorkflowVectorDocumentAttributes = {
  id: string;
  collection: string;
  documentKey: string;
  text: string;
  embeddingJson: string;
  metadataJson: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export const getWorkflowVectorDocumentModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<WorkflowVectorDocumentAttributes>> =>
  defineControlPlaneTableModel<Row<WorkflowVectorDocumentAttributes>>(
    sequelize,
    'WorkflowVectorDocument',
    'base_workflow_vector_documents',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true, allowNull: false },
      collection: { type: DataTypes.STRING(1000), allowNull: false },
      documentKey: { type: DataTypes.STRING(1000), allowNull: false, field: 'document_key' },
      text: { type: DataTypes.TEXT, allowNull: false },
      embeddingJson: { type: DataTypes.TEXT, allowNull: false, field: 'embedding_json' },
      metadataJson: { type: DataTypes.TEXT, allowNull: true, field: 'metadata_json' },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'updated_at' },
    },
  );
