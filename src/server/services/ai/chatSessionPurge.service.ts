import { Op, type Sequelize } from 'sequelize';
import { parseStoredMessagesJson } from '../../../shared/api/contracts/ai/chatHistoryValidators';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import {
  getAiAgentApplySnapshotModel,
  getAiAgentRunModel,
  getAiAgentTraceModel,
  getAiChatSessionModel,
} from '../../domain/ai/aiControlPlaneSequelizeModels';
import { getStoredFileModel } from '../../domain/files/storedFileSequelizeModels';
import type { StoredFileRecord } from '../../domain/files/storedFileRepository';
import { getRecordEventHoldModel, getRecordEventModel } from '../../domain/record-events/recordEventSequelizeModels';
import { AGENT_RUN_SUBJECT_KIND, isAgentRunActive } from './agentRuns';

/**
 * #31 decision 27 — the one way a chat is deleted: by its user (one or all), by an admin, and by
 * the retention sweep. Deleting a chat deletes everything that holds its content:
 *
 * - the session row (`base_ai_chat_sessions`: messages, title, history summary);
 * - its agent runs (`base_ai_agent_runs`, with `resume_state`) and their stream events
 *   (`base_record_events`, subject `base_ai_agent_runs`; a subject under a record-event hold keeps
 *   its events);
 * - the approval records of those runs (Workflow Engine instances and work items, which hold the
 *   tool's subject and details);
 * - its agent traces (`base_ai_agent_traces`: tool names, summaries, errors) and apply snapshots
 *   (`base_ai_agent_apply_snapshots`: change sets and file snapshots);
 * - the files its messages attached (`base_files`, purpose `chat`, and their bytes) unless another
 *   chat of the same user still refers to them.
 *
 * A chat with a run that is still going or waiting for approval is not deleted. The user's
 * assistant memory is separate and stays.
 */

export type ChatPurgeDeps = {
  sequelize?: Sequelize;
  /** Deletes the approval records of these runs; returns how many. */
  deleteApprovalRecords?: (runKeys: readonly string[]) => Promise<number>;
  /** Deletes these stored files (rows and bytes); returns how many rows. */
  deleteFiles?: (records: readonly StoredFileRecord[]) => Promise<number>;
  now?: Date;
};

export type ChatPurgeResult = {
  /** Session ids deleted. */
  deleted: number[];
  /** Session ids left because a run in them is still going or waiting for approval. */
  skippedActive: number[];
};

let testDeps: ChatPurgeDeps | null = null;

/** Tests only: an in-memory database and stand-ins for the approval and file deletes. */
export const configureChatSessionPurgeForTests = (deps: ChatPurgeDeps | null): void => {
  testDeps = deps;
};

const resolveDeps = (deps?: ChatPurgeDeps) => {
  const merged = { ...testDeps, ...deps };
  return {
    sequelize: merged.sequelize ?? getControlPlaneSequelize(),
    deleteApprovalRecords: merged.deleteApprovalRecords ?? (async (runKeys: readonly string[]) => {
      const { deleteEndoApprovalRecordsForRuns } = await import('./endoApprovalRecords');
      return deleteEndoApprovalRecordsForRuns(runKeys);
    }),
    deleteFiles: merged.deleteFiles ?? (async (records: readonly StoredFileRecord[]) => {
      const { deleteStoredFiles } = await import('../files/fileStore.service');
      return deleteStoredFiles(records);
    }),
    now: merged.now ?? new Date(),
  };
};

const fileKeysOf = (messagesJson: string | null): string[] => [
  ...new Set(parseStoredMessagesJson(messagesJson).flatMap((message) => (
    (message.attachments ?? []).map((attachment) => attachment.fileId)
  ))),
];

/** Files of `userId`'s chat attachments that no chat outside `purgedIds` refers to. */
const filesOnlyInPurgedChats = async (
  db: Sequelize,
  userId: string,
  fileKeys: readonly string[],
  purgedIds: readonly string[],
): Promise<StoredFileRecord[]> => {
  if (fileKeys.length === 0) return [];
  const rows = await getStoredFileModel(db).findAll({
    where: { fileKey: { [Op.in]: [...fileKeys] }, ownerUserId: userId, purpose: 'chat' },
    raw: true,
  });
  const result: StoredFileRecord[] = [];
  for (const row of rows) {
    // eslint-disable-next-line no-await-in-loop
    const stillUsed = await getAiChatSessionModel(db).count({
      where: {
        userId,
        id: { [Op.notIn]: [...purgedIds] },
        messagesJson: { [Op.like]: `%${row.fileKey}%` },
      },
    });
    if (stillUsed > 0) continue;
    result.push({
      fileKey: row.fileKey,
      ownerUserId: Number(row.ownerUserId),
      purpose: row.purpose,
      name: row.name,
      mimeType: row.mimeType,
      sizeBytes: Number(row.sizeBytes),
      sha256: row.sha256,
      storageKey: row.storageKey,
      createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
    });
  }
  return result;
};

/**
 * Deletes these chat sessions and everything that holds their content. `ownerUserId` limits the
 * delete to that user's chats (a user's own delete); without it any chat is deleted (admin,
 * retention).
 */
