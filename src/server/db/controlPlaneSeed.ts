import bcrypt from 'bcryptjs';
import {
  buildSeedUsers,
  ROLE_ID_SEQUENCE_START,
  USER_ID_SEQUENCE_START,
  seedElevatedRolesToRemove,
} from '../../core/db/database';
import { loadSeedPicture } from '../../core/db/seedUserPictures';
import { env } from '../config/env';
import type { ControlPlaneDbProvider } from './controlPlaneDatabase';
import { renameBaseInfoSubtree } from '../domain/base-info/treeRepository';
import { readControlPlaneProvider } from '../domain/users/userQueryHelpers';
import {
  getAuthRefreshTokenModel,
  getRoleModel,
  getUserModel,
  getUserProfileModel,
  getUserRoleModel,
} from '../domain/users/userSequelizeModels';
import { assignBootstrapAdminRole, ensureBootstrapAdminUser } from '../domain/users/userRepository';
import { isGreenfieldAdminStub, resolveBootstrapAdminPassword } from './bootstrapAdminPassword';
import { insertSqlServerUserWithIdentity } from './sqlServerIdentityUserInsert';
import { seedRoleMcpGrantsControlPlane } from '../services/ai/mcpAccessSeed';
import { getRoleMcpGrantModel } from '../domain/ai/aiControlPlaneSequelizeModels';
import { getSettingsSectionModel } from '../domain/settings/settingsSequelizeModels';
import { getBaseInfoModel, getContactMessageModel } from '../domain/base-info/baseInfoSequelizeModels';
import {
  getRoleAttributeModel,
  getSettingsAttributeModel,
  getUserAttributeModel,
} from '../domain/attributes/attributeSequelizeModels';
import { fromDbId, toDbBigint, toDbBigintOrNull } from './controlPlaneDbValues';
import { startsWithLiteral } from './controlPlaneTextFilters';
import { updateOrCreateRow } from './controlPlaneTableModel';
import type { Model, ModelStatic } from 'sequelize';
import { Op, QueryTypes } from 'sequelize';
import { getControlPlaneSequelize } from './controlPlaneSequelize';
import { getHotAppLogModel, getHotAuthAuditModel } from '../domain/retention/archiveSequelizeModels';
import { seedOrgGeoBaseInfo } from './seedOrgGeoBaseInfo';
import { seedSampleMockCatalog } from './seedSampleMock';
import { RECORD_CHANGE_REASON_SEED_ROWS } from '../../shared/api/contracts/record-events';

type ActorRef = string | null;

const toActor = (actorId: number | null): ActorRef => toDbBigintOrNull(actorId);

const runSql = (sql: string, bind: unknown[] = []) =>
  getControlPlaneSequelize().query(sql, bind.length > 0 ? { bind } : {});

const selectSql = async <T extends object>(sql: string, bind: unknown[] = []): Promise<T[]> =>
  getControlPlaneSequelize().query<T>(sql, { type: QueryTypes.SELECT, ...(bind.length > 0 ? { bind } : {}) });

const BUILTIN_ROLES = [
  { id: ROLE_ID_SEQUENCE_START, name: 'ADMIN', note: 'System administrator' },
  { id: ROLE_ID_SEQUENCE_START + 1, name: 'DEVELOPER', note: 'Developer access to platform APIs' },
] as const;

