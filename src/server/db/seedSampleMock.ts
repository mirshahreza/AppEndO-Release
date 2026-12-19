import type { Model, ModelStatic, WhereOptions } from 'sequelize';
import { updateOrCreateRow } from './controlPlaneTableModel';
import {
  getSampleMockCommentModel,
  getSampleMockDetailModel,
  getSampleMockPersonModel,
  getSampleMockRecordModel,
  getSampleMockRecordTagModel,
  getSampleMockStatusModel,
  getSampleMockTagModel,
} from '../domain/sample-mock/sampleMockSequelizeModels';
import { sampleMockPhotoSrc } from '../../shared/api/contracts/sample-mock/records';
import { seedSampleMockRecordEvents } from '../domain/record-events/sampleMockHistory';

const PEOPLE = [
  { username: 'admin', displayName: 'Admin', email: 'admin@example.com' },
  { username: 'nina.vale', displayName: 'Nina Vale', email: 'nina.vale@example.com' },
  { username: 'sam.rivera', displayName: 'Sam Rivera', email: 'sam.rivera@example.com' },
  { username: 'jordan.lee', displayName: 'Jordan Lee', email: 'jordan.lee@example.com' },
] as const;

const STATUSES = [
  { code: 'open', title: 'Open', sortOrder: 1 },
  { code: 'approved', title: 'Approved', sortOrder: 2 },
  { code: 'shipped', title: 'Shipped', sortOrder: 3 },
] as const;

const TAGS = [
  { slug: 'urgent', title: 'Urgent' },
  { slug: 'billing', title: 'Billing' },
  { slug: 'north', title: 'North' },
  { slug: 'west', title: 'West' },
  { slug: 'vip', title: 'VIP' },
  { slug: 'archive', title: 'Archive' },
] as const;

const CITIES = ['North Harbor', 'West Ridge', 'East Bay', 'South Dock'] as const;
const CITY_COORDS: Record<(typeof CITIES)[number], { lat: number; lng: number }> = {
  'North Harbor': { lat: 35.6892, lng: 51.389 },
  'West Ridge': { lat: 41.0082, lng: 28.9784 },
  'East Bay': { lat: 25.2048, lng: 55.2708 },
  'South Dock': { lat: 30.0444, lng: 31.2357 },
};

const coordsForIndex = (index: number): { latitude: number; longitude: number } => {
  const city = CITIES[index % CITIES.length];
  const origin = CITY_COORDS[city];
  return {
    latitude: Number((origin.lat + ((index % 9) - 4) * 0.04).toFixed(5)),
    longitude: Number((origin.lng + ((index % 7) - 3) * 0.04).toFixed(5)),
  };
};
const COMMENT_BODIES = ['Need follow-up', 'Ready to ship', 'Customer called'] as const;
const STATUS_TITLES = ['Open', 'Approved', 'Shipped'] as const;

const seedIso = (day: number, hour: number): Date => (
  new Date(`2026-03-${String(((day - 1) % 28) + 1).padStart(2, '0')}T${String(hour).padStart(2, '0')}:30:00.000Z`)
);

const REGION_COUNT = 3;
const ORDER_COUNT = 80;

/** Update the row matched by `where`, or create it; returns the row id as a string. */
const upsertRow = async <M extends Model>(
  model: ModelStatic<M>,
  where: Record<string, unknown>,
  create: Record<string, unknown>,
  update: Record<string, unknown>,
): Promise<string> => {
  const existing = await model.findOne({ attributes: ['id'], where: where as WhereOptions, raw: true }) as { id: unknown } | null;
  if (existing) {
    await model.update(update as never, { where: where as WhereOptions });
    return String(existing.id);
  }
  const created = await model.create({ ...where, ...create } as never);
  return String(created.get('id'));
};

/** Same as upsertRow for a table keyed by record_id (no id returned). */
const upsertDetail = async (
  recordId: string,
  create: Record<string, unknown>,
  update: Record<string, unknown>,
): Promise<void> => {
  await updateOrCreateRow(getSampleMockDetailModel(), { recordId }, create, update);
};

