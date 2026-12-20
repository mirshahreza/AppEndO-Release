import { Op } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { fromDbDate, fromDbId, fromDbIdOrNull, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import { getDbEnrichmentItemModel, type DbEnrichmentItemAttributes } from './dbEnrichmentSequelizeModels';
import type {
  DbEnrichmentColumnKnowledge,
  DbEnrichmentColumnProfile,
  DbEnrichmentConfidenceBasis,
  DbEnrichmentDefinitionInsight,
  DbEnrichmentItemKind,
  DbEnrichmentItemStatus,
  DbEnrichmentKnowledge,
  DbEnrichmentObjectRef,
  DbEnrichmentObjectSummary,
  DbEnrichmentObjectType,
  DbEnrichmentParameterKnowledge,
  DbEnrichmentRelationKnowledge,
  DbEnrichmentRelationMethod,
} from '../../../shared/api/contracts/db-enrichment';

/**
 * #112 — the knowledge store: one row per object and per column, parameter and relation of it.
 * Harvest writes structure (details) and keeps meaning that is still valid; describe and human
 * answers write meaning (description, confidence, status).
 */

export type DbEnrichmentObjectDetails = {
  rowCount?: number | null;
  queryExecutions?: number;
  definition?: string | null;
  parentObject?: string | null;
  existingComment?: string | null;
  dependsOn?: DbEnrichmentObjectRef[];
  usedBy?: DbEnrichmentObjectRef[];
  definitionInsight?: DbEnrichmentDefinitionInsight;
};

export type DbEnrichmentColumnDetails = {
  dataType?: string;
  isPrimaryKey?: boolean;
  nullable?: boolean;
  ordinal?: number;
  existingComment?: string | null;
  profile?: DbEnrichmentColumnProfile;
  valueGlossary?: Array<{ value: string; meaning: string }>;
  sampledAt?: string;
};

export type DbEnrichmentParameterDetails = {
  dataType?: string;
  ordinal?: number;
};

export type DbEnrichmentRelationDetails = {
  fromColumn: string;
  toTable: string;
  toColumn: string;
  source: 'declared' | 'inferred';
  methods?: DbEnrichmentRelationMethod[];
  inclusionRatio?: number | null;
};

export type DbEnrichmentItemDetails =
  | DbEnrichmentObjectDetails
  | DbEnrichmentColumnDetails
  | DbEnrichmentParameterDetails
  | DbEnrichmentRelationDetails;

export type DbEnrichmentEvidence = { basis: string; note?: string };

export type DbEnrichmentItem = {
  id: number;
  dataSourceId: string;
  itemKind: DbEnrichmentItemKind;
  objectType: DbEnrichmentObjectType;
  objectName: string;
  itemName: string;
  description: string | null;
  details: Record<string, unknown>;
  evidence: DbEnrichmentEvidence[];
  confidence: number | null;
  confidenceBasis: DbEnrichmentConfidenceBasis | null;
  status: DbEnrichmentItemStatus;
  importance: number | null;
  definitionHash: string | null;
  staleSince: string | null;
  lastRunId: number | null;
  updatedAt: string | null;
};

/** What harvest wants a row to be; meaning fields are the harvest default, used only when no better meaning is kept. */
export type DbEnrichmentItemInput = {
  itemKind: DbEnrichmentItemKind;
  itemName: string;
  details: Record<string, unknown>;
  description: string | null;
  confidence: number | null;
  confidenceBasis: DbEnrichmentConfidenceBasis | null;
  status: DbEnrichmentItemStatus;
  evidence: DbEnrichmentEvidence[];
};

export const relationItemName = (relation: { fromColumn: string; toTable: string; toColumn: string }): string => (
  `${relation.fromColumn}->${relation.toTable}.${relation.toColumn}`.slice(0, 256)
);

const parseJson = <T>(raw: string | null | undefined, fallback: T): T => {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return (parsed ?? fallback) as T;
  } catch {
    return fallback;
  }
};

const toIso = (value: unknown): string | null => fromDbDate(value)?.toISOString() ?? null;