const BASE_INFO_LOOKUP_ROWS: Array<{
  id: string;
  parentId: string | null;
  title: string;
  shortName?: string | null;
  viewOrder: number;
  value: number;
  uiHtml?: string | null;
  uiColor?: string | null;
  metadata?: string | null;
}> = [
  { id: '100', parentId: null, title: 'Base', viewOrder: 100, value: 1 },
  { id: '100.1', parentId: '100', title: 'Gender', viewOrder: 1, value: 1 },
  { id: '100.1.1', parentId: '100.1', title: 'Male', viewOrder: 1, value: 1, uiHtml: '<i data-lucide="Mars"></i>' },
  { id: '100.1.2', parentId: '100.1', title: 'Female', viewOrder: 2, value: 2, uiHtml: '<i data-lucide="Venus"></i>' },
  { id: '100.2', parentId: '100', title: 'Person Type', viewOrder: 2, value: 2 },
  { id: '100.2.1', parentId: '100.2', title: 'Individual', viewOrder: 1, value: 1, uiHtml: '<i data-lucide="User"></i>' },
  { id: '100.2.2', parentId: '100.2', title: 'Company', viewOrder: 2, value: 2, uiHtml: '<i data-lucide="Building2"></i>' },
  { id: '100.3', parentId: '100', title: 'Feedback Subject', viewOrder: 3, value: 3 },
  { id: '100.3.1', parentId: '100.3', title: 'Bug report', shortName: 'BUG', viewOrder: 1, value: 1 },
  { id: '100.3.2', parentId: '100.3', title: 'Suggestion', shortName: 'SUGGESTION', viewOrder: 2, value: 2 },
  { id: '100.3.3', parentId: '100.3', title: 'Question', shortName: 'QUESTION', viewOrder: 3, value: 3 },
  { id: '100.3.4', parentId: '100.3', title: 'Praise', shortName: 'PRAISE', viewOrder: 4, value: 4 },
  { id: '100.7', parentId: '100', title: 'Inbox preset titles', viewOrder: 7, value: 7 },
  // Contact message topics (base_contact_messages.topic_code) — owner decision 2026-12-06 (A14).
  { id: '100.9', parentId: '100', title: 'Contact Topic', viewOrder: 9, value: 9 },
  { id: '100.9.1', parentId: '100.9', title: 'General inquiry', shortName: 'GENERAL', viewOrder: 1, value: 1 },
  { id: '100.9.2', parentId: '100.9', title: 'Technical support', shortName: 'SUPPORT', viewOrder: 2, value: 2 },
  { id: '100.9.3', parentId: '100.9', title: 'Sales', shortName: 'SALES', viewOrder: 3, value: 3 },
  { id: '100.9.4', parentId: '100.9', title: 'Partnership', shortName: 'PARTNERSHIP', viewOrder: 4, value: 4 },
  { id: '100.8', parentId: '100', title: 'Inbox tags', viewOrder: 8, value: 8 },
  {
    id: '100.8.1',
    parentId: '100.8',
    title: 'Finance',
    viewOrder: 1,
    value: 1,
    uiColor: '#059669',
  },
  {
    id: '100.8.2',
    parentId: '100.8',
    title: 'Urgent',
    viewOrder: 2,
    value: 2,
    uiColor: '#e11d48',
  },
  {
    id: '100.8.3',
    parentId: '100.8',
    title: 'Follow-up',
    viewOrder: 3,
    value: 3,
    uiColor: '#2563eb',
  },
  {
    id: '100.7.1',
    parentId: '100.7',
    title: 'Acknowledgment',
    viewOrder: 1,
    value: 1,
    metadata: JSON.stringify({
      inbox: {
        defaultBody: 'Thanks — we received your message and will follow up shortly.',
        tagIds: ['100.8.3'],
      },
    }),
  },
  {
    id: '100.7.2',
    parentId: '100.7',
    title: 'Need more information',
    viewOrder: 2,
    value: 2,
    metadata: JSON.stringify({
      inbox: {
        defaultBody: 'Could you share a screenshot or the exact steps so we can reproduce this?',
        tagIds: ['100.8.2', '100.8.3'],
      },
    }),
  },
  {
    id: '100.7.3',
    parentId: '100.7',
    title: 'Forwarded for review',
    viewOrder: 3,
    value: 3,
    metadata: JSON.stringify({
      inbox: {
        defaultBody: 'Forwarding this thread for a second opinion — please see the note below.',
        tagIds: ['100.8.1'],
      },
    }),
  },
  ...RECORD_CHANGE_REASON_SEED_ROWS.map((row) => ({
    id: row.id,
    parentId: row.parentId,
    title: row.title,
    viewOrder: row.viewOrder,
    value: row.value,
  })),
];

type SettingsAttributeSeed = {
  scope: string;
  key: string;
  label: string;
  sourceType: string;
  baseInfoRootId?: string | null;
  dataType: string;
  cardinality: string;
  minSelections?: number | null;
  maxSelections?: number | null;
  visibility: string;
  isRequired?: boolean;
  isActive?: boolean;
  userEditable?: boolean;
  userEditPolicy?: string;
  isBuiltin?: boolean;
  viewOrder: number;
};

