import type { ProfileFieldDefinition } from '../../../shared/profile/profileFieldRegistry';
import { loadConfigurableProfileFields } from '../../services/attributes/profileFields';
import { Op, type Order, type WhereOptions } from 'sequelize';
import { fromDbId, fromDbIdOrNull, toDbBigint, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import { updateOrCreateRow } from '../../db/controlPlaneTableModel';
import { loadUsernameMap } from '../users/userQueryHelpers';
import { getRoleModel, getUserProfileModel, getUserRoleModel } from '../users/userSequelizeModels';
import {
  getRoleAttributeModel,
  getSettingsAttributeModel,
  getUserAttributeModel,
  type SettingsAttributeAttributes,
} from './attributeSequelizeModels';
import {
  mapSettingsAttributeRow,
  type SettingsAttributeRow,
} from './settingsAttributesRepository';

export type AttributeValueRow = {
  value_id: number | null;
  value_text: string | null;
};

export type SettingsAttributeWithValueRow = SettingsAttributeRow & AttributeValueRow;

const normalizeNumericId = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
};

const normalizeSettingsAttributeRow = (
  row: SettingsAttributeWithValueRow,
): SettingsAttributeWithValueRow => ({
  ...row,
  id: normalizeNumericId(row.id),
  is_builtin: Boolean(row.is_builtin),
  value_id: row.value_id === null || row.value_id === undefined ? null : normalizeNumericId(row.value_id),
});

const attributeOrderBy: Order = [['viewOrder', 'ASC'], ['key', 'ASC']];

const loadDefinitionUsernames = (definitions: SettingsAttributeAttributes[]) => loadUsernameMap(
  definitions.flatMap((row) => [fromDbIdOrNull(row.createdBy), fromDbIdOrNull(row.updatedBy)]),
);

const mapDefinitionWithValue = (
  definition: Parameters<typeof mapSettingsAttributeRow>[0],
  usernameById: Map<number, string>,
  value: { id: string; valueText: string | null } | undefined,
): SettingsAttributeWithValueRow => ({
  ...mapSettingsAttributeRow(definition, usernameById),
  value_id: value ? fromDbId(value.id) : null,
  value_text: value?.valueText ?? null,
});

const loadUserScopedAttributeRows = async (
  userId: number,
  where: WhereOptions<SettingsAttributeAttributes>,
) => {
  const definitions = await getSettingsAttributeModel().findAll({ where, order: attributeOrderBy, raw: true });
  const values = definitions.length === 0
    ? []
    : await getUserAttributeModel().findAll({
      attributes: ['id', 'definitionId', 'valueText'],
      where: {
        userId: toDbBigint(userId),
        definitionId: { [Op.in]: definitions.map((row) => String(row.id)) },
      },
      raw: true,
    });
  const valueByDefinition = new Map(values.map((value) => [String(value.definitionId), value]));

  const usernameById = await loadDefinitionUsernames(definitions);

  return definitions.map((definition) => mapDefinitionWithValue(
    definition,
    usernameById,
    valueByDefinition.get(String(definition.id)),
  ));
};

const loadRoleScopedAttributeRows = async (roleName: string) => {
  const definitions = await getSettingsAttributeModel().findAll({
    where: { scope: 'ROLE', isActive: true },
    order: attributeOrderBy,
    raw: true,
  });
  const values = definitions.length === 0
    ? []
    : await getRoleAttributeModel().findAll({
      attributes: ['id', 'definitionId', 'valueText'],
      where: {
        roleName,
        definitionId: { [Op.in]: definitions.map((row) => String(row.id)) },
      },
      raw: true,
    });
  const valueByDefinition = new Map(values.map((value) => [String(value.definitionId), value]));

  const usernameById = await loadDefinitionUsernames(definitions);

  return definitions.map((definition) => mapDefinitionWithValue(
    definition,
    usernameById,
    valueByDefinition.get(String(definition.id)),
  ));
};

export async function listUserAttributeRows(userId: number) {
  const rows = await loadUserScopedAttributeRows(userId, {
    scope: 'USER',
    isActive: true,
    sourceType: { [Op.in]: ['BASE_INFO', 'CUSTOM'] },
  });
  return rows.map(normalizeSettingsAttributeRow);
}

export async function listUserEditableAttributeRows(userId: number) {
  const rows = await loadUserScopedAttributeRows(userId, {
    scope: 'USER',
    isActive: true,
    sourceType: { [Op.in]: ['BASE_INFO', 'CUSTOM'] },
    userEditPolicy: { [Op.ne]: 'NONE' },
  });
  return rows.map(normalizeSettingsAttributeRow);
}