const mapItem = (row: DbEnrichmentItemAttributes): DbEnrichmentItem => ({
  id: fromDbId(row.id),
  dataSourceId: row.dataSourceId,
  itemKind: row.itemKind as DbEnrichmentItemKind,
  objectType: row.objectType as DbEnrichmentObjectType,
  objectName: row.objectName,
  itemName: row.itemName ?? '',
  description: row.description,
  details: parseJson<Record<string, unknown>>(row.detailsJson, {}),
  evidence: parseJson<DbEnrichmentEvidence[]>(row.evidenceJson, []),
  confidence: row.confidence == null ? null : Number(row.confidence),
  confidenceBasis: (row.confidenceBasis as DbEnrichmentConfidenceBasis | null) ?? null,
  status: row.status as DbEnrichmentItemStatus,
  importance: row.importance == null ? null : Number(row.importance),
  definitionHash: row.definitionHash,
  staleSince: toIso(row.staleSince),
  lastRunId: fromDbIdOrNull(row.lastRunId),
  updatedAt: toIso(row.updatedAt),
});

const itemKey = (kind: string, name: string): string => `${kind}\u0000${name}`;

/** Meaning a person gave stays whatever the definition does. */
const isHumanStatus = (status: string): boolean => status === 'human' || status === 'verified';

/** Detail keys that hold meaning (not structure): kept with the description when it is kept. */
const MEANING_DETAIL_KEYS = ['valueGlossary', 'sampledAt', 'definitionInsight'] as const;

/** Relations the relate stage inferred: harvest leaves them alone, `syncInferredRelations` owns them. */
const isInferredRelationRow = (row: Pick<DbEnrichmentItemAttributes, 'itemKind' | 'detailsJson'>): boolean => (
  row.itemKind === 'RELATION' && parseJson<{ source?: string }>(row.detailsJson, {}).source === 'inferred'
);

const COMPARED_FIELDS = [
  'description', 'detailsJson', 'evidenceJson', 'confidence', 'confidenceBasis', 'status', 'importance', 'definitionHash',
] as const;

/** At thousands of tables most rows do not change between runs: those are not written again. */
const isSameRow = (existing: DbEnrichmentItemAttributes, next: Partial<DbEnrichmentItemAttributes>): boolean => (
  existing.staleSince == null
  && COMPARED_FIELDS.every((field) => {
    if (!(field in next)) return true;
    const before = existing[field] ?? null;
    const after = next[field] ?? null;
    return typeof before === 'number' || typeof after === 'number'
      ? (before === null ? null : Number(before)) === (after === null ? null : Number(after))
      : before === after;
  })
);

/**
 * Writes one object's rows from a harvest. A row's meaning survives when a person gave it, or when
 * the object's definition hash did not change and the engine's description is better than the
 * harvest default. Rows that are no longer in the object are deleted, unless a person described
 * them: those are kept and marked stale.
 */