/** Platform builtins only — demo USER/ROLE attributes are not seeded. */
const SETTINGS_ATTRIBUTE_SEED: SettingsAttributeSeed[] = [
  {
    scope: 'USER', key: 'accent_theme', label: 'Accent Theme',
    sourceType: 'CUSTOM', dataType: 'json', cardinality: 'single', visibility: 'CLIENT', isBuiltin: true,
    userEditable: true, userEditPolicy: 'ALWAYS', viewOrder: 0,
  },
  {
    scope: 'USER', key: 'theme_presets', label: 'Theme Presets',
    sourceType: 'CUSTOM', dataType: 'json', cardinality: 'single', visibility: 'CLIENT', isBuiltin: true,
    userEditable: false, userEditPolicy: 'NONE', viewOrder: 0,
  },
  {
    scope: 'USER', key: 'shell_experience', label: 'Shell Experience',
    sourceType: 'CUSTOM', dataType: 'json', cardinality: 'single', visibility: 'CLIENT', isBuiltin: true,
    userEditable: true, userEditPolicy: 'ALWAYS', viewOrder: 0,
  },
  {
    scope: 'USER', key: 'grid_column_layouts', label: 'Grid Column Layouts',
    sourceType: 'CUSTOM', dataType: 'json', cardinality: 'single', visibility: 'CLIENT', isBuiltin: true,
    userEditable: false, userEditPolicy: 'NONE', viewOrder: 0,
  },
  {
    scope: 'USER', key: 'dashboard_layout', label: 'Dashboard Layout',
    sourceType: 'CUSTOM', dataType: 'json', cardinality: 'single', visibility: 'CLIENT', isBuiltin: true,
    userEditable: false, userEditPolicy: 'NONE', viewOrder: 0,
  },
];

/** Former seed demos — removed on bootstrap; does not delete operator-created attributes. */
const DEPRECATED_DEMO_SETTINGS_ATTRIBUTE_KEYS = [
  'home_city',
  'allowed_cities',
  'employee_code',
  'marketing_opt_in',
  'interest_tags',
  'max_concurrent_sessions',
  'feature_flags',
  'default_person_type',
  'legacy_quota',
] as const;
const DEPRECATED_BASE_INFO_ROOT_PREFIXES = ['103', '104'] as const;

type BuiltinRoleRow = { readonly id: number; readonly name: string; readonly note: string };

/**
 * SEC-1-3 — the builtin-role MERGE carries every value as a bound parameter (`@P1`…).
 * The statement text holds only fixed SQL and placeholders, never a role name, note or actor id.
 */
export const buildBuiltinRolesMergeSqlServer = (
  roles: readonly BuiltinRoleRow[],
  actor: string | null,
): { sql: string; params: unknown[] } => {
  const params: unknown[] = [];
  const bind = (value: unknown): string => {
    params.push(value);
    return `$${params.length}`;
  };
  const sourceRows = roles.map(
    (role) => `(${bind(role.id)}, ${bind(role.name)}, ${bind(role.note)}, ${bind(actor)}, ${bind(actor)})`,
  ).join(',\n');
  const sql = `
SET IDENTITY_INSERT [base_roles] ON;
MERGE [base_roles] AS target
USING (VALUES
${sourceRows}
) AS source ([id], [name], [note], [created_by], [updated_by])
ON target.[name] = source.[name]
WHEN MATCHED THEN
  UPDATE SET [note] = source.[note], [updated_by] = source.[updated_by]
WHEN NOT MATCHED THEN
  INSERT ([id], [name], [note], [created_by], [updated_by])
  VALUES (source.[id], source.[name], source.[note], source.[created_by], source.[updated_by]);
SET IDENTITY_INSERT [base_roles] OFF;
`;
  return { sql, params };
};

const seedBuiltinRolesSqlServer = async (actor: ActorRef): Promise<void> => {
  const { sql, params } = buildBuiltinRolesMergeSqlServer(BUILTIN_ROLES, actor);
  await runSql(sql, params);
};

async function seedBuiltinRoles(actorId: number | null): Promise<void> {
  const actor = toActor(actorId);
  if (readControlPlaneProvider() === 'sqlserver') {
    await seedBuiltinRolesSqlServer(actor);
    return;
  }

  for (const role of BUILTIN_ROLES) {
    await updateOrCreateRow(
      getRoleModel(),
      { name: role.name },
      { id: toDbBigint(role.id), note: role.note, createdBy: actor, updatedBy: actor },
      { note: role.note, updatedBy: actor },
    );
  }
}