export async function listRoleAttributeRows(roleName: string) {
  const rows = await loadRoleScopedAttributeRows(roleName);
  return rows.map(normalizeSettingsAttributeRow);
}

/** One query for definitions + all role values; grouped by role name. */
export async function listAllRoleAttributeRowsByRoleName(): Promise<
  Map<string, SettingsAttributeWithValueRow[]>
> {
  const roleNames = (
    await getRoleModel().findAll({ attributes: ['name'], order: [['name', 'ASC']], raw: true })
  ).map((row) => row.name);

  const definitions = await getSettingsAttributeModel().findAll({
    where: { scope: 'ROLE', isActive: true },
    order: attributeOrderBy,
    raw: true,
  });
  const allValues = definitions.length === 0
    ? []
    : await getRoleAttributeModel().findAll({
      attributes: ['id', 'definitionId', 'valueText', 'roleName'],
      where: { definitionId: { [Op.in]: definitions.map((row) => String(row.id)) } },
      raw: true,
    });
  const valuesByDefinition = new Map<string, typeof allValues>();
  for (const value of allValues) {
    const key = String(value.definitionId);
    const list = valuesByDefinition.get(key);
    if (list) list.push(value);
    else valuesByDefinition.set(key, [value]);
  }

  const usernameById = await loadDefinitionUsernames(definitions);

  const grouped = new Map<string, SettingsAttributeWithValueRow[]>(
    roleNames.map((name) => [name, []]),
  );

  for (const definition of definitions) {
    const valueByRoleName = new Map(
      (valuesByDefinition.get(String(definition.id)) ?? []).map((value) => [value.roleName, value] as const),
    );

    for (const roleName of roleNames) {
      const mapped = mapDefinitionWithValue(definition, usernameById, valueByRoleName.get(roleName));
      grouped.get(roleName)?.push(normalizeSettingsAttributeRow(mapped));
    }
  }

  return grouped;
}

export async function countUserValuesForSettingsAttribute(settingsAttributeId: number) {
  const count = await getUserAttributeModel().count({
    where: { definitionId: toDbBigint(settingsAttributeId) },
  });
  return count;
}

export async function countRoleValuesForSettingsAttribute(settingsAttributeId: number) {
  const count = await getRoleAttributeModel().count({
    where: { definitionId: toDbBigint(settingsAttributeId) },
  });
  return count;
}

export async function upsertUserAttributeValue(
  settingsAttributeId: number,
  userId: number,
  valueText: string,
  actorId: number | null,
) {
  const actor = toDbBigintOrNull(actorId);
  await updateOrCreateRow(
    getUserAttributeModel(),
    { definitionId: toDbBigint(settingsAttributeId), userId: toDbBigint(userId) },
    { valueText, createdBy: actor, updatedBy: actor },
    { valueText, updatedBy: actor, updatedAt: new Date() },
  );
}

export async function deleteUserAttributeValue(settingsAttributeId: number, userId: number) {
  await getUserAttributeModel().destroy({
    where: {
      definitionId: toDbBigint(settingsAttributeId),
      userId: toDbBigint(userId),
    },
  });
}

export async function upsertRoleAttributeValue(
  settingsAttributeId: number,
  roleName: string,
  valueText: string,
  actorId: number | null,
) {
  const actor = toDbBigintOrNull(actorId);
  await updateOrCreateRow(
    getRoleAttributeModel(),
    { definitionId: toDbBigint(settingsAttributeId), roleName },
    { valueText, createdBy: actor, updatedBy: actor },
    { valueText, updatedBy: actor, updatedAt: new Date() },
  );
}

export async function deleteRoleAttributeValue(settingsAttributeId: number, roleName: string) {
  await getRoleAttributeModel().destroy({
    where: {
      definitionId: toDbBigint(settingsAttributeId),
      roleName,
    },
  });
}

const DB_COLUMN_TO_MODEL_FIELD: Record<string, string> = {
  firstname: 'firstname',
  lastname: 'lastname',
  fathername: 'fathername',
  grandfathername: 'grandfathername',
  phone: 'phone',
  nickname: 'nickname',
  national_code: 'nationalCode',
  birth_year: 'birthYear',
  birth_month: 'birthMonth',
  birth_day: 'birthDay',
  gender_code: 'genderCode',
  person_type_code: 'personTypeCode',
  company_name: 'companyName',
  registration_number: 'registrationNumber',
  website: 'website',
};