export const syncObjectItems = async (input: {
  dataSourceId: string;
  objectType: DbEnrichmentObjectType;
  objectName: string;
  definitionHash: string;
  importance: number | null;
  outOfScope: boolean;
  runId: number;
  items: DbEnrichmentItemInput[];
}): Promise<{ changed: boolean; missingProfile: boolean }> => {
  const model = getDbEnrichmentItemModel();
  const now = new Date();
  const where = { dataSourceId: input.dataSourceId, objectType: input.objectType, objectName: input.objectName };
  let changed = false;
  let missingProfile = false;
  await getControlPlaneSequelize().transaction(async (transaction) => {
    const existingRows = await model.findAll({ where, raw: true, transaction });
    const existingByKey = new Map(existingRows.map((row) => [itemKey(row.itemKind, row.itemName ?? ''), row]));
    const objectRow = existingByKey.get(itemKey('OBJECT', ''));
    changed = !objectRow || objectRow.definitionHash !== input.definitionHash;
    const seen = new Set<string>();
    const toCreate: Array<Partial<DbEnrichmentItemAttributes>> = [];

    for (const item of input.items) {
      const key = itemKey(item.itemKind, item.itemName);
      seen.add(key);
      const existing = existingByKey.get(key);
      const harvestStatus: DbEnrichmentItemStatus = input.outOfScope ? 'out-of-scope' : item.status;
      if (!existing) {
        if (item.itemKind === 'COLUMN') missingProfile = true;
        toCreate.push({
          dataSourceId: input.dataSourceId,
          itemKind: item.itemKind,
          objectType: input.objectType,
          objectName: input.objectName,
          itemName: item.itemName,
          description: item.description,
          detailsJson: JSON.stringify(item.details),
          evidenceJson: JSON.stringify(item.evidence),
          confidence: item.confidence,
          confidenceBasis: item.confidenceBasis,
          status: harvestStatus,
          importance: input.importance,
          definitionHash: input.definitionHash,
          lastRunId: toDbBigintOrNull(input.runId),
          createdAt: now,
          updatedAt: now,
        });
        continue;
      }

      const previousDetails = parseJson<Record<string, unknown>>(existing.detailsJson, {});
      const keepHuman = isHumanStatus(existing.status);
      // An unsettled row stays unsettled (its open question still applies) until the definition changes.
      const keepInferred = !changed
        && !input.outOfScope
        && (existing.status === 'needs-review' || (
          existing.status === 'inferred'
          && Boolean(existing.description)
          && (existing.confidence ?? 0) >= (item.confidence ?? 0)
        ));
      const keepMeaning = keepHuman || keepInferred;
      const details: Record<string, unknown> = { ...item.details };
      // The column profile stays until the profile stage measures the column again.
      if (previousDetails.profile !== undefined) details.profile = previousDetails.profile;
      else if (item.itemKind === 'COLUMN') missingProfile = true;
      // #112 Phase 3 — what a reviewer said stays until a person changes it.
      if (previousDetails.reviewHint !== undefined) details.reviewHint = previousDetails.reviewHint;
      if (keepMeaning) {
        for (const detailKey of MEANING_DETAIL_KEYS) {
          if (previousDetails[detailKey] !== undefined) details[detailKey] = previousDetails[detailKey];
        }
      }
      const next: Partial<DbEnrichmentItemAttributes> = keepMeaning
        ? {
          detailsJson: JSON.stringify(details),
          status: keepHuman ? existing.status : (input.outOfScope ? 'out-of-scope' : existing.status),
          importance: input.importance,
          definitionHash: input.definitionHash,
          staleSince: null,
          lastRunId: toDbBigintOrNull(input.runId),
          updatedAt: now,
        }
        : {
          description: item.description,
          detailsJson: JSON.stringify(details),
          evidenceJson: JSON.stringify(item.evidence),
          confidence: item.confidence,
          confidenceBasis: item.confidenceBasis,
          status: harvestStatus,
          importance: input.importance,
          definitionHash: input.definitionHash,
          staleSince: null,
          lastRunId: toDbBigintOrNull(input.runId),
          updatedAt: now,
        };
      if (!isSameRow(existing, next)) {
        await model.update(next, { where: { id: existing.id }, transaction });
      }
    }

    if (toCreate.length > 0) {
      await model.bulkCreate(toCreate as never[], { transaction });
    }

    const gone = existingRows.filter((row) => !seen.has(itemKey(row.itemKind, row.itemName ?? '')) && !isInferredRelationRow(row));
    const goneHuman = gone.filter((row) => isHumanStatus(row.status));
    const goneOther = gone.filter((row) => !isHumanStatus(row.status));
    if (goneOther.length > 0) {
      await model.destroy({ where: { id: { [Op.in]: goneOther.map((row) => row.id) } }, transaction });
    }
    if (goneHuman.length > 0) {
      await model.update(
        { staleSince: now, updatedAt: now },
        { where: { id: { [Op.in]: goneHuman.map((row) => row.id) }, staleSince: null }, transaction },
      );
    }
  });
  return { changed, missingProfile };
};

