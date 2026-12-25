import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAiAgentApplySnapshotModel, getAiAgentRunModel, getAiAgentTraceModel, getAiChatSessionModel } from '../../../domain/ai/aiControlPlaneSequelizeModels';
import { getDocumentModel } from '../../../domain/documents/documentSequelizeModels';
import { getStoredFileModel } from '../../../domain/files/storedFileSequelizeModels';
import {
  configureRecordEventSequelizeForTests,
  ensureRecordEventTables,
  getRecordEventHoldModel,
  getRecordEventModel,
  resetRecordEventModelCacheForTests,
} from '../../../domain/record-events/recordEventSequelizeModels';
import { getHotAuthAuditModel } from '../../../domain/retention/archiveSequelizeModels';
import { getRoleModel, getUserModel, getUserProfileModel, getUserRoleModel } from '../../../domain/users/userSequelizeModels';
import { addDocument } from '../../documents/documents.service';
import { configureFileStoreRootForTests, saveStoredFile } from '../../files/fileStore.service';

/** #203 — deleting a user: what goes with them, what stays, and that a refusal deletes nothing. */

let db: Sequelize;
vi.mock('../../../db/controlPlaneSequelize', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../db/controlPlaneSequelize')>()),
  getControlPlaneSequelize: () => db,
}));
const approvalRuns: string[] = [];
vi.mock('../../ai/endoApprovalRecords', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../ai/endoApprovalRecords')>()),
  deleteEndoApprovalRecordsForRuns: async (keys: string[]) => { approvalRuns.push(...keys); return keys.length; },
}));
const { deleteUserWithData } = await import('../deleteUserData.service');

