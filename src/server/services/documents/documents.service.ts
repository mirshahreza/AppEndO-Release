import crypto from 'node:crypto';
import { literal, Op, type Sequelize, type WhereOptions } from 'sequelize';
import {
  DOCUMENT_CONTENT_MAX_CHARS,
  DOCUMENT_MAX_ORGANIZATION,
  DOCUMENT_MAX_PERSONAL,
  DOCUMENT_PART_CHARS,
  documentUrl,
  READABLE_DOCUMENT_TYPES,
  type DocumentFormat,
  type DocumentRecord,
  type DocumentScope,
  type DocumentSearchHit,
} from '../../../shared/api/contracts/documents/types';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { containsInsensitiveSqlCondition } from '../../db/controlPlaneTextFilters';
import { getDocumentModel, type DocumentAttributes } from '../../domain/documents/documentSequelizeModels';
import { storedFileRepository } from '../../domain/files/storedFileRepository';
import { HttpError } from '../../errors/HttpError';
import { normalizeSearchText } from '../api-catalog/operationSearch';
import { deleteStoredFiles, readStoredFileBytes, saveStoredFile } from '../files/fileStore.service';
import { queryTermsOf, rankDocumentParts, searchStem } from './documentSearch';
import { DocumentUnreadableError, readDocumentText } from './documentText';
import { writeDocument } from './documentWriter';

/**
 * #203 — documents the assistant can find and read, and files it makes. One rule for every read
 * (list, search, text, download): a user's own, and the organization's that are open to everyone or
 * to one of their roles; an admin manages the organization's and never sees another user's own.
 * What a user may not read is "not found", as if it did not exist.
 */

export type DocumentReader = { userId: number; roles: readonly string[]; isAdmin: boolean };

/** Documents ranked for one question; the ones with most of its words first. */
const MAX_RANKED = 40;
const MAX_HITS = 8;

let testSequelize: Sequelize | null = null;
/** Tests only: point the service at an in-memory database. */
export const configureDocumentsSequelizeForTests = (sequelize: Sequelize | null): void => { testSequelize = sequelize; };
const db = (): Sequelize => testSequelize ?? getControlPlaneSequelize();
const model = () => getDocumentModel(db());

const LIST_FIELDS = ['documentKey', 'ownerUserId', 'scope', 'roles', 'title', 'fileKey', 'fileName', 'mimeType', 'sizeBytes', 'isCut', 'createdAt'] as const;
type ListRow = Pick<DocumentAttributes, typeof LIST_FIELDS[number]>;

const rolesOf = (row: Pick<DocumentAttributes, 'roles'>): string[] | null => (row.roles ? JSON.parse(row.roles) as string[] : null);

const mayRead = (row: ListRow, reader: DocumentReader): boolean => {
  if (row.scope === 'personal') return Number(row.ownerUserId) === reader.userId;
  if (reader.isAdmin) return true;
  const roles = rolesOf(row);
  if (roles === null) return true;
  const own = new Set(reader.roles.map((role) => role.toUpperCase()));
  return roles.some((role) => own.has(role.toUpperCase()));
};
const mayDelete = (row: ListRow, reader: DocumentReader): boolean => (
  row.scope === 'personal' ? Number(row.ownerUserId) === reader.userId : reader.isAdmin
);

const toRecord = (row: ListRow, reader: DocumentReader): DocumentRecord => ({
  id: row.documentKey,
  title: row.title,
  fileName: row.fileName,
  mimeType: row.mimeType,
  sizeBytes: Number(row.sizeBytes),
  scope: row.scope as DocumentScope,
  ...(reader.isAdmin && row.scope === 'organization' ? { roles: rolesOf(row) } : {}),
  isCut: Boolean(row.isCut),
  canDelete: mayDelete(row, reader),
  createdAt: new Date(row.createdAt).toISOString(),
  url: documentUrl(row.documentKey),
});