/** Deletes the rows of objects the database no longer has; rows a person described are kept and marked stale. */
export const removeMissingObjects = async (
  dataSourceId: string,
  present: Array<{ objectType: DbEnrichmentObjectType; objectName: string }>,
): Promise<number> => {
  const model = getDbEnrichmentItemModel();
  const presentKeys = new Set(present.map((object) => `${object.objectType}:${object.objectName}`));
  const objects = await model.findAll({
    attributes: ['objectType', 'objectName'],
    where: { dataSourceId, itemKind: 'OBJECT' },
    raw: true,
  });
  const missing = objects.filter((object) => !presentKeys.has(`${object.objectType}:${object.objectName}`));
  const now = new Date();
  for (const object of missing) {
    const where = { dataSourceId, objectType: object.objectType, objectName: object.objectName };
    await model.destroy({ where: { ...where, status: { [Op.notIn]: ['human', 'verified'] } } });
    await model.update({ staleSince: now, updatedAt: now }, { where: { ...where, staleSince: null } });
  }
  return missing.length;
};

/**
 * #112 Phase 2 — writes the relations the relate stage inferred, for the whole data source at once:
 * new ones are created, changed ones updated, ones no longer found deleted. A relation a person
 * confirmed or wrote is never overwritten; if it is no longer found it is kept and marked stale.
 */