const LEGACY_GENDER_ROOT_ID = '100';
const LEGACY_PERSON_TYPE_ROOT_ID = '102';
const TEMP_GENDER_ROOT_ID = '__mig_gender';
const TEMP_PERSON_TYPE_ROOT_ID = '__mig_person_type';

/**
 * One-time reshape for existing DBs that still have Gender/Person Type as top-level roots.
 * Target: Base (100) → Gender (100.1) / Person Type (100.2).
 */
async function migrateLegacyGenderAndPersonTypeUnderBase(actorId: number | null): Promise<void> {
  const node100 = await getBaseInfoModel().findOne({
    attributes: ['id', 'parentId', 'title'],
    where: { id: LEGACY_GENDER_ROOT_ID },
    raw: true,
  });
  if (!node100 || node100.parentId !== null) return;

  const label = String(node100.title || '').trim().toLowerCase();
  if (label === 'base') return;
  if (label !== 'gender') return;

  const personTypeRoot = await getBaseInfoModel().findOne({
    attributes: ['id', 'parentId'],
    where: { id: LEGACY_PERSON_TYPE_ROOT_ID },
    raw: true,
  });

  await renameBaseInfoSubtree([LEGACY_GENDER_ROOT_ID, TEMP_GENDER_ROOT_ID, null, LEGACY_GENDER_ROOT_ID, actorId]);
  if (personTypeRoot && personTypeRoot.parentId === null) {
    await renameBaseInfoSubtree([
      LEGACY_PERSON_TYPE_ROOT_ID,
      TEMP_PERSON_TYPE_ROOT_ID,
      null,
      LEGACY_PERSON_TYPE_ROOT_ID,
      actorId,
    ]);
  }

  const actor = toDbBigintOrNull(actorId);
  await getBaseInfoModel().create({
    id: '100',
    parentId: null,
    title: 'Base',
    viewOrder: 100,
    value: 1,
    isActive: true,
    createdBy: actor,
    updatedBy: actor,
  });

  await renameBaseInfoSubtree([TEMP_GENDER_ROOT_ID, '100.1', '100', TEMP_GENDER_ROOT_ID, actorId]);
  if (personTypeRoot && personTypeRoot.parentId === null) {
    await renameBaseInfoSubtree([TEMP_PERSON_TYPE_ROOT_ID, '100.2', '100', TEMP_PERSON_TYPE_ROOT_ID, actorId]);
  }
}

async function removeDeprecatedCitiesAndContactTopics(): Promise<void> {
  await getContactMessageModel().destroy({
    where: {
      [Op.or]: [
        { topicCode: '103' },
        { topicCode: startsWithLiteral('103.') },
        { topicCode: '104' },
        { topicCode: startsWithLiteral('104.') },
      ],
    },
  });

  const deprecatedAttributes = await getSettingsAttributeModel().findAll({
    attributes: ['id'],
    where: {
      [Op.or]: [
        { key: { [Op.in]: [...DEPRECATED_DEMO_SETTINGS_ATTRIBUTE_KEYS] } },
        { baseInfoRootId: '103' },
        { baseInfoRootId: startsWithLiteral('103.') },
        { baseInfoRootId: '104' },
        { baseInfoRootId: startsWithLiteral('104.') },
      ],
    },
    raw: true,
  });
  const definitionIds = deprecatedAttributes.map((row) => String(row.id));
  if (definitionIds.length > 0) {
    await getUserAttributeModel().destroy({
      where: { definitionId: { [Op.in]: definitionIds } },
    });
    await getRoleAttributeModel().destroy({
      where: { definitionId: { [Op.in]: definitionIds } },
    });
    await getSettingsAttributeModel().destroy({
      where: { id: { [Op.in]: definitionIds } },
    });
  }

  const deprecatedNodes = await getBaseInfoModel().findAll({
    attributes: ['id'],
    where: {
      [Op.or]: DEPRECATED_BASE_INFO_ROOT_PREFIXES.flatMap((rootId) => ([
        { id: rootId },
        { id: startsWithLiteral(`${rootId}.`) },
      ])),
    },
    raw: true,
  });
  const deepestFirst = deprecatedNodes.map((row) => String(row.id)).sort((a, b) => b.length - a.length);
  for (const nodeId of deepestFirst) {
    await getBaseInfoModel().destroy({ where: { id: nodeId } });
  }
}

