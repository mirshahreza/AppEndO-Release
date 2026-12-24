import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';

/**
 * #203 — what a user asked to happen later (`base_ai_scheduled_actions`) and its runs, one row per
 * due time or event (`base_ai_scheduled_runs`), changes/0033. `actionKey` and `runKey` are the ids
 * the outside sees; `audience` is JSON.
 */
export type ScheduledActionAttributes = {
  id: string;
  actionKey: string;
  ownerUserId: string;
  kind: string;
  title: string;
  instructions: string;
  triggerKind: string;
  cron: string | null;
  runAt: Date | null;
  eventType: string | null;
  timeZone: string;
  /** `jalali`, or null for Gregorian (changes/0039). */
  calendar: string | null;
  grantKey: string | null;
  skillId: string | null;
  modelId: string | null;
  audience: string | null;
  status: string;
  statusReason: string | null;
  nextRunAt: Date | null;
  lastRunAt: Date | null;
  failureStreak: number;
  createdAt: Date;
  updatedAt: Date;
};

export type ScheduledRunAttributes = {
  id: string;
  runKey: string;
  actionId: string;
  slotKey: string;
  dueAt: Date;
  isLate: boolean;
  eventText: string | null;
  status: string;
  reason: string | null;
  attempt: number;
  notBefore: Date;
  jobId: string | null;
  agentRunId: string | null;
  resultText: string | null;
  error: string | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

type Row<T extends object> = Model<T, Partial<T>> & T;

export const getScheduledActionModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<ScheduledActionAttributes>> =>
  defineControlPlaneTableModel<Row<ScheduledActionAttributes>>(sequelize, 'BaseAiScheduledAction', 'base_ai_scheduled_actions', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    actionKey: { type: DataTypes.STRING(36), allowNull: false, field: 'action_key' },
    ownerUserId: { type: DataTypes.BIGINT, allowNull: false, field: 'owner_user_id' },
    kind: { type: DataTypes.STRING(16), allowNull: false },
    title: { type: DataTypes.STRING(200), allowNull: false },
    instructions: { type: DataTypes.TEXT, allowNull: false },
    triggerKind: { type: DataTypes.STRING(16), allowNull: false, field: 'trigger_kind' },
    cron: { type: DataTypes.STRING(120), allowNull: true },
    runAt: { type: DataTypes.DATE, allowNull: true, field: 'run_at' },
    eventType: { type: DataTypes.STRING(200), allowNull: true, field: 'event_type' },
    timeZone: { type: DataTypes.STRING(64), allowNull: false, field: 'time_zone' },
    grantKey: { type: DataTypes.STRING(36), allowNull: true, field: 'grant_key' },
    skillId: { type: DataTypes.STRING(200), allowNull: true, field: 'skill_id' },
    modelId: { type: DataTypes.STRING(200), allowNull: true, field: 'model_id' },
    audience: { type: DataTypes.STRING(1000), allowNull: true },
    status: { type: DataTypes.STRING(16), allowNull: false },
    statusReason: { type: DataTypes.STRING(64), allowNull: true, field: 'status_reason' },
    nextRunAt: { type: DataTypes.DATE, allowNull: true, field: 'next_run_at' },
    lastRunAt: { type: DataTypes.DATE, allowNull: true, field: 'last_run_at' },
    failureStreak: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'failure_streak' },
    createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
    updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'updated_at' },
    calendar: { type: DataTypes.STRING(16), allowNull: true },
  });

export const getScheduledRunModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<ScheduledRunAttributes>> =>
  defineControlPlaneTableModel<Row<ScheduledRunAttributes>>(sequelize, 'BaseAiScheduledRun', 'base_ai_scheduled_runs', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    runKey: { type: DataTypes.STRING(36), allowNull: false, field: 'run_key' },
    actionId: { type: DataTypes.BIGINT, allowNull: false, field: 'action_id' },
    slotKey: { type: DataTypes.STRING(200), allowNull: false, field: 'slot_key' },
    dueAt: { type: DataTypes.DATE, allowNull: false, field: 'due_at' },
    isLate: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, field: 'is_late' },
    eventText: { type: DataTypes.TEXT, allowNull: true, field: 'event_text' },
    status: { type: DataTypes.STRING(24), allowNull: false },
    reason: { type: DataTypes.STRING(64), allowNull: true },
    attempt: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    notBefore: { type: DataTypes.DATE, allowNull: false, field: 'not_before' },
    jobId: { type: DataTypes.BIGINT, allowNull: true, field: 'job_id' },
    agentRunId: { type: DataTypes.STRING(36), allowNull: true, field: 'agent_run_id' },
    resultText: { type: DataTypes.TEXT, allowNull: true, field: 'result_text' },
    error: { type: DataTypes.STRING(1000), allowNull: true },
    startedAt: { type: DataTypes.DATE, allowNull: true, field: 'started_at' },
    finishedAt: { type: DataTypes.DATE, allowNull: true, field: 'finished_at' },
    createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'created_at' },
    updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW, field: 'updated_at' },
  });