const readableRows = async (reader: DocumentReader): Promise<ListRow[]> => {
  const where: WhereOptions = { [Op.or]: [{ scope: 'organization' }, { scope: 'personal', ownerUserId: String(reader.userId) }] };
  const rows = await model().findAll({ attributes: [...LIST_FIELDS], where, order: [['createdAt', 'DESC'], ['id', 'DESC']], raw: true }) as unknown as ListRow[];
  return rows.filter((row) => mayRead(row, reader));
};

const readableRow = async (id: string, reader: DocumentReader): Promise<ListRow> => {
  const row = /^[0-9a-f-]{36}$/i.test(id)
    ? await model().findOne({ attributes: [...LIST_FIELDS], where: { documentKey: id }, raw: true }) as unknown as ListRow | null : null;
  if (!row || !mayRead(row, reader)) throw new HttpError(404, 'Document not found.');
  return row;
};

export const listDocuments = async (reader: DocumentReader): Promise<DocumentRecord[]> => (
  (await readableRows(reader)).map((row) => toRecord(row, reader))
);

export const searchDocuments = async (query: string, reader: DocumentReader): Promise<DocumentSearchHit[]> => {
  const terms = queryTermsOf(query);
  if (terms.length === 0) throw new HttpError(400, 'Give at least one word to look for.');
  // Access first: only what the user may read is looked at at all.
  const readable = new Map((await readableRows(reader)).map((row) => [row.documentKey, row]));
  if (readable.size === 0) return [];
  const has = terms.map((term) => containsInsensitiveSqlCondition('search_text', searchStem(term), db()));
  const found = await model().findAll({
    attributes: ['documentKey', 'title', 'bodyText'],
    where: { [Op.and]: [{ documentKey: { [Op.in]: [...readable.keys()] } }, literal(`(${has.join(' OR ')})`)] },
    order: [[literal(has.map((condition) => `CASE WHEN ${condition} THEN 1 ELSE 0 END`).join(' + ')), 'DESC'], ['id', 'DESC']],
    limit: MAX_RANKED,
    raw: true,
  }) as unknown as Array<Pick<DocumentAttributes, 'documentKey' | 'title' | 'bodyText'>>;
  return rankDocumentParts(found.map((row) => ({ key: row.documentKey, title: row.title, text: row.bodyText })), terms, MAX_HITS)
    .map(({ key, offset, excerpt }) => {
      const row = readable.get(key)!;
      return { id: key, title: row.title, scope: row.scope as DocumentScope, url: documentUrl(key), part: Math.floor(offset / DOCUMENT_PART_CHARS) + 1, excerpt };
    });
};

/** One part of the text; a long document has several. */
export const readDocument = async (id: string, part: number, reader: DocumentReader): Promise<DocumentRecord & { part: number; parts: number; text: string }> => {
  const row = await readableRow(id, reader);
  const body = await model().findOne({ attributes: ['bodyText'], where: { documentKey: id }, raw: true });
  const text = body?.bodyText ?? '';
  const parts = Math.max(1, Math.ceil(text.length / DOCUMENT_PART_CHARS));
  if (part > parts) throw new HttpError(400, `The document has ${parts} part${parts === 1 ? '' : 's'}.`);
  return { ...toRecord(row, reader), part, parts, text: text.slice((part - 1) * DOCUMENT_PART_CHARS, part * DOCUMENT_PART_CHARS) };
};

export const readDocumentFile = async (id: string, reader: DocumentReader): Promise<{ name: string; mimeType: string; bytes: Buffer }> => {
  const row = await readableRow(id, reader);
  const file = await storedFileRepository.findByKey(row.fileKey);
  if (!file) throw new HttpError(404, 'The file is no longer available.');
  return { name: row.fileName, mimeType: row.mimeType, bytes: await readStoredFileBytes(file) };
};

