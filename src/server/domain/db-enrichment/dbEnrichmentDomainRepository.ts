import { Op } from 'sequelize';
import type {
  DbEnrichmentDomain,
  DbEnrichmentDomainMember,
  DbEnrichmentDomainStatus,
  DbEnrichmentTerm,
  DbEnrichmentTermRef,
} from '../../../shared/api/contracts/db-enrichment';
import { fromDbDate, fromDbId, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import {
  getDbEnrichmentDomainModel,
  getDbEnrichmentTermModel,
  type DbEnrichmentDomainAttributes,
  type DbEnrichmentTermAttributes,
} from './dbEnrichmentSequelizeModels';
import { termKeyOf } from './dbEnrichmentNames';

/** #112 Phase 4 — business domains and glossary terms of a data source, in AppEndO's own tables. */

const parseArray = <T>(json: string | null | undefined): T[] => {
  if (!json) return [];
  try {
    const value = JSON.parse(json);
    return Array.isArray(value) ? value as T[] : [];
  } catch {
    return [];
  }
};

const iso = (value: unknown): string | null => fromDbDate(value)?.toISOString() ?? null;

/** Statuses a run never overwrites: a person wrote, confirmed or removed it. */
export const isPersonStatus = (status: DbEnrichmentDomainStatus): boolean => status !== 'inferred';

const toDomain = (row: DbEnrichmentDomainAttributes): DbEnrichmentDomain & { membersHash: string | null } => ({
  id: fromDbId(row.id),
  dataSourceId: row.dataSourceId,
  key: row.domainKey,
  name: row.name,
  description: row.description,
  members: parseArray<DbEnrichmentDomainMember>(row.membersJson),
  cohesion: row.cohesion,
  confidence: row.confidence,
  status: row.status as DbEnrichmentDomainStatus,
  updatedAt: iso(row.updatedAt),
  membersHash: row.membersHash,
});

export type StoredDomain = ReturnType<typeof toDomain>;

export const listDomains = async (dataSourceId: string): Promise<StoredDomain[]> => {
  const rows = await getDbEnrichmentDomainModel().findAll({ where: { dataSourceId }, order: [['domainKey', 'ASC']] });
  return rows.map((row) => toDomain(row.get({ plain: true }) as DbEnrichmentDomainAttributes));
};

export const getDomain = async (dataSourceId: string, id: number): Promise<StoredDomain | null> => {
  const row = await getDbEnrichmentDomainModel().findOne({ where: { dataSourceId, id } });
  return row ? toDomain(row.get({ plain: true }) as DbEnrichmentDomainAttributes) : null;
};

export type DomainWrite = {
  key: string;
  name: string;
  description: string | null;
  members: DbEnrichmentDomainMember[];
  membersHash: string;
  cohesion: number | null;
  confidence: number | null;
  status: DbEnrichmentDomainStatus;
};

/** Writes a domain by its key: a new row, or the existing one replaced with what the caller decided. */
export const upsertDomain = async (dataSourceId: string, runId: number | null, domain: DomainWrite): Promise<void> => {
  const model = getDbEnrichmentDomainModel();
  const values = {
    name: domain.name,
    description: domain.description,
    membersJson: JSON.stringify(domain.members),
    membersHash: domain.membersHash,
    cohesion: domain.cohesion,
    confidence: domain.confidence,
    status: domain.status,
    lastRunId: toDbBigintOrNull(runId),
    updatedAt: new Date(),
  };
  const existing = await model.findOne({ where: { dataSourceId, domainKey: domain.key } });
  if (existing) await existing.update(values);
  else await model.create({ dataSourceId, domainKey: domain.key, ...values });
};

/** Removes the engine's domains a run did not build again; a person's domains stay. */
export const removeInferredDomainsExcept = async (dataSourceId: string, keepKeys: string[]): Promise<number> => (
  getDbEnrichmentDomainModel().destroy({
    where: {
      dataSourceId,
      status: 'inferred',
      ...(keepKeys.length > 0 ? { domainKey: { [Op.notIn]: keepKeys } } : {}),
    },
  })
);

export const updateDomain = async (
  dataSourceId: string,
  id: number,
  patch: Partial<Pick<DomainWrite, 'name' | 'description' | 'members' | 'membersHash' | 'status'>>,
  userId: number | null,
): Promise<StoredDomain | null> => {
  const row = await getDbEnrichmentDomainModel().findOne({ where: { dataSourceId, id } });
  if (!row) return null;
  await row.update({
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.description !== undefined ? { description: patch.description } : {}),
    ...(patch.members !== undefined ? { membersJson: JSON.stringify(patch.members) } : {}),
    ...(patch.membersHash !== undefined ? { membersHash: patch.membersHash } : {}),
    ...(patch.status !== undefined ? { status: patch.status } : {}),
    updatedAt: new Date(),
    updatedBy: toDbBigintOrNull(userId),
  });
  return toDomain(row.get({ plain: true }) as DbEnrichmentDomainAttributes);
};