async function seedBaseInfoLookups(actorId: number | null): Promise<void> {
  const actor = toDbBigintOrNull(actorId);
  await migrateLegacyGenderAndPersonTypeUnderBase(actorId);
  await removeDeprecatedCitiesAndContactTopics();

  for (const row of BASE_INFO_LOOKUP_ROWS) {
    const values = {
      parentId: row.parentId,
      title: row.title,
      shortName: row.shortName ?? null,
      viewOrder: row.viewOrder,
      value: row.value,
      isActive: true,
      uiHtml: row.uiHtml ?? null,
      uiColor: row.uiColor ?? null,
      metadata: row.metadata ?? null,
    };
    await updateOrCreateRow(
      getBaseInfoModel(),
      { id: row.id },
      { ...values, createdBy: actor, updatedBy: actor },
      { ...values, updatedBy: actor },
    );
  }

}

async function seedSettingsAttributes(actorId: number | null): Promise<void> {
  const actor = toDbBigintOrNull(actorId);
  for (const row of SETTINGS_ATTRIBUTE_SEED) {
    const values = {
      label: row.label,
      sourceType: row.sourceType,
      baseInfoRootId: row.baseInfoRootId ?? null,
      dataType: row.dataType,
      cardinality: row.cardinality,
      minSelections: row.minSelections ?? null,
      maxSelections: row.maxSelections ?? null,
      visibility: row.visibility,
      isRequired: row.isRequired ?? false,
      isActive: row.isActive ?? true,
      userEditable: row.userEditable ?? false,
      userEditPolicy: row.userEditPolicy ?? 'WHEN_EMPTY',
      isBuiltin: row.isBuiltin ?? false,
      viewOrder: row.viewOrder,
    };
    await updateOrCreateRow(
      getSettingsAttributeModel(),
      { scope: row.scope, key: row.key },
      { ...values, createdBy: actor, updatedBy: actor },
      { ...values, updatedBy: actor },
    );
  }
}

async function syncSeedUserRoles(userId: number, expectedRole: string | null): Promise<void> {
  const id = toDbBigint(userId);
  if (expectedRole) {
    const existing = await getUserRoleModel().findOne({
      attributes: ['userId'],
      where: { userId: id, roleName: expectedRole },
      raw: true,
    });
    if (!existing) {
      await getUserRoleModel().create({ userId: id, roleName: expectedRole });
    }
  }
  const toRemove = seedElevatedRolesToRemove(expectedRole);
  if (toRemove.length > 0) {
    await getUserRoleModel().destroy({
      where: { userId: id, roleName: { [Op.in]: [...toRemove] } },
    });
  }
}

const findSeedUser = (username: string) =>
  getUserModel().findOne({
    attributes: ['id', 'email', 'passwordHash'],
    where: { username },
    raw: true,
  });

