import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';

/**
 * #203 — agent steps of workflows (`base_ai_workflow_steps`, changes/0034). `stepKey` is the id the
 * outside sees; `invocationId` is the engine's logical invocation, one per step occurrence; `spec`
 * is JSON: what the step was asked to do and with which operations.
 */
export type WorkflowAgentStepAttributes = {
  id: string;
  stepKey: string;
  invocationId: string;
  ownerUserId: string;
  workflowInstanceId: string;
  nodeInstanceId: string;
  workflowName: string;
  title: string;
  spec: string;
  subjectId: string;
  grantKey: string | null;
  status: string;
  reason: string | null;
  attempt: number;
  isDelivered: boolean;
  notBefore: Date;
  jobId: string | null;
  agentRunId: string | null;
  resultText: string | null;
  outcome: string | null;
  error: string | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

type Row = Model<WorkflowAgentStepAttributes, Partial<WorkflowAgentStepAttributes>> & WorkflowAgentStepAttributes;

export const getWorkflowAgentStepModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row> =>
  defineControlPlaneTableModel<Row>(sequelize, 'BaseAiWorkflowStep', 'base_ai_workflow_steps', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    stepKey: { type: DataTypes.STRING(36), allowNull: false, field: 'step_key' },
    invocationId: { type: DataTypes.STRING(64), allowNull: false, field: 'invocation_id' },
    ownerUserId: { type: DataTypes.BIGINT, allowNull: false, field: 'owner_user_id' },
    workflowInstanceId: { type: DataTypes.BIGINT, allowNull: false, field: 'workflow_instance_id' },
    nodeInstanceId: { type: DataTypes.BIGINT, allowNull: false, field: 'node_instance_id' },
    workflowName: { type: DataTypes.STRING(200), allowNull: false, field: 'workflow_name' },
    title: { type: DataTypes.STRING(200), allowNull: false },
    spec: { type: DataTypes.TEXT, allowNull: false },
    subjectId: { type: DataTypes.STRING(128), allowNull: false, field: 'subject_id' },
    grantKey: { type: DataTypes.STRING(36), allowNull: true, field: 'grant_key' },
    status: { type: DataTypes.STRING(24), allowNull: false },
    reason: { type: DataTypes.STRING(64), allowNull: true },
    attempt: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    isDelivered: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, field: 'is_delivered' },
    notBefore: { type: DataTypes.DATE, allowNull: false, field: 'not_before' },
    jobId: { type: DataTypes.BIGINT, allowNull: true, field: 'job_id' },
    agentRunId: { type: DataTypes.STRING(36), allowNull: true, field: 'agent_run_id' },
    resultText: { type: DataTypes.TEXT, allowNull: true, field: 'result_text' },
    outcome: { type: DataTypes.STRING(64), allowNull: true },
    error: { type: DataTypes.STRING(1000), allowNull: true },
    startedAt: { type: DataTypes.DATE, allowNull: true, field: 'started_at' },
    finishedAt: { type: DataTypes.DATE, allowNull: true, field: 'finished_at' },
    createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
    updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'updated_at' },
  });