/** A domain a person named: created empty when an object is moved to a key no domain has yet. */
export const createDomain = async (dataSourceId: string, domain: DomainWrite, userId: number | null): Promise<StoredDomain> => {
  const row = await getDbEnrichmentDomainModel().create({
    dataSourceId,
    domainKey: domain.key,
    name: domain.name,
    description: domain.description,
    membersJson: JSON.stringify(domain.members),
    membersHash: domain.membersHash,
    cohesion: domain.cohesion,
    confidence: domain.confidence,
    status: domain.status,
    updatedBy: toDbBigintOrNull(userId),
  });
  return toDomain(row.get({ plain: true }) as DbEnrichmentDomainAttributes);
};

export { termKeyOf };

const toTerm = (row: DbEnrichmentTermAttributes): DbEnrichmentTerm => ({
  id: fromDbId(row.id),
  dataSourceId: row.dataSourceId,
  term: row.term,
  definition: row.definition,
  synonyms: parseArray<string>(row.synonymsJson),
  domainKeys: parseArray<string>(row.domainKeysJson),
  refs: parseArray<DbEnrichmentTermRef>(row.refsJson),
  confidence: row.confidence,
  status: row.status as DbEnrichmentDomainStatus,
  updatedAt: iso(row.updatedAt),
});

export const listTerms = async (dataSourceId: string): Promise<DbEnrichmentTerm[]> => {
  const rows = await getDbEnrichmentTermModel().findAll({ where: { dataSourceId }, order: [['termKey', 'ASC']] });
  return rows.map((row) => toTerm(row.get({ plain: true }) as DbEnrichmentTermAttributes));
};

export const getTerm = async (dataSourceId: string, id: number): Promise<DbEnrichmentTerm | null> => {
  const row = await getDbEnrichmentTermModel().findOne({ where: { dataSourceId, id } });
  return row ? toTerm(row.get({ plain: true }) as DbEnrichmentTermAttributes) : null;
};

export const getTermByKey = async (dataSourceId: string, term: string): Promise<DbEnrichmentTerm | null> => {
  const row = await getDbEnrichmentTermModel().findOne({ where: { dataSourceId, termKey: termKeyOf(term) } });
  return row ? toTerm(row.get({ plain: true }) as DbEnrichmentTermAttributes) : null;
};

export type TermWrite = {
  term: string;
  definition: string;
  synonyms: string[];
  domainKeys: string[];
  refs: DbEnrichmentTermRef[];
  confidence: number | null;
  status: DbEnrichmentDomainStatus;
};

const termValues = (term: TermWrite) => ({
  term: term.term,
  definition: term.definition,
  synonymsJson: JSON.stringify(term.synonyms),
  domainKeysJson: JSON.stringify(term.domainKeys),
  refsJson: JSON.stringify(term.refs),
  confidence: term.confidence,
  status: term.status,
});

/** Writes an engine term by its key; a term a person wrote, confirmed or removed is left as it is. */
export const upsertInferredTerm = async (dataSourceId: string, runId: number | null, term: TermWrite): Promise<boolean> => {
  const model = getDbEnrichmentTermModel();
  const termKey = termKeyOf(term.term);
  const existing = await model.findOne({ where: { dataSourceId, termKey } });
  if (existing && existing.get('status') !== 'inferred') return false;
  const values = { ...termValues(term), lastRunId: toDbBigintOrNull(runId), updatedAt: new Date() };
  if (existing) await existing.update(values);
  else await model.create({ dataSourceId, termKey, ...values });
  return true;
};

export const removeTerms = async (dataSourceId: string, ids: number[]): Promise<number> => (
  ids.length === 0 ? 0 : getDbEnrichmentTermModel().destroy({ where: { dataSourceId, id: { [Op.in]: ids }, status: 'inferred' } })
);

export const saveTerm = async (
  dataSourceId: string,
  id: number | null,
  term: TermWrite,
  userId: number | null,
): Promise<DbEnrichmentTerm | null> => {
  const model = getDbEnrichmentTermModel();
  if (id === null) {
    const row = await model.create({ dataSourceId, termKey: termKeyOf(term.term), ...termValues(term), updatedBy: toDbBigintOrNull(userId) });
    return toTerm(row.get({ plain: true }) as DbEnrichmentTermAttributes);
  }
  const row = await model.findOne({ where: { dataSourceId, id } });
  if (!row) return null;
  await row.update({ termKey: termKeyOf(term.term), ...termValues(term), updatedAt: new Date(), updatedBy: toDbBigintOrNull(userId) });
  return toTerm(row.get({ plain: true }) as DbEnrichmentTermAttributes);
};