async function seedSampleUsers(): Promise<number | null> {
  if (env.isProduction) {
    return null;
  }

  const adminHash = bcrypt.hashSync(resolveBootstrapAdminPassword().password, 10);
  const userHash = bcrypt.hashSync('user12345', 10);
  const seedUsers = buildSeedUsers(adminHash, userHash);
  const pictureCache = new Map<string, ReturnType<typeof loadSeedPicture>>();

  const resolveSeedPicture = (relativePath: string) => {
    if (!pictureCache.has(relativePath)) {
      pictureCache.set(relativePath, loadSeedPicture(relativePath));
    }
    return pictureCache.get(relativePath)!;
  };

  let adminActorId: number | null = null;

  for (const seed of seedUsers) {
    const picture = resolveSeedPicture(seed.profileImagePath);
    let userId: number;

    if (seed.isBuiltin) {
      let userIdFromSeed: number;
      if (readControlPlaneProvider() === 'sqlserver') {
        const existing = await findSeedUser(seed.username);
        if (existing) {
          userIdFromSeed = fromDbId(existing.id);
          // Only the greenfield stub is replaced. A real admin password is never overwritten.
          if (seed.username === 'admin' && isGreenfieldAdminStub(existing)) {
            await getUserModel().update(
              {
                email: seed.email,
                passwordHash: seed.passwordHash,
                isBuiltin: true,
              },
              { where: { id: existing.id } },
            );
          }
        } else {
          await insertSqlServerUserWithIdentity({
            id: seed.id,
            username: seed.username,
            email: seed.email,
            passwordHash: seed.passwordHash,
            isBuiltin: true,
            mobile: seed.mobile ?? null,
            emailVerifiedAt: seed.emailVerifiedAt ? new Date(seed.emailVerifiedAt) : null,
            mobileVerifiedAt: seed.mobileVerifiedAt ? new Date(seed.mobileVerifiedAt) : null,
            lastLoginAt: seed.lastLoginAt ? new Date(seed.lastLoginAt) : null,
          });
          userIdFromSeed = seed.id;
        }
      } else {
        // Upgrade the install bootstrap admin stub (empty email + placeholder
        // hash) to the real seeded builtin credentials on greenfield seed.
        await updateOrCreateRow(
          getUserModel(),
          { username: seed.username },
          {
            id: toDbBigint(seed.id),
            email: seed.email,
            passwordHash: seed.passwordHash,
            isBuiltin: true,
            mobile: seed.mobile,
            emailVerifiedAt: seed.emailVerifiedAt ? new Date(seed.emailVerifiedAt) : null,
            mobileVerifiedAt: seed.mobileVerifiedAt ? new Date(seed.mobileVerifiedAt) : null,
            lastLoginAt: seed.lastLoginAt ? new Date(seed.lastLoginAt) : null,
          },
          {
            email: seed.email,
            passwordHash: seed.passwordHash,
            isBuiltin: true,
          },
        );
        userIdFromSeed = fromDbId((await findSeedUser(seed.username))!.id);
      }
      userId = userIdFromSeed;
    } else {
      const existing = await findSeedUser(seed.username);
      if (existing) {
        userId = fromDbId(existing.id);
      } else if (readControlPlaneProvider() === 'sqlserver') {
        await insertSqlServerUserWithIdentity({
          id: seed.id,
          username: seed.username,
          email: seed.email,
          passwordHash: seed.passwordHash,
          isBuiltin: seed.isBuiltin,
          mobile: seed.mobile ?? null,
          emailVerifiedAt: seed.emailVerifiedAt ? new Date(seed.emailVerifiedAt) : null,
          mobileVerifiedAt: seed.mobileVerifiedAt ? new Date(seed.mobileVerifiedAt) : null,
          lastLoginAt: seed.lastLoginAt ? new Date(seed.lastLoginAt) : null,
        });
        userId = seed.id;
      } else {
        await getUserModel().create({
          // Insert with the deterministic seed id (the bootstrap admin already
          // holds USER_ID_SEQUENCE_START via an explicit insert that does not
          // advance the Postgres sequence, so relying on the sequence here
          // collides on a fresh greenfield database).
          id: toDbBigint(seed.id),
          username: seed.username,
          email: seed.email,
          passwordHash: seed.passwordHash,
          isBuiltin: seed.isBuiltin,
          mobile: seed.mobile,
          emailVerifiedAt: seed.emailVerifiedAt ? new Date(seed.emailVerifiedAt) : null,
          mobileVerifiedAt: seed.mobileVerifiedAt ? new Date(seed.mobileVerifiedAt) : null,
          lastLoginAt: seed.lastLoginAt ? new Date(seed.lastLoginAt) : null,
        });
        userId = seed.id;
      }
    }

    if (seed.username === 'admin') {
      adminActorId = userId;
    }

    await syncSeedUserRoles(userId, seed.role);

    const existingProfile = await getUserProfileModel().findOne({
      attributes: ['userId'],
      where: { userId: toDbBigint(userId) },
      raw: true,
    });
    if (!existingProfile) {
      await getUserProfileModel().create({
        userId: toDbBigint(userId),
        firstname: seed.firstname,
        lastname: seed.lastname,
        fathername: seed.fathername,
        grandfathername: seed.grandfathername,
        genderCode: seed.genderCode,
        nickname: seed.nickname,
        nationalCode: seed.nationalCode,
        birthYear: seed.birthYear,
        birthMonth: seed.birthMonth,
        birthDay: seed.birthDay,
        personTypeCode: seed.personTypeCode,
        phone: seed.phone,
        profileImageBody: picture.body,
        profileImageBodyXs: picture.bodyXs,
        profileImageMime: picture.mime,
        profileImageSize: picture.size,
      });
    }
  }

  return adminActorId;
}

