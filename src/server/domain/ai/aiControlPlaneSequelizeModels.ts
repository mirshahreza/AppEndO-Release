import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';

/**
 * AI control-plane tables. Listed in CONTROL_PLANE_TABLE_MODELS (init creates missing tables); never synced.
 */

export type AiChatSessionAttributes = {
  id: string;
  userId: string;
  title: string;
  modelId: string | null;
  messagesJson: string;
  messageCount: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  agentCapabilityScopeJson: string | null;
  contextHistorySummary: string | null;
  deletedAt: Date | null;
  createdAt: Date | null;
  createdBy: string | null;
  updatedAt: Date | null;
  updatedBy: string | null;
};

export type AiAgentTraceAttributes = {
  id: string;
  sessionId: string | null;
  userId: string;
  iteration: number;
  modelId: string | null;
  mode: string;
  policyAction: string | null;
  toolName: string | null;
  argsHash: string | null;
  durationMs: number | null;
  tokensEstimate: number | null;
  ok: boolean | null;
  error: string | null;
  summary: string | null;
  createdAt: Date | null;
};

export type AiAgentApplySnapshotAttributes = {
  id: string;
  sessionId: string | null;
  userId: string;
  proposalId: string;
  changeSetsJson: string;
  snapshotsJson: string;
  summary: string | null;
  appliedAt: Date | null;
  rolledBackAt: Date | null;
};

/** #31 — one EndO agent run; its stream events are record events (`subject_kind` base_ai_agent_runs). */
export type AiAgentRunAttributes = {
  id: string;
  runKey: string;
  userId: string;
  chatSessionId: string | null;
  trigger: string;
  status: string;
  error: string | null;
  cancelRequestedAt: Date | null;
  heartbeatAt: Date | null;
  startedAt: Date | null;
  endedAt: Date | null;
  /** #31 — JSON a run waiting for approval needs to go on; null otherwise. */
  resumeState: string | null;
  /** #242 — the agent that answered, and the last skill it loaded. */
  agentKey: string | null;
  agentVersion: number | null;
  skillId: string | null;
};

export type RoleMcpGrantAttributes = {
  id: string;
  roleName: string;
  resourceKind: string;
  resourceId: string;
  createdAt: Date | null;
  createdBy: string | null;
  updatedAt: Date | null;
  updatedBy: string | null;
};

type Row<T extends object> = Model<T, Partial<T>> & T;

export const getAiChatSessionModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<AiChatSessionAttributes>> =>
  defineControlPlaneTableModel<Row<AiChatSessionAttributes>>(sequelize, 'BaseAiChatSession', 'base_ai_chat_sessions', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    userId: { type: DataTypes.BIGINT, allowNull: false, field: 'user_id' },
    title: { type: DataTypes.STRING(1000), allowNull: false },
    modelId: { type: DataTypes.STRING(1000), allowNull: true, field: 'model_id' },
    messagesJson: { type: DataTypes.TEXT, allowNull: false, defaultValue: '[]', field: 'messages_json' },
    messageCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'message_count' },
    totalInputTokens: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'total_input_tokens' },
    totalOutputTokens: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'total_output_tokens' },
    agentCapabilityScopeJson: { type: DataTypes.TEXT, allowNull: true, field: 'agent_capability_scope_json' },
    contextHistorySummary: { type: DataTypes.TEXT, allowNull: true, field: 'context_history_summary' },
    deletedAt: { type: DataTypes.DATE, allowNull: true, field: 'deleted_at' },
    createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
    createdBy: { type: DataTypes.BIGINT, allowNull: true, field: 'created_by' },
    updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
    updatedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by' },
  });

