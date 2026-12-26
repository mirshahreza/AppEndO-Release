import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';

/** `base_jobs`. Listed in CONTROL_PLANE_TABLE_MODELS; never synced. */
export type JobAttributes = {
  id: string;
  jobType: string;
  status: string;
  progress: number;
  progressMessage: string | null;
  payloadJson: string | null;
  /** The payload fields the jobs list shows (`slimJobListPayloadJson`); null on jobs an older version wrote. */
  listPayloadJson: string | null;
  resultJson: string | null;
  errorMessage: string | null;
  cancelRequested: number;
  attemptCount: number;
  maxAttempts: number;
  queuedAt: Date | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date | null;
  createdBy: string | null;
  updatedAt: Date | null;
  updatedBy: string | null;
  /** The scheduled task the job ran for; set on manual runs and retries of the task too. */
  scheduledTaskId: string | null;
  /** The cron slot the scheduler enqueued the job for; unique per task. */
  cronSlot: string | null;
};

type JobRow = Model<JobAttributes, Partial<JobAttributes>> & JobAttributes;

export const getJobModel = (sequelize: Sequelize = getControlPlaneSequelize()): ModelStatic<JobRow> =>
  defineControlPlaneTableModel<JobRow>(sequelize, 'BaseJob', 'base_jobs', {
    id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
    jobType: { type: DataTypes.STRING(1000), allowNull: false, field: 'job_type' },
    status: { type: DataTypes.STRING(1000), allowNull: false, defaultValue: 'pending' },
    progress: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    progressMessage: { type: DataTypes.TEXT, allowNull: true, field: 'progress_message' },
    payloadJson: { type: DataTypes.TEXT, allowNull: true, field: 'payload_json' },
    listPayloadJson: { type: DataTypes.TEXT, allowNull: true, field: 'list_payload_json' },
    resultJson: { type: DataTypes.TEXT, allowNull: true, field: 'result_json' },
    errorMessage: { type: DataTypes.TEXT, allowNull: true, field: 'error_message' },
    cancelRequested: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'cancel_requested' },
    attemptCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, field: 'attempt_count' },
    maxAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 3, field: 'max_attempts' },
    queuedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'queued_at' },
    startedAt: { type: DataTypes.DATE, allowNull: true, field: 'started_at' },
    finishedAt: { type: DataTypes.DATE, allowNull: true, field: 'finished_at' },
    createdAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'created_at' },
    createdBy: { type: DataTypes.BIGINT, allowNull: true, field: 'created_by' },
    updatedAt: { type: DataTypes.DATE, allowNull: true, defaultValue: DataTypes.NOW, field: 'updated_at' },
    updatedBy: { type: DataTypes.BIGINT, allowNull: true, field: 'updated_by' },
    scheduledTaskId: { type: DataTypes.STRING(64), allowNull: true, field: 'scheduled_task_id' },
    cronSlot: { type: DataTypes.STRING(32), allowNull: true, field: 'cron_slot' },
  });
