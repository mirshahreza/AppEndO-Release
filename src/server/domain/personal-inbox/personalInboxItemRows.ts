import { Op } from 'sequelize';
import { ensurePersonalInboxCorrespondenceTable, getPersonalInboxCorrespondenceModel } from './personalInboxCorrespondenceSequelizeModels';
import { ensurePersonalInboxFolderTables, getPersonalInboxItemFolderTagModel } from './personalInboxFolderSequelizeModels';
import { ensurePersonalInboxProjectionTables, getPersonalInboxProjectionItemModel } from './personalInboxProjectionSequelizeModels';
import { ensurePersonalInboxSeenTable, getPersonalInboxItemSeenModel } from './personalInboxSeenSequelizeModels';

let tablesReady: Promise<unknown> | null = null;
const ensureTables = async (): Promise<void> => {
  tablesReady ??= Promise.all([
    ensurePersonalInboxCorrespondenceTable(), ensurePersonalInboxFolderTables(), ensurePersonalInboxProjectionTables(), ensurePersonalInboxSeenTable(),
  ]).catch((error: unknown) => {
    tablesReady = null;
    throw error;
  });
  await tablesReady;
};

/** The items somebody put into a folder of their own; the system folders (archived, deleted) do not count. */
export const listItemKeysInUserFolders = async (itemKeys: string[]): Promise<Set<string>> => {
  if (itemKeys.length === 0) return new Set();
  await ensureTables();
  const rows = await getPersonalInboxItemFolderTagModel().findAll({
    attributes: ['itemKey'], where: { itemKey: { [Op.in]: itemKeys }, folderRef: { [Op.like]: 'user:%' } }, raw: true,
  });
  return new Set(rows.map((row) => row.itemKey));
};

/** What the inbox of every user keeps about items that no longer exist. */
export const deletePersonalInboxItemRows = async (itemKeys: string[]): Promise<void> => {
  if (itemKeys.length === 0) return;
  await ensureTables();
  const where = { itemKey: { [Op.in]: itemKeys } };
  await getPersonalInboxProjectionItemModel().destroy({ where });
  await getPersonalInboxItemSeenModel().destroy({ where });
  await getPersonalInboxItemFolderTagModel().destroy({ where });
  await getPersonalInboxCorrespondenceModel().destroy({ where });
};
