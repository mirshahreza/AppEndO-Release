import { ForeignKeyConstraintError, literal, Op, type Transaction } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { getAiAgentApplySnapshotModel, getAiAgentRunModel, getAiAgentTraceModel, getAiChatSessionModel } from '../../domain/ai/aiControlPlaneSequelizeModels';
import { getDocumentModel } from '../../domain/documents/documentSequelizeModels';
import type { StoredFileRecord } from '../../domain/files/storedFileRepository';
import { getStoredFileModel } from '../../domain/files/storedFileSequelizeModels';
import { getRecordEventModel } from '../../domain/record-events/recordEventSequelizeModels';
import { getHotAuthAuditModel } from '../../domain/retention/archiveSequelizeModels';
import { assertAnotherAdminRemains } from '../../domain/users/userRoleRepository';
import { getUserModel, getUserProfileModel, getUserRoleModel } from '../../domain/users/userSequelizeModels';
import { HttpError } from '../../errors/HttpError';
import { logger } from '../../../core/logging/Logger';
import { forgetSecondFactorKeyOf } from '../auth/totp.service';
import { AGENT_RUN_SUBJECT_KIND, isAgentRunActive, stopAgentRun } from '../ai/agentRuns';

/**
 * #203 — the one way a user is deleted, by an admin or by themself.
 *
 * - **Goes with the user:** their own documents, their files, their chats, and every run of the
 *   assistant for them with its steps (steps under a record-event hold stay). Tables that belong
 *   to a user (`ON DELETE CASCADE`) go by themselves.
 * - **Stays:** documents of the organization they added, now in the name of the built-in
 *   administrator, and the sign-in log, which keeps the email and loses the link.
 *
 * All rows change in one transaction, so a user who cannot be deleted has lost nothing. Bytes of
 * files and approval records go after it.
 */

const RUN_END_WAIT_MS = 5_000;
const BATCH = 200;

const activeRunKeys = async (userId: string): Promise<string[]> => {
  const rows = await getAiAgentRunModel(getControlPlaneSequelize()).findAll({
    attributes: ['runKey', 'status', 'heartbeatAt'],
    where: { userId, status: { [Op.in]: ['running', 'waiting_approval'] } },
    raw: true,
  });
  return rows.filter((row) => isAgentRunActive(row)).map((row) => row.runKey);
};

/** A run that still goes on would write steps of a user who is gone. */
const endActiveRuns = async (userId: string): Promise<void> => {
  let active = await activeRunKeys(userId);
  for (const runKey of active) {
    // eslint-disable-next-line no-await-in-loop
    await stopAgentRun(runKey, Number(userId));
  }
  const deadline = Date.now() + RUN_END_WAIT_MS;
  while (active.length > 0 && Date.now() < deadline) {
    // eslint-disable-next-line no-await-in-loop
    active = await activeRunKeys(userId);
    // eslint-disable-next-line no-await-in-loop
    if (active.length > 0) await new Promise((resolve) => { setTimeout(resolve, 200); });
  }
};

/** Documents of the organization belong to it, not to who added them. */
const handOverOrganizationDocuments = async (userId: string, transaction: Transaction): Promise<void> => {
  const db = getControlPlaneSequelize();
  const mine = { ownerUserId: userId, scope: 'organization' };
  const documents = await getDocumentModel(db).findAll({ attributes: ['fileKey'], where: mine, raw: true, transaction });
  if (documents.length === 0) return;
  const heir = await getUserModel(db).findOne({
    attributes: ['id'], where: { isBuiltin: true, id: { [Op.ne]: userId } }, order: [['id', 'ASC']], raw: true, transaction,
  });
  if (!heir) throw new HttpError(409, 'This user added documents of the organization, and there is no built-in administrator to keep them. Delete those documents first.');
  const ownerUserId = String(heir.id);
  await getStoredFileModel(db).update({ ownerUserId }, { where: { fileKey: { [Op.in]: documents.map((row) => row.fileKey) } }, transaction });
  await getDocumentModel(db).update({ ownerUserId }, { where: mine, transaction });
};