/** Seed/install may only bump identity on these control-plane tables (SEC-1-3). */
const CONTROL_PLANE_SEQUENCE_TABLES = new Set(['base_roles', 'base_users']);
const CONTROL_PLANE_SEQUENCE_COLUMNS = new Set(['id']);
const SQL_IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SQL_QUALIFIED_IDENT = /^[A-Za-z_][A-Za-z0-9_.]*$/;

/** Rejects interpolated identifiers that are not the known `base_roles` / `base_users` id columns. */
export const assertControlPlaneSequenceTarget = (tableName: string, columnName: string): void => {
  if (!CONTROL_PLANE_SEQUENCE_TABLES.has(tableName) || !SQL_IDENT.test(tableName)) {
    throw new Error('Refusing to configure auto-increment for an unlisted table.');
  }
  if (!CONTROL_PLANE_SEQUENCE_COLUMNS.has(columnName) || !SQL_IDENT.test(columnName)) {
    throw new Error('Refusing to configure auto-increment for an unlisted column.');
  }
};

const readMaxId = async (tableName: string, columnName: string): Promise<number> => {
  assertControlPlaneSequenceTarget(tableName, columnName);
  const rows = await selectSql<{ max_id: bigint | number | string | null }>(
    `SELECT COALESCE(MAX(${columnName}), 0) AS max_id FROM ${tableName}`,
  );
  return Number(rows[0]?.max_id ?? 0);
};

