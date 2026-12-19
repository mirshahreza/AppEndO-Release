import { Op, type Order, type WhereOptions } from 'sequelize';
import { fromDbBigint, fromDbBigintOrNull, fromDbDate } from '../../db/controlPlaneDbValues';
import type { SampleMockRelationIncludes } from '../../../shared/api/contracts/sample-mock/records';
import type { SampleMockRecordRow } from './sampleMockMapper';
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

type LoadIncludes = Partial<SampleMockRelationIncludes>;

const toBoolean = (value: unknown): boolean => value === true || Number(value) === 1;

const toFloatOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const groupBy = <T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> => {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    const list = grouped.get(id);
    if (list) list.push(row);
    else grouped.set(id, [row]);
  }
  return grouped;
};

const toRecordRow = (row: SampleMockRecordAttributes): SampleMockRecordRow => ({
  id: fromDbBigint(row.id),
  parentId: fromDbBigintOrNull(row.parentId),
  code: row.code,
  title: row.title,
  subtitle: row.subtitle,
  website: row.website,
  photo: row.photo,
  statusId: fromDbBigint(row.statusId),
  ownerId: fromDbBigintOrNull(row.ownerId),
  locked: toBoolean(row.locked),
  active: toBoolean(row.active),
  latitude: toFloatOrNull(row.latitude),
  longitude: toFloatOrNull(row.longitude),
  approvedAt: fromDbDate(row.approvedAt),
  approvedBy: fromDbBigintOrNull(row.approvedBy),
  lockedAt: fromDbDate(row.lockedAt),
  lockedBy: fromDbBigintOrNull(row.lockedBy),
  unlockedAt: fromDbDate(row.unlockedAt),
  unlockedBy: fromDbBigintOrNull(row.unlockedBy),
  createdAt: fromDbDate(row.createdAt),
  createdBy: fromDbBigintOrNull(row.createdBy),
  updatedAt: fromDbDate(row.updatedAt),
  updatedBy: fromDbBigintOrNull(row.updatedBy),
});

/**
 * Loads sample mock records with the requested relations. Each relation is one batched query
 * keyed by the loaded record ids.
 */
export const loadSampleMockRecordRows = async (
  options: { where?: WhereOptions<SampleMockRecordAttributes>; order?: Order },
  includes: LoadIncludes,
): Promise<SampleMockRecordRow[]> => {
  const records = await getSampleMockRecordModel().findAll({
    ...(options.where ? { where: options.where } : {}),
    ...(options.order ? { order: options.order } : {}),
    raw: true,
  });
  if (records.length === 0) return [];

  const rows = records.map(toRecordRow);
  const recordIds = records.map((row) => String(row.id));
  const distinct = (values: Array<string | null>) =>
    [...new Set(values.filter((value): value is string => value !== null).map(String))];

  const [parents, statuses, owners, details, comments, recordTags] = await Promise.all([
    includes.parent
      ? getSampleMockRecordModel().findAll({
        attributes: ['id', 'title', 'code'],
        where: { id: { [Op.in]: distinct(records.map((row) => row.parentId)) } },
        raw: true,
      })
      : [],
    includes.status
      ? getSampleMockStatusModel().findAll({
        where: { id: { [Op.in]: distinct(records.map((row) => row.statusId)) } },
        raw: true,
      })
      : [],
    includes.owner
      ? getSampleMockPersonModel().findAll({
        where: { id: { [Op.in]: distinct(records.map((row) => row.ownerId)) } },
        raw: true,
      })
      : [],
    includes.detail
      ? getSampleMockDetailModel().findAll({ where: { recordId: { [Op.in]: recordIds } }, raw: true })
      : [],
    includes.comments
      ? getSampleMockCommentModel().findAll({
        where: { recordId: { [Op.in]: recordIds } },
        order: [['createdAt', 'ASC'], ['id', 'ASC']],
        raw: true,
      })
      : [],
    includes.tags
      ? getSampleMockRecordTagModel().findAll({ where: { recordId: { [Op.in]: recordIds } }, raw: true })
      : [],
  ]);

  const tags = includes.tags && recordTags.length > 0
    ? await getSampleMockTagModel().findAll({
      where: { id: { [Op.in]: distinct(recordTags.map((link) => link.tagId)) } },
      raw: true,
    })
    : [];

  const parentById = new Map(parents.map((row) => [String(row.id), row]));
  const statusById = new Map(statuses.map((row) => [String(row.id), row]));
  const ownerById = new Map(owners.map((row) => [String(row.id), row]));
  const detailByRecord = new Map(details.map((row) => [String(row.recordId), row]));
  const commentsByRecord = groupBy(comments, (row) => String(row.recordId));
  const tagById = new Map(tags.map((row) => [String(row.id), row]));
  const linksByRecord = groupBy(recordTags, (row) => String(row.recordId));

  return rows.map((row) => {
    const id = String(row.id);
    const next: SampleMockRecordRow = { ...row };
    if (includes.parent) {
      const parent = row.parentId != null ? parentById.get(String(row.parentId)) : undefined;
      next.parent = parent ? { id: fromDbBigint(parent.id), title: parent.title, code: parent.code } : null;
    }
    if (includes.status) {
      const status = statusById.get(String(row.statusId));
      next.status = status ? { id: fromDbBigint(status.id), title: status.title, code: status.code } : null;
    }
    if (includes.owner) {
      const owner = row.ownerId != null ? ownerById.get(String(row.ownerId)) : undefined;
      next.owner = owner
        ? { id: fromDbBigint(owner.id), username: owner.username, displayName: owner.displayName }
        : null;
    }
    if (includes.detail) {
      const detail = detailByRecord.get(id);
      next.detail = detail ? { city: detail.city, note: detail.note } : null;
    }
    if (includes.comments) {
      next.comments = (commentsByRecord.get(id) ?? []).map((comment) => ({ body: comment.body }));
    }
    if (includes.tags) {
      next.recordTags = (linksByRecord.get(id) ?? [])
        .map((link) => ({ tagId: fromDbBigint(link.tagId), tag: tagById.get(String(link.tagId)) }))
        .filter((link): link is { tagId: bigint; tag: NonNullable<typeof link.tag> } => Boolean(link.tag))
        .map((link) => ({ tagId: link.tagId, tag: { slug: link.tag.slug, title: link.tag.title } }));
    }
    return next;
  });
};
