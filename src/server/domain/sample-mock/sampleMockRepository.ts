import type { ChangeReasonPolicy } from '../../../shared/api/contracts/record-events';
import { Op } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { fromDbBigint, toDbBigint, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import type { SampleMockLookupDto, SampleMockRecordDto, SampleMockRelationIncludes } from '../../../shared/api/contracts/sample-mock/records';
import { sampleMockPhotoSrc } from '../../../shared/api/contracts/sample-mock/records';
import {
  emitSampleMockCreatedHistory,
  emitSampleMockDeletedHistory,
  emitSampleMockSnapshotDiff,
  loadSampleMockHistorySnapshot,
} from '../record-events/sampleMockHistory';
import {
  collectSampleMockActorIds,
  computeSampleMockDepths,
  mapSampleMockRecord,
  type SampleMockRecordRow,
} from './sampleMockMapper';
import { loadSampleMockRecordRows } from './sampleMockRecordLoader';
import {
  getSampleMockCommentModel,
  getSampleMockDetailModel,
  getSampleMockPersonModel,
  getSampleMockRecordModel,
  getSampleMockRecordTagModel,
  getSampleMockStatusModel,
  getSampleMockTagModel,
  type SampleMockRecordAttributes,
} from './sampleMockSequelizeModels';
import { HttpError } from '../../errors/HttpError';

const APPROVED_STATUS_CODE = 'approved';
const OPEN_STATUS_CODE = 'open';

const loadPeopleById = async (ids: bigint[]) => {
  if (ids.length === 0) {
    return new Map<string, { id: bigint; username: string; displayName: string }>();
  }
  const people = await getSampleMockPersonModel().findAll({
    attributes: ['id', 'username', 'displayName'],
    where: { id: { [Op.in]: ids.map(toDbBigint) } },
    raw: true,
  });
  return new Map(people.map((person) => [
    String(person.id),
    { id: fromDbBigint(person.id), username: person.username, displayName: person.displayName },
  ]));
};

const mapRows = async (
  rows: SampleMockRecordRow[],
  includes: SampleMockRelationIncludes,
): Promise<SampleMockRecordDto[]> => {
  const peopleById = await loadPeopleById(collectSampleMockActorIds(rows));
  const depths = includes.parent ? computeSampleMockDepths(rows) : new Map<string, number>();
  return rows.map((row) => mapSampleMockRecord(
    row,
    includes,
    peopleById,
    includes.parent ? depths.get(String(row.id)) : undefined,
  ));
};

export const listSampleMockLookups = async (): Promise<{
  statuses: SampleMockLookupDto[];
  people: SampleMockLookupDto[];
  tags: SampleMockLookupDto[];
}> => {
  const [statuses, people, tags] = await Promise.all([
    getSampleMockStatusModel().findAll({ order: [['sortOrder', 'ASC']], raw: true }),
    getSampleMockPersonModel().findAll({ order: [['username', 'ASC']], raw: true }),
    getSampleMockTagModel().findAll({ order: [['title', 'ASC']], raw: true }),
  ]);
  return {
    statuses: statuses.map((row) => ({ id: String(row.id), code: row.code, title: row.title })),
    people: people.map((row) => ({
      id: String(row.id),
      username: row.username,
      title: row.displayName,
    })),
    tags: tags.map((row) => ({ id: String(row.id), slug: row.slug, title: row.title })),
  };
};

export const listSampleMockRecords = async (
  includes: SampleMockRelationIncludes,
): Promise<SampleMockRecordDto[]> => {
  const rows = await loadSampleMockRecordRows({ order: [['sortOrder', 'ASC'], ['code', 'ASC']] }, includes);
  return mapRows(rows, includes);
};

const parseRecordId = (raw: string): bigint => {
  try {
    return BigInt(raw);
  } catch {
    throw new HttpError(400, 'Invalid sample mock record id.');
  }
};

export const getSampleMockRecordById = async (
  rawId: string,
  includes: SampleMockRelationIncludes,
): Promise<SampleMockRecordDto> => {
  const id = parseRecordId(rawId);
  const [row] = await loadSampleMockRecordRows({ where: { id: toDbBigint(id) } }, includes);
  if (!row) {
    throw new HttpError(404, 'Sample mock record was not found.');
  }
  const [mapped] = await mapRows([row], includes);
  return mapped;
};

export const resolveSampleMockActorId = async (username: string): Promise<bigint> => {
  const trimmed = username.trim() || 'admin';
  const people = getSampleMockPersonModel();
  const existing = await people.findOne({ attributes: ['id'], where: { username: trimmed }, raw: true });
  if (existing) {
    return fromDbBigint(existing.id);
  }
  const created = await people.create({
    username: trimmed,
    displayName: trimmed,
  });
  return fromDbBigint(created.get('id'));
};

const optionalString = (value: unknown): string | undefined => {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed || undefined;
};

const optionalBoolean = (value: unknown): boolean | undefined => {
  if (typeof value === 'boolean') {
    return value;
  }
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  return undefined;
};

const optionalNumber = (value: unknown): number | undefined => {
  if (value === '' || value == null) {
    return undefined;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const resolveStatusId = async (status: string | undefined, fallbackCode: string): Promise<bigint> => {
  const token = status?.trim();
  if (token) {
    const match = await getSampleMockStatusModel().findOne({
      attributes: ['id'],
      where: {
        [Op.or]: [
          { code: token.toLowerCase() },
          { title: token },
        ],
      },
      raw: true,
    });
    if (match) {
      return fromDbBigint(match.id);
    }
  }
  const fallback = await getSampleMockStatusModel().findOne({
    attributes: ['id'],
    where: { code: fallbackCode },
    raw: true,
  });
  if (!fallback) {
    throw new HttpError(500, 'Sample mock statuses are not seeded.');
  }
  return fromDbBigint(fallback.id);
};

const resolveOwnerId = async (owner: unknown): Promise<bigint | null> => {
  const token = optionalString(owner);
  if (!token) {
    return null;
  }
  const match = await getSampleMockPersonModel().findOne({
    attributes: ['id'],
    where: {
      [Op.or]: [
        { username: token },
        { displayName: token },
      ],
    },
    raw: true,
  });
  return match ? fromDbBigint(match.id) : null;
};

const asStringArray = (value: unknown): string[] | undefined => {
  if (value === undefined) {
    return undefined;
  }
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value.split(',').map((item) => item.trim()).filter(Boolean);
  }
  return undefined;
};

const slugifyTag = (title: string): string => (
  title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tag'
);

const resolveParentId = async (parent: unknown, excludeId?: bigint): Promise<bigint | null> => {
  const token = optionalString(parent);
  if (!token) {
    return null;
  }
  const match = await getSampleMockRecordModel().findOne({
    attributes: ['id'],
    where: {
      [Op.or]: [
        { title: token },
        { code: token },
      ],
    },
    raw: true,
  });
  if (!match) {
    return null;
  }
  const matchId = fromDbBigint(match.id);
  if (excludeId != null && matchId === excludeId) {
    return null;
  }
  return matchId;
};

const resolveTagIds = async (tags: unknown, actorId: bigint): Promise<bigint[] | undefined> => {
  const titles = asStringArray(tags);
  if (titles === undefined) {
    return undefined;
  }
  const ids: bigint[] = [];
  for (const title of titles) {
    const slug = slugifyTag(title);
    const existing = await getSampleMockTagModel().findOne({
      attributes: ['id'],
      where: { [Op.or]: [{ title }, { slug }] },
      raw: true,
    });
    if (existing) {
      ids.push(fromDbBigint(existing.id));
      continue;
    }
    const created = await getSampleMockTagModel().create({
      title,
      slug,
      createdBy: toDbBigint(actorId),
      updatedBy: toDbBigint(actorId),
    });
    ids.push(fromDbBigint(created.get('id')));
  }
  return [...new Set(ids)];
};

const upsertRecordDetail = async (input: {
  recordId: bigint;
  city: unknown;
  note: unknown;
  actorId: bigint;
}): Promise<void> => {
  if (input.city === undefined && input.note === undefined) {
    return;
  }
  const city = optionalString(input.city);
  const note = typeof input.note === 'string' ? input.note.trim() : undefined;
  const details = getSampleMockDetailModel();
  const recordId = toDbBigint(input.recordId);
  const actor = toDbBigint(input.actorId);
  const existing = await details.findOne({ where: { recordId }, raw: true });
  const nextCity = city ?? existing?.city;
  if (!nextCity) {
    return;
  }
  if (!existing) {
    await details.create({
      recordId,
      city: nextCity,
      note: note || null,
      createdBy: actor,
      updatedBy: actor,
    });
    return;
  }
  await details.update(
    {
      ...(city ? { city } : {}),
      ...(input.note !== undefined ? { note: note || null } : {}),
      updatedBy: actor,
      updatedAt: new Date(),
    },
    { where: { recordId } },
  );
};

const syncRecordTags = async (recordId: bigint, tags: unknown, actorId: bigint): Promise<void> => {
  const tagIds = await resolveTagIds(tags, actorId);
  if (tagIds === undefined) {
    return;
  }
  const links = getSampleMockRecordTagModel();
  await links.destroy({ where: { recordId: toDbBigint(recordId) } });
  if (tagIds.length === 0) {
    return;
  }
  await links.bulkCreate(tagIds.map((tagId) => ({ recordId: toDbBigint(recordId), tagId: toDbBigint(tagId) })));
};

const syncRecordComments = async (recordId: bigint, comments: unknown, actorId: bigint): Promise<void> => {
  const bodies = asStringArray(comments);
  if (bodies === undefined) {
    return;
  }
  const commentModel = getSampleMockCommentModel();
  await commentModel.destroy({ where: { recordId: toDbBigint(recordId) } });
  if (bodies.length === 0) {
    return;
  }
  await commentModel.bulkCreate(bodies.map((body) => ({
    recordId: toDbBigint(recordId),
    body,
    createdBy: toDbBigint(actorId),
    updatedBy: toDbBigint(actorId),
  })));
};

const nextOrderCode = async (): Promise<string> => {
  const latest = await getSampleMockRecordModel().findOne({
    attributes: ['code'],
    where: { code: { [Op.like]: 'ORD-%' } },
    order: [['code', 'DESC']],
    raw: true,
  });
  const last = latest?.code.match(/^ORD-(\d+)$/)?.[1];
  const next = (last ? Number(last) : 0) + 1;
  return `ORD-${String(next).padStart(3, '0')}`;
};

const nextSortOrder = async (): Promise<number> => {
  const latest = await getSampleMockRecordModel().findOne({
    attributes: ['sortOrder'],
    order: [['sortOrder', 'DESC']],
    raw: true,
  });
  return Number(latest?.sortOrder ?? 0) + 1;
};

type SampleMockWritableFields = {
  code?: unknown;
  title?: unknown;
  subtitle?: unknown;
  website?: unknown;
  status?: unknown;
  owner?: unknown;
  parentTitle?: unknown;
  parentId?: unknown;
  city?: unknown;
  detailNote?: unknown;
  tags?: unknown;
  comments?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  active?: unknown;
};

type CreateSampleMockInput = SampleMockWritableFields & {
  actorId: bigint;
};

export const createSampleMockRecord = async (input: CreateSampleMockInput): Promise<SampleMockRecordDto> => {
  const title = optionalString(input.title) || 'New order';
  const code = optionalString(input.code) || await nextOrderCode();
  const records = getSampleMockRecordModel();
  const existing = await records.findOne({ attributes: ['id'], where: { code }, raw: true });
  if (existing) {
    throw new HttpError(409, `Code ${code} is already used.`);
  }
  const statusId = await resolveStatusId(optionalString(input.status), OPEN_STATUS_CODE);
  const firstPerson = await getSampleMockPersonModel().findOne({
    attributes: ['id'],
    order: [['username', 'ASC']],
    raw: true,
  });
  const ownerId = await resolveOwnerId(input.owner)
    ?? (firstPerson ? fromDbBigint(firstPerson.id) : null);
  const count = await records.count();
  const city = optionalString(input.city);
  const note = optionalString(input.detailNote);
  const parentId = await resolveParentId(input.parentTitle ?? input.parentId);
  const actor = toDbBigint(input.actorId);
  const sortOrder = await nextSortOrder();
  const createdId = await getControlPlaneSequelize().transaction(async (transaction) => {
    const row = await records.create({
      code,
      title,
      subtitle: optionalString(input.subtitle) ?? `Customer ${count + 1}`,
      photo: sampleMockPhotoSrc(count + 1),
      website: optionalString(input.website) ?? `https://example.com/orders/${code.toLowerCase()}`,
      statusId: toDbBigint(statusId),
      ownerId: toDbBigintOrNull(ownerId),
      parentId: toDbBigintOrNull(parentId),
      active: optionalBoolean(input.active) ?? true,
      latitude: optionalNumber(input.latitude) ?? null,
      longitude: optionalNumber(input.longitude) ?? null,
      sortOrder,
      createdBy: actor,
      updatedBy: actor,
    }, { transaction });
    const id = fromDbBigint(row.get('id'));
    if (city) {
      await getSampleMockDetailModel().create({
        recordId: toDbBigint(id),
        city,
        note: note || null,
        createdBy: actor,
        updatedBy: actor,
      }, { transaction });
    }
    return id;
  });
  const created = { id: createdId };
  await syncRecordTags(created.id, input.tags, input.actorId);
  await syncRecordComments(created.id, input.comments, input.actorId);
  if (!city && note) {
    await upsertRecordDetail({
      recordId: created.id,
      city: undefined,
      note: input.detailNote,
      actorId: input.actorId,
    });
  }
  const createdDto = await getSampleMockRecordById(String(created.id), {
    parent: true,
    status: true,
    owner: true,
    detail: true,
    comments: true,
    tags: true,
  });
  const snapshot = await loadSampleMockHistorySnapshot(String(created.id));
  if (snapshot) {
    await emitSampleMockCreatedHistory(snapshot);
  }
  return createdDto;
};

export const createSampleMockRecordsBulk = async (input: {
  title?: string;
  actorId: bigint;
}): Promise<SampleMockRecordDto[]> => {
  const stem = String(input.title || '').trim() || 'Bulk order';
  const created: SampleMockRecordDto[] = [];
  for (let index = 1; index <= 3; index += 1) {
    created.push(await createSampleMockRecord({
      title: `${stem} ${index}`,
      actorId: input.actorId,
    }));
  }
  return created;
};

/** Patch values with bigint ids turned into the strings the drivers accept. */
const toRecordValues = (data: Record<string, unknown>): Partial<SampleMockRecordAttributes> => {
  const values: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    values[key] = typeof value === 'bigint' ? toDbBigint(value) : value;
  }
  return values as Partial<SampleMockRecordAttributes>;
};

export const patchSampleMockRecord = async (input: SampleMockWritableFields & {
  id: string;
  actorId: bigint;
  changeReasonPolicy?: ChangeReasonPolicy;
}): Promise<SampleMockRecordDto> => {
  const id = parseRecordId(input.id);
  const existing = await getSampleMockRecordModel().findOne({ attributes: ['id'], where: { id: toDbBigint(id) }, raw: true });
  if (!existing) {
    throw new HttpError(404, 'Sample mock record was not found.');
  }
  const before = await loadSampleMockHistorySnapshot(input.id);
  const data: {
    title?: string;
    subtitle?: string | null;
    website?: string | null;
    statusId?: bigint;
    ownerId?: bigint | null;
    parentId?: bigint | null;
    active?: boolean;
    latitude?: number | null;
    longitude?: number | null;
    updatedBy: bigint;
    updatedAt: Date;
    approvedAt?: Date | null;
    approvedBy?: bigint | null;
  } = {
    updatedBy: input.actorId,
    updatedAt: new Date(),
  };
  const title = optionalString(input.title);
  if (title) {
    data.title = title;
  }
  const subtitle = optionalString(input.subtitle);
  if (subtitle) {
    data.subtitle = subtitle;
  }
  const website = optionalString(input.website);
  if (website) {
    data.website = website;
  }
  const status = optionalString(input.status);
  if (status) {
    data.statusId = await resolveStatusId(status, OPEN_STATUS_CODE);
    const approved = status === 'Approved' || status.toLowerCase() === APPROVED_STATUS_CODE
      || status === 'Shipped'
      || status.toLowerCase() === 'shipped';
    if (approved) {
      data.approvedAt = new Date();
      data.approvedBy = input.actorId;
    }
  }
  if (optionalString(input.owner)) {
    const ownerId = await resolveOwnerId(input.owner);
    if (ownerId) {
      data.ownerId = ownerId;
    }
  }
  const active = optionalBoolean(input.active);
  if (active !== undefined) {
    data.active = active;
  }
  const latitude = optionalNumber(input.latitude);
  if (latitude !== undefined) {
    data.latitude = latitude;
  }
  const longitude = optionalNumber(input.longitude);
  if (longitude !== undefined) {
    data.longitude = longitude;
  }
  if (typeof input.parentTitle === 'string' || typeof input.parentId === 'string') {
    data.parentId = await resolveParentId(input.parentTitle ?? input.parentId, id);
  }
  await getSampleMockRecordModel().update(toRecordValues(data), { where: { id: toDbBigint(id) } });
  await upsertRecordDetail({
    recordId: id,
    city: input.city,
    note: input.detailNote,
    actorId: input.actorId,
  });
  await syncRecordTags(id, input.tags, input.actorId);
  await syncRecordComments(id, input.comments, input.actorId);
  const after = await loadSampleMockHistorySnapshot(input.id);
  if (before && after) {
    await emitSampleMockSnapshotDiff(before, after, { policy: input.changeReasonPolicy });
  }
  return getSampleMockRecordById(input.id, {
    parent: true,
    status: true,
    owner: true,
    detail: true,
    comments: true,
    tags: true,
  });
};

export const approveSampleMockRecord = async (input: {
  id: string;
  status?: unknown;
  actorId: bigint;
  changeReasonPolicy?: ChangeReasonPolicy;
}): Promise<SampleMockRecordDto> => {
  const nextStatus = typeof input.status === 'string' && input.status.trim()
    ? input.status.trim()
    : 'Approved';
  return patchSampleMockRecord({
    id: input.id,
    status: nextStatus,
    actorId: input.actorId,
    changeReasonPolicy: input.changeReasonPolicy,
  });
};

export const lockSampleMockRecord = async (input: {
  id: string;
  locked?: unknown;
  actorId: bigint;
  changeReasonPolicy?: ChangeReasonPolicy;
}): Promise<SampleMockRecordDto> => {
  const id = parseRecordId(input.id);
  const existing = await getSampleMockRecordModel().findOne({
    attributes: ['id', 'locked'],
    where: { id: toDbBigint(id) },
    raw: true,
  });
  if (!existing) {
    throw new HttpError(404, 'Sample mock record was not found.');
  }
  const before = await loadSampleMockHistorySnapshot(input.id);
  const currentlyLocked = existing.locked === true || Number(existing.locked) === 1;
  const nextLocked = typeof input.locked === 'boolean' ? input.locked : !currentlyLocked;
  const now = new Date();
  const actor = toDbBigint(input.actorId);
  await getSampleMockRecordModel().update(
    nextLocked
      ? {
        locked: true,
        lockedAt: now,
        lockedBy: actor,
        unlockedAt: null,
        unlockedBy: null,
        updatedAt: now,
        updatedBy: actor,
      }
      : {
        locked: false,
        unlockedAt: now,
        unlockedBy: actor,
        updatedAt: now,
        updatedBy: actor,
      },
    { where: { id: toDbBigint(id) } },
  );
  const after = await loadSampleMockHistorySnapshot(input.id);
  if (before && after) {
    await emitSampleMockSnapshotDiff(before, after, { policy: input.changeReasonPolicy });
  }
  return getSampleMockRecordById(input.id, {
    parent: true,
    status: true,
    owner: true,
    detail: true,
    comments: true,
    tags: true,
  });
};

export const deleteSampleMockRecord = async (
  rawId: string,
  changeReasonPolicy?: ChangeReasonPolicy,
): Promise<void> => {
  const id = parseRecordId(rawId);
  const records = getSampleMockRecordModel();
  const existing = await records.findOne({ attributes: ['id'], where: { id: toDbBigint(id) }, raw: true });
  if (!existing) {
    throw new HttpError(404, 'Sample mock record was not found.');
  }
  await emitSampleMockDeletedHistory(rawId, changeReasonPolicy);
  await records.destroy({ where: { id: toDbBigint(id) } });
};
