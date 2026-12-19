import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { fromDbDate, fromDbId, toDbBigint } from '../../db/controlPlaneDbValues';
import { getHotAuthAuditModel } from '../retention/archiveSequelizeModels';
type AuthAuditRow = {
  id: number;
  user_id: number;
  email: string | null;
  event_type: string;
  success: number;
  reason: string | null;
  ip_address: string | null;
  user_agent: string | null;
  metadata_json: string | null;
  created_at: Date | null;
};

type AuthAuditSource = {
  id: unknown;
  userId: unknown;
  email: string | null;
  eventType: string;
  success: unknown;
  reason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  metadataJson: string | null;
  createdAt: unknown;
};

const mapAuditRow = (row: AuthAuditSource): AuthAuditRow => ({
  id: fromDbId(row.id),
  user_id: row.userId !== null && row.userId !== undefined ? fromDbId(row.userId) : 0,
  email: row.email,
  event_type: row.eventType,
  success: Number(row.success),
  reason: row.reason,
  ip_address: row.ipAddress,
  user_agent: row.userAgent,
  metadata_json: row.metadataJson,
  created_at: fromDbDate(row.createdAt),
});

const authAudit = () => getHotAuthAuditModel(getControlPlaneSequelize());

export const listAuthAuditLogsForUser = async (userId: number, limit: number) => {
  const rows = await authAudit().findAll({
    where: { userId: toDbBigint(userId) },
    order: [['id', 'DESC']],
    limit,
    raw: true,
  });
  return rows.map(mapAuditRow);
};

export const listAuthAuditLogs = async (limit: number, userId: number | null) => {
  const rows = await authAudit().findAll({
    ...(userId !== null ? { where: { userId: toDbBigint(userId) } } : {}),
    order: [['id', 'DESC']],
    limit,
    raw: true,
  });
  return rows.map(mapAuditRow);
};
