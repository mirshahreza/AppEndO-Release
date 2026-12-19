import { QueryTypes } from 'sequelize';
import { getControlPlaneSequelize } from '../../server/db/controlPlaneSequelize';
import { getHotAppLogModel, getHotAuthAuditModel } from '../../server/domain/retention/archiveSequelizeModels';
import type { AuthAuditQueueEntry } from './authAuditRecordDbMapper';
import type { LogRecord } from './Logger';
import { mapLogRecordToRowValues } from './logRecordDbMapper';

const mapLogRecordToRow = (entry: LogRecord) => {
  const [
    actor,
    callSuccess,
    failureReason,
    durationMs,
    level,
    context,
    message,
    messageSize,
    hasMeta,
    metaJson,
    metaSize,
    createdAt,
  ] = mapLogRecordToRowValues(entry);

  return {
    actor,
    callSuccess,
    failureReason,
    durationMs,
    level,
    context,
    message,
    messageSize,
    hasMeta,
    metaJson,
    metaSize,
    createdAt: new Date(createdAt),
    updatedAt: new Date(createdAt),
  };
};

/** SQL Server: one round trip for the whole batch through OPENJSON. */
const INSERT_APP_LOG_BATCH_MSSQL = `INSERT INTO base_logs_app (
  actor, call_success, failure_reason, duration_ms, level, context, message,
  message_size, has_meta, meta_json, meta_size, created_at
)
SELECT actor, call_success, failure_reason, duration_ms, level, context, message,
  message_size, has_meta, meta_json, meta_size, TRY_CONVERT(datetime2, created_at)
FROM OPENJSON(:payload)
WITH (
  actor nvarchar(4000) '$.actor',
  call_success int '$.callSuccess',
  failure_reason nvarchar(max) '$.failureReason',
  duration_ms int '$.durationMs',
  level nvarchar(32) '$.level',
  context nvarchar(4000) '$.context',
  message nvarchar(max) '$.message',
  message_size int '$.messageSize',
  has_meta int '$.hasMeta',
  meta_json nvarchar(max) '$.metaJson',
  meta_size int '$.metaSize',
  created_at nvarchar(40) '$.createdAt'
)`;

export const insertAppLogBatchControlPlane = async (batch: LogRecord[]): Promise<void> => {
  if (batch.length === 0) return;
  const sequelize = getControlPlaneSequelize();
  const rows = batch.map(mapLogRecordToRow);
  if (sequelize.getDialect() === 'mssql') {
    await sequelize.query(INSERT_APP_LOG_BATCH_MSSQL, {
      replacements: { payload: JSON.stringify(rows) },
      type: QueryTypes.INSERT,
    });
    return;
  }
  await getHotAppLogModel(sequelize).bulkCreate(rows);
};

export const insertAuthAuditBatchControlPlane = async (batch: AuthAuditQueueEntry[]): Promise<void> => {
  if (batch.length === 0) return;
  await getHotAuthAuditModel(getControlPlaneSequelize()).bulkCreate(
    batch.map((entry) => ({
      userId: entry.userId != null ? (String(entry.userId) as unknown as number) : null,
      email: entry.email,
      eventType: entry.eventType,
      success: entry.success ? 1 : 0,
      reason: entry.reason,
      ipAddress: entry.ipAddress,
      userAgent: entry.userAgent,
      metadataJson: entry.metadataJson,
      createdAt: new Date(),
      updatedAt: new Date(),
    })),
  );
};