const save = async (
  input: { title: string; fileName: string; mimeType: string; bytes: Buffer; text: string; isCut: boolean; scope: DocumentScope; roles: string[] | null },
  reader: DocumentReader,
): Promise<DocumentRecord> => {
  const file = await saveStoredFile({ ownerUserId: reader.userId, purpose: 'document', name: input.fileName, mimeType: input.mimeType, bytes: input.bytes });
  try {
    const row = await model().create({
      documentKey: crypto.randomUUID(),
      ownerUserId: String(reader.userId),
      scope: input.scope,
      roles: input.roles ? JSON.stringify(input.roles) : null,
      title: input.title,
      fileKey: file.fileKey,
      fileName: file.name,
      mimeType: input.mimeType,
      sizeBytes: String(input.bytes.byteLength),
      bodyText: input.text,
      searchText: normalizeSearchText(`${input.title}\n${input.text}`),
      isCut: input.isCut,
      createdAt: new Date(),
    });
    return toRecord(row.get({ plain: true }), reader);
  } catch (error) {
    const stored = await storedFileRepository.findByKey(file.fileKey);
    if (stored) await deleteStoredFiles([stored]);
    throw error;
  }
};

const requireRoom = async (scope: DocumentScope, userId: number): Promise<void> => {
  const max = scope === 'personal' ? DOCUMENT_MAX_PERSONAL : DOCUMENT_MAX_ORGANIZATION;
  const count = await model().count({ where: scope === 'personal' ? { scope, ownerUserId: String(userId) } : { scope } });
  if (count >= max) throw new HttpError(409, `There is room for ${max} documents. Delete one you no longer need first.`);
};

/** Keeps a file somebody uploaded. Only an admin adds to the organization's documents. */
export const addDocument = async (
  input: { fileName: string; title?: string; bytes: Buffer; scope: DocumentScope; roles: string[] | null },
  reader: DocumentReader,
): Promise<DocumentRecord> => {
  if (input.scope === 'organization' && !reader.isAdmin) throw new HttpError(403, 'Only an administrator adds documents of the organization.');
  const extension = /\.([a-z0-9]+)$/i.exec(input.fileName)?.[1]?.toLowerCase() ?? '';
  const mimeType = Object.hasOwn(READABLE_DOCUMENT_TYPES, extension) ? READABLE_DOCUMENT_TYPES[extension]! : null;
  if (!mimeType) throw new HttpError(415, `This kind of file cannot be read. Use one of: ${Object.keys(READABLE_DOCUMENT_TYPES).join(', ')}.`);
  await requireRoom(input.scope, reader.userId);
  const { text, isCut } = await readDocumentText(input.bytes, mimeType).catch((error: unknown) => {
    throw error instanceof DocumentUnreadableError ? new HttpError(422, error.message) : error;
  });
  if (!text) throw new HttpError(422, 'There is no text in this file.');
  const title = (input.title?.trim() || input.fileName.replace(/\.[^.]+$/, '')).slice(0, 200);
  return save({ ...input, title, mimeType, text, isCut, roles: input.scope === 'organization' ? input.roles : null }, reader);
};

/** Makes a Word, Excel or PDF file from text and keeps it as the user's own document. */
export const createDocument = async (input: { format: DocumentFormat; title: string; content: string }, reader: DocumentReader): Promise<DocumentRecord> => {
  if (input.content.length > DOCUMENT_CONTENT_MAX_CHARS) throw new HttpError(400, `The content is longer than ${DOCUMENT_CONTENT_MAX_CHARS} characters.`);
  await requireRoom('personal', reader.userId);
  const { bytes, mimeType } = await writeDocument(input.format, input.title, input.content);
  const fileName = `${input.title.replace(/[\s\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/[. ]+$/, '').trim().slice(0, 120) || 'document'}.${input.format}`;
  return save({ title: input.title, fileName, mimeType, bytes, text: input.content.trim(), isCut: false, scope: 'personal', roles: null }, reader);
};

export const deleteDocument = async (id: string, reader: DocumentReader): Promise<void> => {
  const row = await readableRow(id, reader);
  if (!mayDelete(row, reader)) throw new HttpError(403, 'Only an administrator deletes documents of the organization.');
  await model().destroy({ where: { documentKey: id } });
  const file = await storedFileRepository.findByKey(row.fileKey);
  if (file) await deleteStoredFiles([file]);
};