let folder: string;
const filesOnDisk = async (): Promise<number> => (
  (await fs.readdir(folder, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).length
);
const addUser = async (username: string, isBuiltin = false): Promise<number> => {
  const row = await getUserModel(db).create({ username, email: `${username}@example.test`, passwordHash: 'x', isBuiltin });
  await getUserProfileModel(db).create({ userId: String(row.id) });
  return Number(row.id);
};
const addTextDocument = (userId: number, scope: 'personal' | 'organization') => addDocument(
  { fileName: `${scope}.txt`, bytes: Buffer.from(`text ${scope}`), scope, roles: null },
  { userId, roles: [], isAdmin: scope === 'organization' },
);
const addRun = async (userId: number, runKey: string): Promise<void> => {
  await getAiAgentRunModel(db).create({ runKey, userId: String(userId), chatSessionId: null, trigger: 'job', status: 'completed' });
  await getRecordEventModel(db).create({
    subjectKind: 'base_ai_agent_runs', subjectId: runKey, subjectSeq: 1, eventKind: 'step', source: 'patch', actorKind: 'user', occurredAt: new Date(),
    correlationId: runKey, prevHash: '', rowHash: runKey, idempotencyKey: runKey,
  } as never);
};
const eventSubjects = async (): Promise<string[]> => (
  (await getRecordEventModel(db).findAll({ attributes: ['subjectId'], raw: true })).map((row) => row.subjectId).sort()
);

beforeEach(async () => {
  db = new Sequelize('sqlite::memory:', { logging: false, pool: { max: 1, min: 1, idle: 60_000 } });
  resetRecordEventModelCacheForTests();
  configureRecordEventSequelizeForTests(db);
  await ensureRecordEventTables(db);
  for (const model of [
    getUserModel(db), getUserProfileModel(db), getRoleModel(db), getUserRoleModel(db), getDocumentModel(db), getStoredFileModel(db), getAiAgentRunModel(db),
    getAiAgentTraceModel(db), getAiAgentApplySnapshotModel(db), getAiChatSessionModel(db), getHotAuthAuditModel(db),
  // eslint-disable-next-line no-await-in-loop
  ]) await model.sync();
  folder = await fs.mkdtemp(path.join(os.tmpdir(), 'delete-user-'));
  configureFileStoreRootForTests(folder);
  approvalRuns.length = 0;
});
afterEach(async () => {
  configureFileStoreRootForTests(null);
  configureRecordEventSequelizeForTests(null);
  resetRecordEventModelCacheForTests();
  await db.close();
  await fs.rm(folder, { recursive: true, force: true });
});

describe('deleteUserWithData', () => {
  it('deletes the user with their documents, files, chats and runs, and nothing of another user', async () => {
    await addUser('root', true);
    const [leaver, other] = [await addUser('leaver'), await addUser('other')];
    for (const id of [leaver, other]) {
      await addTextDocument(id, 'personal');
      await saveStoredFile({ ownerUserId: id, purpose: 'chat', name: 'a.txt', mimeType: 'text/plain', bytes: Buffer.from('x') });
      await getAiChatSessionModel(db).create({ userId: String(id), title: 'chat', messagesJson: '[]' } as never);
      await addRun(id, `run-${id}`);
    }
    await addRun(leaver, 'run-held');
    await getRecordEventHoldModel(db).create({ subjectKind: 'base_ai_agent_runs', subjectId: 'run-held', heldAt: new Date() } as never);

    await deleteUserWithData(leaver);

    const owners = (rows: Array<{ ownerUserId: string }>) => [...new Set(rows.map((row) => Number(row.ownerUserId)))];
    expect(owners(await getDocumentModel(db).findAll({ raw: true }))).toEqual([other]);
    expect(owners(await getStoredFileModel(db).findAll({ raw: true }))).toEqual([other]);
    expect((await getAiChatSessionModel(db).findAll({ raw: true })).map((row) => Number(row.userId))).toEqual([other]);
    expect((await getAiAgentRunModel(db).findAll({ raw: true })).map((row) => Number(row.userId))).toEqual([other]);
    expect(await eventSubjects()).toEqual([`run-${other}`, 'run-held'].sort());
    expect(await getUserModel(db).count({ where: { id: String(leaver) } })).toBe(0);
    expect(await getUserProfileModel(db).count({ where: { userId: String(leaver) } })).toBe(0);
    expect(await filesOnDisk()).toBe(2);
    expect(approvalRuns.sort()).toEqual([`run-${leaver}`, 'run-held'].sort());
  });

  it('refuses to delete the last active administrator', async () => {
    const [first, second] = [await addUser('first'), await addUser('second')];
    for (const id of [first, second]) await getUserRoleModel(db).create({ userId: String(id), roleName: 'ADMIN' });

    await deleteUserWithData(first);
    await getUserRoleModel(db).destroy({ where: { userId: String(first) } });
    await expect(deleteUserWithData(second)).rejects.toMatchObject({ statusCode: 409 });

    expect(await getUserModel(db).count({ where: { id: String(second) } })).toBe(1);
  });

  it('keeps the documents of the organization, in the name of the built-in administrator', async () => {
    const root = await addUser('root', true);
    const leaver = await addUser('leaver');
    await addTextDocument(leaver, 'organization');

    await deleteUserWithData(leaver);

    expect((await getDocumentModel(db).findAll({ raw: true })).map((row) => Number(row.ownerUserId))).toEqual([root]);
    expect((await getStoredFileModel(db).findAll({ raw: true })).map((row) => Number(row.ownerUserId))).toEqual([root]);
    expect(await filesOnDisk()).toBe(1);
  });

  it('keeps the sign-in log with its email, without the link to the user', async () => {
    const leaver = await addUser('leaver');
    await getHotAuthAuditModel(db).create({ userId: leaver, email: 'leaver@example.test', eventType: 'LOGIN', success: 1 } as never);

    await deleteUserWithData(leaver);

    expect(await getHotAuthAuditModel(db).findAll({ attributes: ['userId', 'email'], raw: true })).toEqual([{ userId: null, email: 'leaver@example.test' }]);
  });

  it('deletes nothing when the user cannot be deleted', async () => {
    const leaver = await addUser('leaver');
    await addTextDocument(leaver, 'personal');
    await addTextDocument(leaver, 'organization');

    await expect(deleteUserWithData(leaver)).rejects.toMatchObject({ statusCode: 409 });

    expect(await getUserModel(db).count()).toBe(1);
    expect(await getUserProfileModel(db).count()).toBe(1);
    expect(await getDocumentModel(db).count()).toBe(2);
    expect(await filesOnDisk()).toBe(2);
  });

  it('answers 409 and deletes nothing when another record still names the user', async () => {
    const leaver = await addUser('leaver');
    await addTextDocument(leaver, 'personal');
    await db.query('PRAGMA foreign_keys = ON');
    await db.query('CREATE TABLE other_records (user_id INTEGER REFERENCES base_users (id))');
    await db.query(`INSERT INTO other_records VALUES (${leaver})`);

    await expect(deleteUserWithData(leaver)).rejects.toMatchObject({ statusCode: 409 });

    expect(await getUserProfileModel(db).count()).toBe(1);
    expect(await getDocumentModel(db).count()).toBe(1);
    expect(await filesOnDisk()).toBe(1);
  });
});