export async function seedSampleMockCatalog(): Promise<void> {
  const statusModel = getSampleMockStatusModel();
  const personModel = getSampleMockPersonModel();
  const tagModel = getSampleMockTagModel();
  const recordModel = getSampleMockRecordModel();

  for (const status of STATUSES) {
    await upsertRow(statusModel, { code: status.code }, status, { title: status.title, sortOrder: status.sortOrder });
  }

  for (const person of PEOPLE) {
    await upsertRow(
      personModel,
      { username: person.username },
      person,
      { displayName: person.displayName, email: person.email },
    );
  }

  for (const tag of TAGS) {
    await upsertRow(tagModel, { slug: tag.slug }, tag, { title: tag.title });
  }

  const statuses = await statusModel.findAll({ raw: true });
  const people = await personModel.findAll({ order: [['username', 'ASC']], raw: true });
  const tags = await tagModel.findAll({ raw: true });
  const statusIdByTitle = new Map(statuses.map((row) => [row.title, String(row.id)]));
  const personIdByIndex = (index: number) => String(people[index % people.length]!.id);
  const adminRow = people.find((row) => row.username === 'admin') ?? people[0];
  const adminId = adminRow ? String(adminRow.id) : null;

  const regionIds: string[] = [];
  for (let region = 1; region <= REGION_COUNT; region += 1) {
    const code = `REG-${region}`;
    const createdAt = seedIso(region, 8);
    const id = await upsertRow(
      recordModel,
      { code },
      {
        title: `Region ${region}`,
        subtitle: `Territory ${region}`,
        website: `https://example.com/regions/${region}`,
        photo: sampleMockPhotoSrc(region),
        statusId: statusIdByTitle.get('Open')!,
        ownerId: personIdByIndex(region),
        sortOrder: region,
        locked: false,
        active: true,
        ...coordsForIndex(region),
        createdAt,
        createdBy: adminId,
        updatedAt: createdAt,
        updatedBy: adminId,
      },
      {
        title: `Region ${region}`,
        subtitle: `Territory ${region}`,
        photo: sampleMockPhotoSrc(region),
        parentId: null,
        sortOrder: region,
        ...coordsForIndex(region),
      },
    );
    regionIds.push(id);
  }

  for (let index = 0; index < ORDER_COUNT; index += 1) {
    const n = index + 1;
    const code = `ORD-${String(n).padStart(3, '0')}`;
    const statusTitle = STATUS_TITLES[index % STATUS_TITLES.length];
    const locked = index % 7 === 0;
    const createdById = personIdByIndex(index);
    const updatedById = personIdByIndex(index + 3);
    const createdAt = seedIso(n, 9);
    const patched = locked || statusTitle !== 'Open' || index % 2 === 1;
    const updatedAt = patched ? seedIso(n + 2, 16) : createdAt;
    const approved = statusTitle === 'Approved' || statusTitle === 'Shipped';
    const parentId = regionIds[index % REGION_COUNT];

    const recordId = await upsertRow(
      recordModel,
      { code },
      {
        title: `Order ${n}`,
        subtitle: `Customer ${n}`,
        website: `https://example.com/orders/${code.toLowerCase()}`,
        photo: sampleMockPhotoSrc(n + REGION_COUNT),
        parentId,
        statusId: statusIdByTitle.get(statusTitle)!,
        ownerId: personIdByIndex(index + 1),
        sortOrder: 100 + n,
        locked,
        active: index % 3 !== 0,
        ...coordsForIndex(n),
        approvedAt: approved ? updatedAt : null,
        approvedBy: approved ? updatedById : null,
        lockedAt: locked ? updatedAt : null,
        lockedBy: locked ? updatedById : null,
        createdAt,
        createdBy: createdById,
        updatedAt,
        updatedBy: patched ? updatedById : createdById,
      },
      {
        title: `Order ${n}`,
        subtitle: `Customer ${n}`,
        parentId,
        statusId: statusIdByTitle.get(statusTitle)!,
        ownerId: personIdByIndex(index + 1),
        sortOrder: 100 + n,
        locked,
        active: index % 3 !== 0,
        photo: sampleMockPhotoSrc(n + REGION_COUNT),
        ...coordsForIndex(n),
      },
    );

    const city = CITIES[index % CITIES.length];
    await upsertDetail(
      recordId,
      { city, note: `Fulfill from ${city}`, createdBy: createdById, updatedBy: createdById },
      { city, note: `Fulfill from ${city}` },
    );

    const comments = getSampleMockCommentModel();
    const existingComments = await comments.count({ where: { recordId } });
    if (existingComments === 0) {
      const commentCount = index % 3;
      for (let commentIndex = 0; commentIndex < commentCount; commentIndex += 1) {
        await comments.create({
          recordId,
          authorId: personIdByIndex(index + commentIndex),
          body: COMMENT_BODIES[commentIndex % COMMENT_BODIES.length],
          createdBy: personIdByIndex(index + commentIndex),
        });
      }
    }

    const links = getSampleMockRecordTagModel();
    const existingTags = await links.count({ where: { recordId } });
    if (existingTags === 0 && tags.length > 0) {
      const tagCount = (index % 3) + 1;
      const chosen = new Set<string>();
      for (let tagIndex = 0; tagIndex < tagCount; tagIndex += 1) {
        chosen.add(String(tags[(index + tagIndex) % tags.length]!.id));
      }
      for (const tagId of chosen) {
        await links.create({ recordId, tagId });
      }
    }
  }

  for (let region = 1; region <= REGION_COUNT; region += 1) {
    const regionRow = await recordModel.findOne({ attributes: ['id'], where: { code: `REG-${region}` }, raw: true });
    if (!regionRow) continue;
    const city = CITIES[(region - 1) % CITIES.length];
    await upsertDetail(String(regionRow.id), { city, note: `Region hub` }, { city });
  }

  await seedSampleMockRecordEvents();
}
