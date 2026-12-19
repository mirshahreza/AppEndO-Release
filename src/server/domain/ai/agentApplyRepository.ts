import { Op } from 'sequelize';
import { fromDbDate, fromDbId, fromDbIdOrNull, toDbBigint } from '../../db/controlPlaneDbValues';
import { getAiAgentApplySnapshotModel, type AiAgentApplySnapshotAttributes } from './aiControlPlaneSequelizeModels';

type AgentApplySnapshotRow = {
  id: number;
  session_id: number | null;
  user_id: number;
  proposal_id: string;
  change_sets_json: string;
  snapshots_json: string;
  summary: string | null;
  applied_at: string;
  rolled_back_at: string | null;
};

type InsertAgentApplySnapshotInput = {
  sessionId?: number;
  userId: number;
  proposalId: string;
  changeSetsJson: string;
  snapshotsJson: string;
  summary?: string;
};

const toIsoString = (value: unknown): string => fromDbDate(value)?.toISOString() ?? '';

const mapApplyRow = (row: AiAgentApplySnapshotAttributes): AgentApplySnapshotRow => ({
  id: fromDbId(row.id),
  session_id: fromDbIdOrNull(row.sessionId),
  user_id: fromDbId(row.userId),
  proposal_id: row.proposalId,
  change_sets_json: row.changeSetsJson,
  snapshots_json: row.snapshotsJson,
  summary: row.summary,
  applied_at: toIsoString(row.appliedAt),
  rolled_back_at: row.rolledBackAt ? toIsoString(row.rolledBackAt) : null,
});

export const insertAgentApplySnapshot = async (
  input: InsertAgentApplySnapshotInput,
): Promise<number> => {
  const row = await getAiAgentApplySnapshotModel().create({
    sessionId: input.sessionId !== undefined ? toDbBigint(input.sessionId) : null,
    userId: toDbBigint(input.userId),
    proposalId: input.proposalId,
    changeSetsJson: input.changeSetsJson,
    snapshotsJson: input.snapshotsJson,
    summary: input.summary ?? null,
  });

  return fromDbId(row.get('id'));
};

export const getLatestAgentApplySnapshot = async (
  sessionId: number | undefined,
  userId: number,
): Promise<AgentApplySnapshotRow | null> => {
  const row = await getAiAgentApplySnapshotModel().findOne({
    where: {
      userId: toDbBigint(userId),
      rolledBackAt: null,
      ...(sessionId !== undefined ? { sessionId: toDbBigint(sessionId) } : {}),
    },
    order: [['appliedAt', 'DESC']],
    raw: true,
  });

  return row ? mapApplyRow(row) : null;
};

export const getAgentApplySnapshotById = async (
  applyId: number,
  userId: number,
): Promise<AgentApplySnapshotRow | null> => {
  const row = await getAiAgentApplySnapshotModel().findOne({
    where: {
      id: toDbBigint(applyId),
      userId: toDbBigint(userId),
    },
    raw: true,
  });
  return row ? mapApplyRow(row) : null;
};

export const updateAgentApplySnapshotsJson = async (
  applyId: number,
  userId: number,
  snapshotsJson: string,
): Promise<boolean> => {
  const [count] = await getAiAgentApplySnapshotModel().update(
    { snapshotsJson },
    {
      where: {
        id: toDbBigint(applyId),
        userId: toDbBigint(userId),
        rolledBackAt: { [Op.is]: null },
      },
    },
  );

  return count > 0;
};

export const markAgentApplySnapshotRolledBack = async (
  applyId: number,
  userId: number,
): Promise<boolean> => {
  const [count] = await getAiAgentApplySnapshotModel().update(
    { rolledBackAt: new Date() },
    {
      where: {
        id: toDbBigint(applyId),
        userId: toDbBigint(userId),
        rolledBackAt: { [Op.is]: null },
      },
    },
  );

  if (count === 0) return false;
  const row = await getAgentApplySnapshotById(applyId, userId);
  return Boolean(row?.rolled_back_at);
};

const listRecentAgentApplySnapshots = async (
  userId: number,
  sessionId?: number,
  limit = 5,
): Promise<AgentApplySnapshotRow[]> => {
  const rows = await getAiAgentApplySnapshotModel().findAll({
    where: {
      userId: toDbBigint(userId),
      ...(sessionId !== undefined ? { sessionId: toDbBigint(sessionId) } : {}),
    },
    order: [['appliedAt', 'DESC']],
    limit,
    raw: true,
  });
  return rows.map(mapApplyRow);
};