export const syncInferredRelations = async (input: {
  dataSourceId: string;
  runId: number;
  relations: Array<{ objectName: string; importance: number | null; definitionHash: string | null; item: DbEnrichmentItemInput }>;
}): Promise<{ created: number; updated: number; removed: number }> => {
  const model = getDbEnrichmentItemModel();
  const now = new Date();
  let created = 0;
  let updated = 0;
  let removed = 0;
  await getControlPlaneSequelize().transaction(async (transaction) => {
    const rows = (await model.findAll({
      where: { dataSourceId: input.dataSourceId, itemKind: 'RELATION', objectType: 'TABLE' },
      raw: true,
      transaction,
    })).filter(isInferredRelationRow);
    const byKey = new Map(rows.map((row) => [`${row.objectName.toLowerCase()}\u0000${row.itemName ?? ''}`, row]));
    const seen = new Set<string>();
    const toCreate: Array<Partial<DbEnrichmentItemAttributes>> = [];
    for (const relation of input.relations) {
      const key = `${relation.objectName.toLowerCase()}\u0000${relation.item.itemName}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const existing = byKey.get(key);
      const fields: Partial<DbEnrichmentItemAttributes> = {
        description: relation.item.description,
        detailsJson: JSON.stringify(relation.item.details),
        evidenceJson: JSON.stringify(relation.item.evidence),
        confidence: relation.item.confidence,
        confidenceBasis: relation.item.confidenceBasis,
        status: relation.item.status,
        importance: relation.importance,
        definitionHash: relation.definitionHash,
      };
      if (!existing) {
        toCreate.push({
          ...fields,
          dataSourceId: input.dataSourceId,
          itemKind: 'RELATION',
          objectType: 'TABLE',
          objectName: relation.objectName,
          itemName: relation.item.itemName,
          lastRunId: toDbBigintOrNull(input.runId),
          createdAt: now,
          updatedAt: now,
        });
        continue;
      }
      if (isHumanStatus(existing.status)) {
        if (existing.staleSince != null) {
          await model.update({ staleSince: null, updatedAt: now }, { where: { id: existing.id }, transaction });
        }
        continue;
      }
      if (!isSameRow(existing, fields)) {
        await model.update({ ...fields, staleSince: null, lastRunId: toDbBigintOrNull(input.runId), updatedAt: now }, { where: { id: existing.id }, transaction });
        updated += 1;
      }
    }
    if (toCreate.length > 0) {
      await model.bulkCreate(toCreate as never[], { transaction });
      created = toCreate.length;
    }
    const gone = rows.filter((row) => !seen.has(`${row.objectName.toLowerCase()}\u0000${row.itemName ?? ''}`));
    const goneOther = gone.filter((row) => !isHumanStatus(row.status));
    const goneHuman = gone.filter((row) => isHumanStatus(row.status) && row.staleSince == null);
    if (goneOther.length > 0) {
      await model.destroy({ where: { id: { [Op.in]: goneOther.map((row) => row.id) } }, transaction });
      removed = goneOther.length;
    }
    if (goneHuman.length > 0) {
      await model.update({ staleSince: now, updatedAt: now }, { where: { id: { [Op.in]: goneHuman.map((row) => row.id) } }, transaction });
    }
  });
  return { created, updated, removed };
};

export const listItemsForObject = async (
  dataSourceId: string,
  objectType: DbEnrichmentObjectType,
  objectName: string,
): Promise<DbEnrichmentItem[]> => {
  const rows = await getDbEnrichmentItemModel().findAll({ where: { dataSourceId, objectType, objectName }, raw: true });
  return rows.map(mapItem);
};

export const listItemsForDataSource = async (
  dataSourceId: string,
  options?: { kinds?: DbEnrichmentItemKind[]; objectTypes?: DbEnrichmentObjectType[] },
): Promise<DbEnrichmentItem[]> => {
  const rows = await getDbEnrichmentItemModel().findAll({
    where: {
      dataSourceId,
      ...(options?.kinds ? { itemKind: { [Op.in]: options.kinds } } : {}),
      ...(options?.objectTypes ? { objectType: { [Op.in]: options.objectTypes } } : {}),
    },
    raw: true,
  });
  return rows.map(mapItem);
};

/** Writes meaning onto one row (describe results, human answers); details are merged, not replaced. */
export const updateItemMeaning = async (input: {
  dataSourceId: string;
  itemKind: DbEnrichmentItemKind;
  objectType: DbEnrichmentObjectType;
  objectName: string;
  itemName: string;
  description: string | null;
  confidence: number | null;
  confidenceBasis: DbEnrichmentConfidenceBasis | null;
  status: DbEnrichmentItemStatus;
  evidence?: DbEnrichmentEvidence[];
  detailsPatch?: Record<string, unknown>;
  runId?: number | null;
  updatedBy?: number | null;
}): Promise<boolean> => {
  const model = getDbEnrichmentItemModel();
  const where = {
    dataSourceId: input.dataSourceId,
    itemKind: input.itemKind,
    objectType: input.objectType,
    objectName: input.objectName,
    itemName: input.itemName,
  };
  const existing = await model.findOne({ where, raw: true });
  if (!existing) return false;
  const details = { ...parseJson<Record<string, unknown>>(existing.detailsJson, {}), ...(input.detailsPatch ?? {}) };
  await model.update({
    description: input.description,
    confidence: input.confidence,
    confidenceBasis: input.confidenceBasis,
    status: input.status,
    detailsJson: JSON.stringify(details),
    ...(input.evidence ? { evidenceJson: JSON.stringify(input.evidence) } : {}),
    ...(input.runId !== undefined ? { lastRunId: toDbBigintOrNull(input.runId) } : {}),
    ...(input.updatedBy !== undefined ? { updatedBy: toDbBigintOrNull(input.updatedBy) } : {}),
    updatedAt: new Date(),
  }, { where: { id: existing.id } });
  return true;
};

/**
 * #112 Phase 3 — a person put an object out of scope: the object and every row of it a person did
 * not write or confirm become out of scope. Returns the rows as they were before.
 */
export const markObjectOutOfScope = async (
  dataSourceId: string,
  objectType: DbEnrichmentObjectType,
  objectName: string,
): Promise<DbEnrichmentItem[]> => {
  const model = getDbEnrichmentItemModel();
  const rows = (await model.findAll({ where: { dataSourceId, objectType, objectName }, raw: true })).map(mapItem);
  const changed = rows.filter((row) => row.status !== 'out-of-scope' && (row.itemKind === 'OBJECT' || !isHumanStatus(row.status)));
  if (changed.length > 0) {
    await model.update(
      { status: 'out-of-scope', updatedAt: new Date() },
      { where: { id: { [Op.in]: changed.map((row) => String(row.id)) } } },
    );
  }
  return changed;
};

/** Merges structural details (such as a column profile) into rows without touching their meaning. */
export const patchItemDetails = async (
  dataSourceId: string,
  objectType: DbEnrichmentObjectType,
  objectName: string,
  patches: Array<{ itemKind: DbEnrichmentItemKind; itemName: string; patch: Record<string, unknown> }>,
): Promise<void> => {
  if (patches.length === 0) return;
  const model = getDbEnrichmentItemModel();
  await getControlPlaneSequelize().transaction(async (transaction) => {
    const rows = await model.findAll({ where: { dataSourceId, objectType, objectName }, raw: true, transaction });
    const byKey = new Map(rows.map((row) => [itemKey(row.itemKind, row.itemName ?? ''), row]));
    for (const entry of patches) {
      const row = byKey.get(itemKey(entry.itemKind, entry.itemName));
      if (!row) continue;
      const details = { ...parseJson<Record<string, unknown>>(row.detailsJson, {}), ...entry.patch };
      await model.update({ detailsJson: JSON.stringify(details), updatedAt: new Date() }, { where: { id: row.id }, transaction });
    }
  });
};

/** Minimal rows for the metrics: kind, type, status, confidence and importance only. */
export const listItemMetricRows = async (dataSourceId: string): Promise<Array<{
  itemKind: DbEnrichmentItemKind;
  objectType: DbEnrichmentObjectType;
  objectName: string;
  status: DbEnrichmentItemStatus;
  confidence: number | null;
  importance: number | null;
}>> => {
  const rows = await getDbEnrichmentItemModel().findAll({
    attributes: ['itemKind', 'objectType', 'objectName', 'status', 'confidence', 'importance'],
    where: { dataSourceId },
    raw: true,
  });
  return rows.map((row) => ({
    itemKind: row.itemKind as DbEnrichmentItemKind,
    objectType: row.objectType as DbEnrichmentObjectType,
    objectName: row.objectName,
    status: row.status as DbEnrichmentItemStatus,
    confidence: row.confidence == null ? null : Number(row.confidence),
    importance: row.importance == null ? null : Number(row.importance),
  }));
};

const toColumnKnowledge = (item: DbEnrichmentItem): DbEnrichmentColumnKnowledge => {
  const details = item.details as DbEnrichmentColumnDetails;
  return {
    columnName: item.itemName,
    dataType: details.dataType,
    isPrimaryKey: details.isPrimaryKey,
    nullable: details.nullable,
    meaning: item.description ?? '',
    confidence: item.confidence ?? 0,
    confidenceBasis: item.confidenceBasis ?? 'unresolved',
    status: item.status,
    valueGlossary: details.valueGlossary,
    sampledAt: details.sampledAt,
    profile: details.profile,
    existingComment: details.existingComment ?? undefined,
    evidence: item.evidence,
  };
};

const toParameterKnowledge = (item: DbEnrichmentItem): DbEnrichmentParameterKnowledge => ({
  name: item.itemName,
  dataType: String((item.details as DbEnrichmentParameterDetails).dataType ?? ''),
  meaning: item.description ?? '',
  confidence: item.confidence ?? 0,
  confidenceBasis: item.confidenceBasis,
  status: item.status,
  evidence: item.evidence,
});

const toRelationKnowledge = (item: DbEnrichmentItem): DbEnrichmentRelationKnowledge => {
  const details = item.details as DbEnrichmentRelationDetails;
  return {
    fromColumn: details.fromColumn,
    toTable: details.toTable,
    toColumn: details.toColumn,
    intent: item.description ?? `references ${details.toTable}.${details.toColumn}`,
    confidence: item.confidence ?? 0,
    source: details.source,
    ...(details.methods ? { methods: details.methods } : {}),
    ...(details.inclusionRatio !== undefined ? { inclusionRatio: details.inclusionRatio } : {}),
    status: item.status,
    evidence: item.evidence,
  };
};

const byOrdinal = (a: DbEnrichmentItem, b: DbEnrichmentItem): number => (
  Number((a.details as { ordinal?: number }).ordinal ?? 0) - Number((b.details as { ordinal?: number }).ordinal ?? 0)
);

/** Builds per-object knowledge from rows (rows of many objects may be mixed). */
export const assembleKnowledge = (items: DbEnrichmentItem[]): DbEnrichmentKnowledge[] => {
  const groups = new Map<string, DbEnrichmentItem[]>();
  for (const item of items) {
    const key = `${item.objectType}:${item.objectName}`;
    const group = groups.get(key);
    if (group) group.push(item); else groups.set(key, [item]);
  }
  const result: DbEnrichmentKnowledge[] = [];
  for (const group of groups.values()) {
    const object = group.find((item) => item.itemKind === 'OBJECT');
    if (!object) continue;
    const details = object.details as DbEnrichmentObjectDetails;
    const updatedAt = group.reduce<string | null>((latest, item) => (
      item.updatedAt && (!latest || item.updatedAt > latest) ? item.updatedAt : latest
    ), null);
    result.push({
      dataSourceId: object.dataSourceId,
      objectType: object.objectType,
      objectName: object.objectName,
      tablePurpose: object.description,
      tableConfidence: object.confidence,
      objectConfidenceBasis: object.confidenceBasis,
      objectEvidence: object.evidence,
      status: object.status,
      importance: object.importance,
      rowCount: details.rowCount ?? null,
      queryExecutions: details.queryExecutions ? details.queryExecutions : null,
      definition: details.definition ?? null,
      parentObject: details.parentObject ?? null,
      existingComment: details.existingComment ?? null,
      dependsOn: details.dependsOn ?? [],
      usedBy: details.usedBy ?? [],
      columns: group.filter((item) => item.itemKind === 'COLUMN').sort(byOrdinal).map(toColumnKnowledge),
      parameters: group.filter((item) => item.itemKind === 'PARAMETER').sort(byOrdinal).map(toParameterKnowledge),
      relations: group.filter((item) => item.itemKind === 'RELATION').map(toRelationKnowledge),
      definitionInsight: details.definitionInsight ?? null,
      definitionHash: object.definitionHash,
      lastEnrichedRunId: object.lastRunId,
      staleSince: object.staleSince,
      updatedAt,
    });
  }
  return result.sort((a, b) => a.objectType.localeCompare(b.objectType) || a.objectName.localeCompare(b.objectName));
};

export const listKnowledgeForDataSource = async (dataSourceId: string): Promise<DbEnrichmentKnowledge[]> => (
  assembleKnowledge(await listItemsForDataSource(dataSourceId))
);

export const getKnowledgeForObject = async (
  dataSourceId: string,
  objectType: DbEnrichmentObjectType,
  objectName: string,
): Promise<DbEnrichmentKnowledge | undefined> => (
  assembleKnowledge(await listItemsForObject(dataSourceId, objectType, objectName))[0]
);

const DESCRIBED_STATUSES = new Set<DbEnrichmentItemStatus>(['inferred', 'verified', 'human']);

export const isDescribedStatus = (status: DbEnrichmentItemStatus): boolean => DESCRIBED_STATUSES.has(status);

/** The explorer list: one entry per object with how many of its columns or parameters are described. */
export const listObjectSummaries = async (dataSourceId: string): Promise<DbEnrichmentObjectSummary[]> => {
  const rows = await getDbEnrichmentItemModel().findAll({
    attributes: ['itemKind', 'objectType', 'objectName', 'description', 'confidence', 'status', 'importance', 'detailsJson'],
    where: { dataSourceId, itemKind: { [Op.in]: ['OBJECT', 'COLUMN', 'PARAMETER'] } },
    raw: true,
  });
  const summaries = new Map<string, DbEnrichmentObjectSummary>();
  const children = new Map<string, { total: number; described: number }>();
  for (const row of rows) {
    const key = `${row.objectType}:${row.objectName}`;
    if (row.itemKind === 'OBJECT') {
      const details = parseJson<DbEnrichmentObjectDetails>(row.detailsJson, {});
      summaries.set(key, {
        objectType: row.objectType as DbEnrichmentObjectType,
        objectName: row.objectName,
        tablePurpose: row.description,
        tableConfidence: row.confidence == null ? null : Number(row.confidence),
        status: row.status as DbEnrichmentItemStatus,
        importance: row.importance == null ? null : Number(row.importance),
        rowCount: details.rowCount ?? null,
        childCount: 0,
        childDescribedCount: 0,
      });
      continue;
    }
    const count = children.get(key) ?? { total: 0, described: 0 };
    count.total += 1;
    if (isDescribedStatus(row.status as DbEnrichmentItemStatus)) count.described += 1;
    children.set(key, count);
  }
  for (const [key, summary] of summaries) {
    const count = children.get(key);
    if (count) {
      summary.childCount = count.total;
      summary.childDescribedCount = count.described;
    }
  }
  return [...summaries.values()].sort((a, b) => (
    (b.importance ?? 0) - (a.importance ?? 0) || a.objectName.localeCompare(b.objectName)
  ));
};