export const getAiAgentTraceModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<AiAgentTraceAttributes>> =>
  defineControlPlaneTableModel<Row<AiAgentTraceAttributes>>(sequelize, 'BaseAiAgentTrace', 'base_ai_agent_traces', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    sessionId: { type: DataTypes.BIGINT, allowNull: true, field: 'session_id' },
    userId: { type: DataTypes.BIGINT, allowNull: false, field: 'user_id' },
    iteration: { type: DataTypes.INTEGER, allowNull: false },
    modelId: { type: DataTypes.STRING(1000), allowNull: true, field: 'model_id' },
    mode: { type: DataTypes.STRING(1000), allowNull: false },
    policyAction: { type: DataTypes.STRING(1000), allowNull: true, field: 'policy_action' },
    toolName: { type: DataTypes.STRING(1000), allowNull: true, field: 'tool_name' },
    argsHash: { type: DataTypes.STRING(1000), allowNull: true, field: 'args_hash' },
    durationMs: { type: DataTypes.INTEGER, allowNull: true, field: 'duration_ms' },
    tokensEstimate: { type: DataTypes.INTEGER, allowNull: true, field: 'tokens_estimate' },
    ok: { type: DataTypes.BOOLEAN, allowNull: true },
    error: { type: DataTypes.TEXT, allowNull: true },
    summary: { type: DataTypes.TEXT, allowNull: true },
    createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
  });

export const getAiAgentApplySnapshotModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<AiAgentApplySnapshotAttributes>> =>
  defineControlPlaneTableModel<Row<AiAgentApplySnapshotAttributes>>(
    sequelize,
    'BaseAiAgentApplySnapshot',
    'base_ai_agent_apply_snapshots',
    {
      id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
      sessionId: { type: DataTypes.BIGINT, allowNull: true, field: 'session_id' },
      userId: { type: DataTypes.BIGINT, allowNull: false, field: 'user_id' },
      proposalId: { type: DataTypes.STRING(1000), allowNull: false, field: 'proposal_id' },
      changeSetsJson: { type: DataTypes.TEXT, allowNull: false, field: 'change_sets_json' },
      snapshotsJson: { type: DataTypes.TEXT, allowNull: false, field: 'snapshots_json' },
      summary: { type: DataTypes.TEXT, allowNull: true },
      appliedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'applied_at' },
      rolledBackAt: { type: DataTypes.DATE, allowNull: true, field: 'rolled_back_at' },
    },
  );

export const getRoleMcpGrantModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<RoleMcpGrantAttributes>> =>
  defineControlPlaneTableModel<Row<RoleMcpGrantAttributes>>(sequelize, 'BaseRoleMcpGrant', 'base_role_mcp_grants', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    roleName: { type: DataTypes.STRING(1000), allowNull: false, field: 'role_name' },
    resourceKind: { type: DataTypes.STRING(1000), allowNull: false, field: 'resource_kind' },
    resourceId: { type: DataTypes.STRING(1000), allowNull: false, field: 'resource_id' },
    createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
    createdBy: { type: DataTypes.BIGINT, allowNull: true, field: 'created_by' },
    updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
    updatedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by' },
  });

export const getAiAgentRunModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<AiAgentRunAttributes>> =>
  defineControlPlaneTableModel<Row<AiAgentRunAttributes>>(sequelize, 'BaseAiAgentRun', 'base_ai_agent_runs', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    runKey: { type: DataTypes.STRING(64), allowNull: false, field: 'run_key' },
    userId: { type: DataTypes.BIGINT, allowNull: false, field: 'user_id' },
    chatSessionId: { type: DataTypes.BIGINT, allowNull: true, field: 'chat_session_id' },
    trigger: { type: DataTypes.STRING(32), allowNull: false },
    status: { type: DataTypes.STRING(32), allowNull: false },
    error: { type: DataTypes.TEXT, allowNull: true },
    cancelRequestedAt: { type: DataTypes.DATE, allowNull: true, field: 'cancel_requested_at' },
    heartbeatAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'heartbeat_at' },
    startedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'started_at' },
    endedAt: { type: DataTypes.DATE, allowNull: true, field: 'ended_at' },
    resumeState: { type: DataTypes.TEXT, allowNull: true, field: 'resume_state' },
    agentKey: { type: DataTypes.STRING(200), allowNull: true, field: 'agent_key' },
    agentVersion: { type: DataTypes.INTEGER, allowNull: true, field: 'agent_version' },
    skillId: { type: DataTypes.STRING(200), allowNull: true, field: 'skill_id' },
  });