export async function configureControlPlaneAutoIncrement(
  tableName: string,
  columnName: string,
  minStart: number,
  provider: ControlPlaneDbProvider = readControlPlaneProvider(),
): Promise<void> {
  assertControlPlaneSequenceTarget(tableName, columnName);
  const nextId = Math.max((await readMaxId(tableName, columnName)) + 1, minStart);
  if (!Number.isInteger(minStart) || minStart < 0 || !Number.isInteger(nextId) || nextId < 1) {
    throw new Error('Invalid auto-increment sequence bounds.');
  }

  switch (provider) {
    case 'postgresql': {
      const seqRows = await selectSql<{ seq: string | null }>(
        'SELECT pg_get_serial_sequence($1, $2) AS seq',
        [tableName, columnName],
      );
      const sequenceName = seqRows[0]?.seq;
      if (!sequenceName) return;
      if (!SQL_QUALIFIED_IDENT.test(sequenceName)) {
        throw new Error('Refusing to alter an unexpected PostgreSQL sequence name.');
      }
      await runSql(
        `ALTER SEQUENCE ${sequenceName} MINVALUE ${minStart} START WITH ${nextId} RESTART WITH ${nextId}`,
      );
      return;
    }
    // DDL below cannot bind identifiers: tableName is allowlisted and nextId is a checked integer.
    case 'mysql':
      await runSql(`ALTER TABLE ${tableName} AUTO_INCREMENT = ${nextId}`);
      return;
    case 'sqlite': {
      try {
        const existing = await selectSql<{ seq: number }>(
          'SELECT seq FROM sqlite_sequence WHERE name = $1',
          [tableName],
        );
        if (existing.length > 0) {
          await runSql('UPDATE sqlite_sequence SET seq = $1 WHERE name = $2', [nextId - 1, tableName]);
        } else {
          await runSql('INSERT INTO sqlite_sequence (name, seq) VALUES ($1, $2)', [tableName, nextId - 1]);
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        // INTEGER PRIMARY KEY without AUTOINCREMENT has no sqlite_sequence until first insert.
        if (!/no such table:\s*sqlite_sequence/i.test(message)) {
          throw error;
        }
      }
      return;
    }
    case 'sqlserver':
      await runSql(`DBCC CHECKIDENT ('${tableName}', RESEED, ${nextId - 1})`);
      return;
    default: {
      const exhaustive: never = provider;
      throw new Error(`Unsupported provider for auto-increment: ${exhaustive}`);
    }
  }
}

/** PostgreSQL-only view used by base-contact-messages-v edge route. */
async function ensureContactMessagesView(provider: ControlPlaneDbProvider): Promise<void> {
  if (provider !== 'postgresql') return;

  await runSql(`
    CREATE OR REPLACE VIEW base_contact_messages_v AS
    SELECT
      m.id,
      m.topic_code,
      COALESCE(bi.title, m.topic_code) AS topic_label,
      m.title,
      m.note,
      m.created_at,
      m.created_by,
      u.username AS created_by_username
    FROM base_contact_messages m
    LEFT JOIN base_info bi ON bi.id = m.topic_code
    LEFT JOIN base_users u ON u.id = m.created_by
  `);
}


/** Keep the newest `keep` rows by id and delete the rest. */
const trimLogTableToNewest = async (model: ModelStatic<Model>, keep: number): Promise<void> => {
  const boundary = await model.findOne({
    attributes: ['id'],
    order: [['id', 'DESC']],
    offset: keep - 1,
    raw: true,
  }) as { id: unknown } | null;
  if (!boundary) return;
  await model.destroy({ where: { id: { [Op.lt]: String(boundary.id) } } });
};

async function cleanupStaleControlPlaneData(): Promise<void> {
  const nowMs = Date.now();
  await getAuthRefreshTokenModel().destroy({
    where: { expiresAt: { [Op.lte]: toDbBigint(nowMs) } },
  });

  await trimLogTableToNewest(getHotAuthAuditModel(getControlPlaneSequelize()), 10_000);
  await trimLogTableToNewest(getHotAppLogModel(getControlPlaneSequelize()), 50_000);
}

export type ControlPlaneSeedOptions = {
  seedSampleData?: boolean;
};

export async function backfillBootstrapAdminAuditFields(adminId: number): Promise<void> {
  const actor = toDbBigint(adminId);

  await getRoleModel().update(
    { createdBy: actor, updatedBy: actor },
    { where: { createdBy: null } },
  );
  await getBaseInfoModel().update(
    { createdBy: String(actor), updatedBy: String(actor) },
    { where: { createdBy: null } },
  );
  await getSettingsAttributeModel().update(
    { createdBy: String(actor), updatedBy: String(actor) },
    { where: { createdBy: null } },
  );
  await getRoleMcpGrantModel().update(
    { createdBy: String(actor), updatedBy: String(actor) },
    { where: { createdBy: null } },
  );
  await getContactMessageModel().update(
    { createdBy: String(actor), updatedBy: String(actor) },
    { where: { createdBy: null } },
  );
  await getSettingsSectionModel().update(
    { createdBy: String(actor), updatedBy: String(actor) },
    { where: { createdBy: null } },
  );
}

export async function seedControlPlaneReferenceData(
  options: ControlPlaneSeedOptions = {},
): Promise<void> {
  const provider = readControlPlaneProvider();
  await configureControlPlaneAutoIncrement('base_roles', 'id', ROLE_ID_SEQUENCE_START, provider);
  await configureControlPlaneAutoIncrement('base_users', 'id', USER_ID_SEQUENCE_START, provider);

  const adminActorId = await ensureBootstrapAdminUser({ assignAdminRole: false });

  await seedBuiltinRoles(adminActorId);
  await assignBootstrapAdminRole(adminActorId);
  await seedBaseInfoLookups(adminActorId);
  await seedOrgGeoBaseInfo(adminActorId);
  await seedSettingsAttributes(adminActorId);
  // Ensure deprecated Cities / Contact Topics never remain after attribute upserts.
  await removeDeprecatedCitiesAndContactTopics();

  let resolvedAdminActorId = adminActorId;

  if (options.seedSampleData === true) {
    const seededAdminId = await seedSampleUsers();
    resolvedAdminActorId = seededAdminId ?? adminActorId;
    await configureControlPlaneAutoIncrement('base_users', 'id', USER_ID_SEQUENCE_START, provider);
    await seedRoleMcpGrantsControlPlane(resolvedAdminActorId);
  } else {
    await configureControlPlaneAutoIncrement('base_users', 'id', USER_ID_SEQUENCE_START, provider);
    await seedRoleMcpGrantsControlPlane(resolvedAdminActorId);
  }

  await configureControlPlaneAutoIncrement('base_roles', 'id', ROLE_ID_SEQUENCE_START, provider);
  await backfillBootstrapAdminAuditFields(resolvedAdminActorId);
  if (process.env.APPENDO_SKIP_SAMPLE_MOCK_SEED !== '1') {
    await seedSampleMockCatalog();
  }
  await ensureContactMessagesView(provider);
  await cleanupStaleControlPlaneData();
}
