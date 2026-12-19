import type { Sequelize } from 'sequelize';
import type { UserMemory, UserMemorySource } from '../../../shared/api/contracts/ai/userMemory';
import { USER_MEMORY_MAX_ITEMS } from '../../../shared/api/contracts/ai/userMemory';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { fromDbDate, fromDbId, toDbBigint } from '../../db/controlPlaneDbValues';
import { getUserMemoryModel, type UserMemoryAttributes } from './userMemorySequelizeModels';

/**
 * #31 decision 22 — the one write path of `base_ai_user_memories`. Every read and write takes the
 * owner's user id: there is no call that reads or changes another user's memory.
 */

let testSequelize: Sequelize | null = null;

export const configureUserMemorySequelizeForTests = (sequelize: Sequelize | null): void => {
  testSequelize = sequelize;
};

const db = (): Sequelize => testSequelize ?? getControlPlaneSequelize();
const model = () => getUserMemoryModel(db());

const toUserMemory = (row: UserMemoryAttributes): UserMemory => ({
  id: fromDbId(row.id),
  text: row.text,
  source: row.source === 'user' ? 'user' : 'assistant',
  createdAt: fromDbDate(row.createdAt)?.toISOString() ?? '',
  updatedAt: fromDbDate(row.updatedAt)?.toISOString() ?? '',
});

/** The user's memories, most recently saved or confirmed first. */
export const listUserMemories = async (userId: number): Promise<UserMemory[]> => {
  const rows = await model().findAll({
    where: { userId: toDbBigint(userId) },
    order: [['updatedAt', 'DESC'], ['id', 'DESC']],
    limit: USER_MEMORY_MAX_ITEMS,
    raw: true,
  });
  return (rows as UserMemoryAttributes[]).map(toUserMemory);
};

export const countUserMemories = async (userId: number): Promise<number> => (
  model().count({ where: { userId: toDbBigint(userId) } })
);

export const createUserMemory = async (input: {
  userId: number;
  text: string;
  source: UserMemorySource;
  at?: Date;
}): Promise<UserMemory> => {
  const at = input.at ?? new Date();
  const created = await model().create({
    userId: toDbBigint(input.userId),
    text: input.text,
    source: input.source,
    createdAt: at,
    updatedAt: at,
  });
  return toUserMemory(created.get({ plain: true }) as UserMemoryAttributes);
};

/** Marks a memory as said again (it moves to the top); null when it is not this user's. */
export const touchUserMemory = async (userId: number, id: number, at: Date = new Date()): Promise<UserMemory | null> => {
  const where = { id: toDbBigint(id), userId: toDbBigint(userId) };
  const [count] = await model().update({ updatedAt: at }, { where });
  if (count === 0) return null;
  const row = await model().findOne({ where, raw: true });
  return row ? toUserMemory(row as UserMemoryAttributes) : null;
};

/** Deletes one memory of this user; false when there is no such memory of this user. */
export const deleteUserMemory = async (userId: number, id: number): Promise<boolean> => (
  (await model().destroy({ where: { id: toDbBigint(id), userId: toDbBigint(userId) } })) > 0
);

/** Deletes every memory of this user; returns how many. */
export const deleteAllUserMemories = async (userId: number): Promise<number> => (
  model().destroy({ where: { userId: toDbBigint(userId) } })
);