const deleteRows = async (userId: string): Promise<{ files: StoredFileRecord[]; runKeys: string[] }> => {
  const db = getControlPlaneSequelize();
  return db.transaction(async (transaction) => {
    if (await getUserRoleModel(db).count({ where: { userId, roleName: 'ADMIN' }, transaction }) > 0) {
      await assertAnotherAdminRemains(Number(userId), transaction);
    }
    await handOverOrganizationDocuments(userId, transaction);

    const ofUser = { where: { userId }, transaction };
    const ofOwner = { where: { ownerUserId: userId }, transaction };
    const files = await getStoredFileModel(db).findAll({ ...ofOwner, raw: true });
    await getDocumentModel(db).destroy(ofOwner);
    await getStoredFileModel(db).destroy(ofOwner);

    const runKeys = (await getAiAgentRunModel(db).findAll({ attributes: ['runKey'], ...ofUser, raw: true })).map((row) => row.runKey);
    if (runKeys.length > 0) {
      // Sub-selects, not lists: a user may have more runs than a statement takes parameters.
      await getRecordEventModel(db).destroy({
        where: {
          subjectKind: AGENT_RUN_SUBJECT_KIND,
          subjectId: {
            [Op.in]: literal(`(SELECT run_key FROM base_ai_agent_runs WHERE user_id = ${Number(userId)})`),
            [Op.notIn]: literal(`(SELECT subject_id FROM base_record_event_holds WHERE subject_kind = '${AGENT_RUN_SUBJECT_KIND}')`),
          },
        },
        transaction,
      });
    }
    await getAiAgentRunModel(db).destroy(ofUser);
    await getAiAgentTraceModel(db).destroy(ofUser);
    await getAiAgentApplySnapshotModel(db).destroy(ofUser);
    await getAiChatSessionModel(db).destroy(ofUser);

    await getHotAuthAuditModel(db).update({ userId: null }, ofUser);
    await getUserProfileModel(db).destroy(ofUser);
    await getUserModel(db).destroy({ where: { id: userId }, transaction });

    return {
      runKeys,
      files: files.map((row) => ({
        fileKey: row.fileKey,
        ownerUserId: Number(row.ownerUserId),
        purpose: row.purpose,
        name: row.name,
        mimeType: row.mimeType,
        sizeBytes: Number(row.sizeBytes),
        sha256: row.sha256,
        storageKey: row.storageKey,
        createdAt: null,
      })),
    };
  });
};

/** The user is gone already: what fails here is logged and never undoes the delete. */
const deleteLeftovers = async (files: readonly StoredFileRecord[], runKeys: readonly string[]): Promise<void> => {
  const { deleteStoredFiles } = await import('../files/fileStore.service');
  const { deleteEndoApprovalRecordsForRuns } = await import('../ai/endoApprovalRecords');
  const failed = (what: string) => (error: unknown) => {
    logger.error('Users', `Could not delete ${what} of a deleted user`, { error });
  };
  for (let from = 0; from < files.length; from += BATCH) {
    // eslint-disable-next-line no-await-in-loop
    await deleteStoredFiles(files.slice(from, from + BATCH)).catch(failed('files'));
  }
  for (let from = 0; from < runKeys.length; from += BATCH) {
    // eslint-disable-next-line no-await-in-loop
    await deleteEndoApprovalRecordsForRuns(runKeys.slice(from, from + BATCH)).catch(failed('approval records'));
  }
};

export const deleteUserWithData = async (userId: number): Promise<void> => {
  const id = String(userId);
  await endActiveRuns(id);
  const forgetSecondFactorKey = await forgetSecondFactorKeyOf(userId);
  const { files, runKeys } = await deleteRows(id).catch((error: unknown) => {
    if (!(error instanceof ForeignKeyConstraintError)) throw error;
    logger.warn('Users', 'A user is still named by other records', { userId, constraint: error.index });
    throw new HttpError(409, 'This user cannot be deleted: other records, such as feedback or verified answers, still name them. Nothing was deleted. Lock the user instead.');
  });
  await forgetSecondFactorKey();
  await deleteLeftovers(files, runKeys);
};
