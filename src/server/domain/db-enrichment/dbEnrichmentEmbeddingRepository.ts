import { createHash } from 'node:crypto';
import { Op, fn, col } from 'sequelize';
import { getDbEnrichmentEmbeddingModel } from './dbEnrichmentSequelizeModels';
import type { DbEnrichmentIndexKind, DbEnrichmentObjectType } from '../../../shared/api/contracts/db-enrichment';

/**
 * #112 Phase 5 — the knowledge index rows: one per object, column or term and model. The rows of a
 * data source and model are read once and kept in memory until the index changes.
 */

export const indexHashOf = (value: string): string => createHash('sha256').update(value, 'utf8').digest('hex');

export type IndexDocument = {
  docKey: string;
  kind: DbEnrichmentIndexKind;
  objectType: DbEnrichmentObjectType | null;
  objectName: string | null;
  columnName: string | null;
  term: string | null;
  text: string;
};

export type StoredIndexDocument = IndexDocument & {
  id: number;
  docHash: string;
  textHash: string;
  vector: string;
};

const WRITE_CHUNK = 200;
const cache = new Map<string, StoredIndexDocument[]>();
const cacheKey = (dataSourceId: string, modelId: string) => `${dataSourceId}\u0000${modelId}`;

const forgetDataSource = (dataSourceId: string): void => {
  for (const key of cache.keys()) {
    if (key.startsWith(`${dataSourceId}\u0000`)) cache.delete(key);
  }
};

export const listIndexDocuments = async (dataSourceId: string, modelId: string): Promise<StoredIndexDocument[]> => {
  const key = cacheKey(dataSourceId, modelId);
  const cached = cache.get(key);
  if (cached) return cached;
  const rows = await getDbEnrichmentEmbeddingModel().findAll({ where: { dataSourceId, modelId } });
  const documents = rows.map((row) => ({
    id: Number(row.get('id')),
    docKey: row.get('docKey'),
    docHash: row.get('docHash'),
    kind: row.get('kind') as DbEnrichmentIndexKind,
    objectType: (row.get('objectType') ?? null) as DbEnrichmentObjectType | null,
    objectName: row.get('objectName') ?? null,
    columnName: row.get('columnName') ?? null,
    term: row.get('term') ?? null,
    text: row.get('text'),
    textHash: row.get('textHash'),
    vector: row.get('vector'),
  }));
  cache.set(key, documents);
  return documents;
};

export type IndexWrite = IndexDocument & { vector: string };

/** Inserts new documents and replaces changed ones (same doc key, new text). */
export const saveIndexDocuments = async (dataSourceId: string, modelId: string, writes: IndexWrite[]): Promise<void> => {
  if (writes.length === 0) return;
  const model = getDbEnrichmentEmbeddingModel();
  const hashes = writes.map((write) => indexHashOf(write.docKey));
  for (let start = 0; start < hashes.length; start += WRITE_CHUNK) {
    await model.destroy({ where: { dataSourceId, modelId, docHash: { [Op.in]: hashes.slice(start, start + WRITE_CHUNK) } } });
  }
  const now = new Date();
  const rows = writes.map((write) => ({
    dataSourceId,
    modelId,
    docKey: write.docKey,
    docHash: indexHashOf(write.docKey),
    kind: write.kind,
    objectType: write.objectType,
    objectName: write.objectName,
    columnName: write.columnName,
    term: write.term,
    text: write.text,
    textHash: indexHashOf(write.text),
    vector: write.vector,
    updatedAt: now,
  }));
  for (let start = 0; start < rows.length; start += WRITE_CHUNK) {
    await model.bulkCreate(rows.slice(start, start + WRITE_CHUNK) as never[]);
  }
  forgetDataSource(dataSourceId);
};

/** Removes the given rows of one model. */
export const deleteIndexDocuments = async (dataSourceId: string, modelId: string, ids: number[]): Promise<void> => {
  if (ids.length === 0) return;
  const model = getDbEnrichmentEmbeddingModel();
  for (let start = 0; start < ids.length; start += WRITE_CHUNK) {
    await model.destroy({ where: { dataSourceId, modelId, id: { [Op.in]: ids.slice(start, start + WRITE_CHUNK) } } });
  }
  forgetDataSource(dataSourceId);
};

/** Removes the rows any other model left: the index follows the settings' model. */
export const deleteOtherModels = async (dataSourceId: string, modelId: string): Promise<number> => {
  const removed = await getDbEnrichmentEmbeddingModel().destroy({ where: { dataSourceId, modelId: { [Op.ne]: modelId } } });
  if (removed > 0) forgetDataSource(dataSourceId);
  return removed;
};

/** Row counts per model, and when the index last changed. */
export const indexCounts = async (dataSourceId: string): Promise<{ byModel: Map<string, number>; updatedAt: Date | null }> => {
  const rows = await getDbEnrichmentEmbeddingModel().findAll({
    where: { dataSourceId },
    // Raw grouping works on the column names, not the attribute names.
    attributes: [['model_id', 'modelId'], [fn('COUNT', col('id')), 'count'], [fn('MAX', col('updated_at')), 'lastUpdated']],
    group: ['model_id'],
    raw: true,
  }) as unknown as Array<{ modelId: string; count: number | string; lastUpdated: Date | string | null }>;
  const byModel = new Map<string, number>();
  let updatedAt: Date | null = null;
  for (const row of rows) {
    byModel.set(row.modelId, Number(row.count));
    const last = row.lastUpdated ? new Date(row.lastUpdated) : null;
    if (last && (!updatedAt || last > updatedAt)) updatedAt = last;
  }
  return { byModel, updatedAt };
};