export const purgeChatSessions = async (
  sessionIds: readonly number[],
  options: { ownerUserId?: number } = {},
  deps?: ChatPurgeDeps,
): Promise<ChatPurgeResult> => {
  const { sequelize: db, deleteApprovalRecords, deleteFiles, now } = resolveDeps(deps);
  const ids = [...new Set(sessionIds.filter((id) => Number.isInteger(id) && id > 0).map(String))];
  if (ids.length === 0) return { deleted: [], skippedActive: [] };

  const sessions = await getAiChatSessionModel(db).findAll({
    attributes: ['id', 'userId', 'messagesJson'],
    where: {
      id: { [Op.in]: ids },
      ...(options.ownerUserId !== undefined ? { userId: String(options.ownerUserId) } : {}),
    },
    raw: true,
  });
  if (sessions.length === 0) return { deleted: [], skippedActive: [] };

  const runs = await getAiAgentRunModel(db).findAll({
    attributes: ['runKey', 'chatSessionId', 'status', 'heartbeatAt'],
    where: { chatSessionId: { [Op.in]: sessions.map((session) => String(session.id)) } },
    raw: true,
  });
  const activeSessionIds = new Set(runs
    .filter((run) => isAgentRunActive(run, now))
    .map((run) => String(run.chatSessionId)));
  const purge = sessions.filter((session) => !activeSessionIds.has(String(session.id)));
  const skippedActive = sessions
    .filter((session) => activeSessionIds.has(String(session.id)))
    .map((session) => Number(session.id));
  if (purge.length === 0) return { deleted: [], skippedActive };

  const purgeIds = purge.map((session) => String(session.id));
  const purgeIdSet = new Set(purgeIds);
  const runKeys = runs
    .filter((run) => purgeIdSet.has(String(run.chatSessionId)))
    .map((run) => run.runKey);

  // Approval records live in the Workflow Engine tables; they go first so none points at a run
  // that is gone.
  if (runKeys.length > 0) {
    await deleteApprovalRecords(runKeys);
  }

  // Files are checked before the sessions go, while other chats can still be read.
  const filesByOwner = new Map<string, Set<string>>();
  for (const session of purge) {
    const keys = filesByOwner.get(String(session.userId)) ?? new Set<string>();
    fileKeysOf(session.messagesJson).forEach((key) => keys.add(key));
    filesByOwner.set(String(session.userId), keys);
  }
  const files: StoredFileRecord[] = [];
  for (const [userId, keys] of filesByOwner) {
    // eslint-disable-next-line no-await-in-loop
    files.push(...await filesOnlyInPurgedChats(db, userId, [...keys], purgeIds));
  }

  await db.transaction(async (transaction) => {
    if (runKeys.length > 0) {
      const held = await getRecordEventHoldModel(db).findAll({
        attributes: ['subjectId'],
        where: { subjectKind: AGENT_RUN_SUBJECT_KIND, subjectId: { [Op.in]: runKeys } },
        raw: true,
        transaction,
      });
      const heldIds = new Set(held.map((row) => row.subjectId));
      const eventSubjects = runKeys.filter((key) => !heldIds.has(key));
      if (eventSubjects.length > 0) {
        await getRecordEventModel(db).destroy({
          where: { subjectKind: AGENT_RUN_SUBJECT_KIND, subjectId: { [Op.in]: eventSubjects } },
          transaction,
        });
      }
      await getAiAgentRunModel(db).destroy({ where: { runKey: { [Op.in]: runKeys } }, transaction });
    }
    await getAiAgentTraceModel(db).destroy({ where: { sessionId: { [Op.in]: purgeIds } }, transaction });
    await getAiAgentApplySnapshotModel(db).destroy({ where: { sessionId: { [Op.in]: purgeIds } }, transaction });
    await getAiChatSessionModel(db).destroy({ where: { id: { [Op.in]: purgeIds } }, transaction });
  });

  if (files.length > 0) {
    await deleteFiles(files);
  }

  return { deleted: purge.map((session) => Number(session.id)), skippedActive };
};

/** A user's own chats (all of them), deleted the same way. */
export const purgeAllChatSessionsOfUser = async (
  userId: number,
  deps?: ChatPurgeDeps,
): Promise<ChatPurgeResult> => {
  const { sequelize: db } = resolveDeps(deps);
  const rows = await getAiChatSessionModel(db).findAll({
    attributes: ['id'],
    where: { userId: String(userId) },
    raw: true,
  });
  return purgeChatSessions(rows.map((row) => Number(row.id)), { ownerUserId: userId }, deps);
};

const RETENTION_BATCH = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

export type ChatRetentionResult = { deleted: number; skippedActive: number };

/**
 * #31 decision 27 — deletes chats whose last activity (`updated_at`) is older than `days`, and
 * chats their user deleted before deletes were complete (`deleted_at` set). `days` 0 keeps chats
 * forever (only the user-deleted ones go).
 */
export const runChatRetention = async (
  days: number,
  deps?: ChatPurgeDeps,
): Promise<ChatRetentionResult> => {
  const { sequelize: db, now } = resolveDeps(deps);
  const keepForever = !Number.isFinite(days) || days <= 0;
  const cutoff = new Date(now.getTime() - Math.floor(days) * DAY_MS);
  const result: ChatRetentionResult = { deleted: 0, skippedActive: 0 };
  const skipped = new Set<string>();
  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    const rows = await getAiChatSessionModel(db).findAll({
      attributes: ['id'],
      where: {
        ...(skipped.size > 0 ? { id: { [Op.notIn]: [...skipped] } } : {}),
        [Op.or]: [
          { deletedAt: { [Op.ne]: null } },
          ...(keepForever ? [] : [{ updatedAt: { [Op.lt]: cutoff } }]),
        ],
      },
      order: [['id', 'ASC']],
      limit: RETENTION_BATCH,
      raw: true,
    });
    if (rows.length === 0) break;
    // eslint-disable-next-line no-await-in-loop
    const batch = await purgeChatSessions(rows.map((row) => Number(row.id)), {}, deps);
    result.deleted += batch.deleted.length;
    result.skippedActive += batch.skippedActive.length;
    batch.skippedActive.forEach((id) => skipped.add(String(id)));
    if (batch.deleted.length === 0 && batch.skippedActive.length === 0) break;
  }
  return result;
};