const buildProfileSelect = (definitions: ProfileFieldDefinition[]) => {
  const select: Record<string, boolean> = {};
  const includedDbColumns = new Set<string>();

  for (const definition of definitions) {
    if (definition.profileField === 'profile_image') {
      select.profileImageBody = true;
      select.profileImageMime = true;
      select.profileImageBodyXs = true;
      continue;
    }

    if (!definition.dbColumn || includedDbColumns.has(definition.dbColumn)) {
      continue;
    }

    const modelField = DB_COLUMN_TO_MODEL_FIELD[definition.dbColumn];
    if (modelField) {
      select[modelField] = true;
      includedDbColumns.add(definition.dbColumn);
    }
  }

  return select;
};

const mapProfileContextRow = (
  row: {
    firstname?: string | null;
    lastname?: string | null;
    fathername?: string | null;
    grandfathername?: string | null;
    phone?: string | null;
    nickname?: string | null;
    nationalCode?: string | null;
    birthYear?: string | null;
    birthMonth?: string | null;
    birthDay?: string | null;
    genderCode?: string | null;
    personTypeCode?: string | null;
    companyName?: string | null;
    registrationNumber?: string | null;
    website?: string | null;
    profileImageBody?: Uint8Array | Buffer | null;
    profileImageBodyXs?: Uint8Array | Buffer | null;
    profileImageMime?: string | null;
  } | null,
  definitions: ProfileFieldDefinition[],
): UserProfileContextRow | null => {
  if (!row) return null;

  const context: UserProfileContextRow = {};
  for (const definition of definitions) {
    if (definition.profileField === 'profile_image') {
      if ('profileImageBody' in row) {
        context.profile_image = row.profileImageBody !== null && row.profileImageBody !== undefined;
      }
      if ('profileImageMime' in row) {
        context.profile_image_mime = row.profileImageMime ?? null;
      }
      if ('profileImageBodyXs' in row) {
        context.profile_image_body_xs = row.profileImageBodyXs ?? null;
      }
      continue;
    }

    if (!definition.dbColumn) continue;
    const modelField = DB_COLUMN_TO_MODEL_FIELD[definition.dbColumn];
    if (!modelField || !(modelField in row)) continue;
    context[definition.profileField] = (row as Record<string, unknown>)[modelField] ?? null;
  }

  return context;
};

export type UserProfileContextRow = Record<string, unknown>;

export async function getUserProfileContextRow(userId: number) {
  const definitions = await loadConfigurableProfileFields();
  const select = buildProfileSelect(definitions);
  if (Object.keys(select).length === 0) {
    select.userId = true;
  }
  const row = await getUserProfileModel().findOne({
    attributes: Object.keys(select),
    where: { userId: toDbBigint(userId) },
    raw: true,
  });
  return mapProfileContextRow(row as Parameters<typeof mapProfileContextRow>[0], definitions);
}

export async function listUserIdsByRoleName(roleName: string): Promise<number[]> {
  const rows = await getUserRoleModel().findAll({
    attributes: ['userId'],
    where: { roleName },
    group: ['user_id'],
    raw: true,
  });
  return rows.map((row) => fromDbId(row.userId)).filter((id) => id > 0);
}

export async function listUserIdsAffectedBySettingsAttribute(
  settingsAttributeId: number,
): Promise<number[]> {
  const definitionId = toDbBigint(settingsAttributeId);
  const [userRows, roleValueRows] = await Promise.all([
    getUserAttributeModel().findAll({
      attributes: ['userId'],
      where: { definitionId },
      group: ['user_id'],
      raw: true,
    }),
    getRoleAttributeModel().findAll({
      attributes: ['roleName'],
      where: { definitionId },
      group: ['role_name'],
      raw: true,
    }),
  ]);
  const roleNames = roleValueRows.map((row) => row.roleName);
  const roleRows = roleNames.length === 0
    ? []
    : await getUserRoleModel().findAll({
      attributes: ['userId'],
      where: { roleName: { [Op.in]: roleNames } },
      group: ['user_id'],
      raw: true,
    });

  const ids = new Set<number>();
  for (const row of userRows) {
    const id = fromDbId(row.userId);
    if (id > 0) ids.add(id);
  }
  for (const row of roleRows) {
    const id = fromDbId(row.userId);
    if (id > 0) ids.add(id);
  }
  return Array.from(ids);
}
