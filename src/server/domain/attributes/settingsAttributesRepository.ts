import type { AttributeUserEditPolicy } from '../../../shared/api/contracts/attributes/editPolicy';
import { Op, type Order } from 'sequelize';
import { fromDbDate, fromDbId, fromDbIdOrNull, toDbBigint, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import { updateOrCreateRow } from '../../db/controlPlaneTableModel';
import { loadUsernameMap } from '../users/userQueryHelpers';
import { getSettingsAttributeModel, type SettingsAttributeAttributes } from './attributeSequelizeModels';

export type SettingsAttributeRow = {
  id: number;
  key: string;
  label: string | null;
  scope: 'USER' | 'ROLE';
  source_type: 'BASE_INFO' | 'CUSTOM';
  base_info_root_id: string | null;
  profile_field: string | null;
  data_type: 'string' | 'number' | 'boolean' | 'json' | 'base_info_code' | null;
  cardinality: 'single' | 'multi';
  min_selections: number | null;
  max_selections: number | null;
  visibility: 'SERVER' | 'CLIENT' | 'BOTH' | 'NONE';
  is_required: boolean;
  is_active: boolean;
  is_builtin: boolean;
  user_editable: boolean;
  user_edit_policy: AttributeUserEditPolicy;
  view_order: number;
  created_at: string;
  created_by: number | null;
  created_by_username: string | null;
  updated_at: string;
  updated_by: number | null;
  updated_by_username: string | null;
};

export type SettingsAttributeWriteInput = {
  key: string;
  label: string | null;
  scope: 'USER' | 'ROLE';
  sourceType: 'BASE_INFO' | 'CUSTOM';
  baseInfoRootId: string | null;
  profileField: string | null;
  dataType: 'string' | 'number' | 'boolean' | 'json' | 'base_info_code' | null;
  cardinality: 'single' | 'multi';
  minSelections: number | null;
  maxSelections: number | null;
  visibility: 'SERVER' | 'CLIENT' | 'BOTH' | 'NONE';
  isRequired: boolean;
  isActive: boolean;
  userEditable: boolean;
  userEditPolicy: AttributeUserEditPolicy;
  viewOrder: number;
};

type AttributeDefinitionRow = SettingsAttributeAttributes;

const toIsoString = (value: unknown): string => fromDbDate(value)?.toISOString() ?? String(value ?? '');

const toViewOrderNumber = (value: number | string | null | undefined): number => {
  if (value === null || value === undefined) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const toBoolean = (value: unknown): boolean => value === true || Number(value) === 1;

const toIntOrNull = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value);

export const mapSettingsAttributeRow = (
  row: AttributeDefinitionRow,
  usernameById: Map<number, string>,
): SettingsAttributeRow => ({
  id: fromDbId(row.id),
  key: row.key,
  label: row.label,
  scope: row.scope as SettingsAttributeRow['scope'],
  source_type: row.sourceType as SettingsAttributeRow['source_type'],
  base_info_root_id: row.baseInfoRootId,
  profile_field: row.profileField,
  data_type: row.dataType as SettingsAttributeRow['data_type'],
  cardinality: row.cardinality as SettingsAttributeRow['cardinality'],
  min_selections: toIntOrNull(row.minSelections),
  max_selections: toIntOrNull(row.maxSelections),
  visibility: row.visibility as SettingsAttributeRow['visibility'],
  is_required: toBoolean(row.isRequired),
  is_active: toBoolean(row.isActive),
  is_builtin: toBoolean(row.isBuiltin),
  user_editable: toBoolean(row.userEditable),
  user_edit_policy: row.userEditPolicy as AttributeUserEditPolicy,
  view_order: toViewOrderNumber(row.viewOrder),
  created_at: toIsoString(row.createdAt),
  created_by: fromDbIdOrNull(row.createdBy),
  created_by_username: row.createdBy !== null ? usernameById.get(fromDbId(row.createdBy)) ?? null : null,
  updated_at: toIsoString(row.updatedAt),
  updated_by: fromDbIdOrNull(row.updatedBy),
  updated_by_username: row.updatedBy !== null ? usernameById.get(fromDbId(row.updatedBy)) ?? null : null,
});

const attributeOrderBy: Order = [['viewOrder', 'ASC'], ['key', 'ASC']];

const loadMappedAttributeRows = async (
  rows: AttributeDefinitionRow[],
): Promise<SettingsAttributeRow[]> => {
  const usernameById = await loadUsernameMap(rows.flatMap((row) => [
    fromDbIdOrNull(row.createdBy),
    fromDbIdOrNull(row.updatedBy),
  ]));
  return rows.map((row) => mapSettingsAttributeRow(row, usernameById));
};

const toCreateData = (input: SettingsAttributeWriteInput, actorId: number | null) => ({
  key: input.key,
  label: input.label,
  scope: input.scope,
  sourceType: input.sourceType,
  baseInfoRootId: input.baseInfoRootId,
  profileField: input.profileField,
  dataType: input.dataType,
  cardinality: input.cardinality,
  minSelections: input.minSelections,
  maxSelections: input.maxSelections,
  visibility: input.visibility,
  isRequired: input.isRequired,
  isActive: input.isActive,
  userEditable: input.userEditable,
  userEditPolicy: input.userEditPolicy,
  viewOrder: input.viewOrder,
  ...(actorId !== null ? { updatedBy: toDbBigint(actorId) } : {}),
});

const toUpdateData = (input: SettingsAttributeWriteInput, actorId: number | null) => ({
  key: input.key,
  label: input.label,
  sourceType: input.sourceType,
  baseInfoRootId: input.baseInfoRootId,
  profileField: input.profileField,
  dataType: input.dataType,
  cardinality: input.cardinality,
  minSelections: input.minSelections,
  maxSelections: input.maxSelections,
  visibility: input.visibility,
  isRequired: input.isRequired,
  isActive: input.isActive,
  userEditable: input.userEditable,
  userEditPolicy: input.userEditPolicy,
  viewOrder: input.viewOrder,
  ...(actorId !== null ? { updatedBy: toDbBigint(actorId) } : {}),
});

export async function listSettingsAttributeRows(scope: 'USER' | 'ROLE') {
  const rows = await getSettingsAttributeModel().findAll({
    where: { scope },
    order: attributeOrderBy,
    raw: true,
  });
  return loadMappedAttributeRows(rows);
}

export async function findSettingsAttributeById(id: number) {
  const row = await getSettingsAttributeModel().findOne({
    where: { id: toDbBigint(id) },
    raw: true,
  });
  if (!row) return undefined;
  const [mapped] = await loadMappedAttributeRows([row]);
  return mapped;
}

export async function findSettingsAttributeByScopeAndKey(scope: 'USER' | 'ROLE', key: string) {
  const row = await getSettingsAttributeModel().findOne({
    where: { scope, key, isActive: true },
    raw: true,
  });
  if (!row) return undefined;
  const [mapped] = await loadMappedAttributeRows([row]);
  return mapped;
}

export async function findSettingsAttributeKeyConflict(
  scope: 'USER' | 'ROLE',
  key: string,
  excludeId = 0,
) {
  const row = await getSettingsAttributeModel().findOne({
    attributes: ['id'],
    where: {
      scope,
      key,
      ...(excludeId > 0 ? { id: { [Op.ne]: toDbBigint(excludeId) } } : {}),
    },
    raw: true,
  });
  return row ? { id: fromDbId(row.id) } : undefined;
}

export async function insertSettingsAttribute(input: SettingsAttributeWriteInput, actorId: number | null) {
  const actor = toDbBigintOrNull(actorId);
  const row = await getSettingsAttributeModel().create({
    ...toCreateData(input, actorId),
    createdBy: actor,
    updatedBy: actor,
  });
  return fromDbId(row.get('id'));
}

export async function updateSettingsAttribute(
  id: number,
  input: SettingsAttributeWriteInput,
  actorId: number | null,
) {
  await getSettingsAttributeModel().update(
    {
      ...toUpdateData(input, actorId),
      updatedAt: new Date(),
    },
    { where: { id: toDbBigint(id), scope: input.scope } },
  );
}

export async function updateSettingsAttributeVisibility(
  id: number,
  visibility: SettingsAttributeRow['visibility'],
  actorId: number | null,
) {
  await getSettingsAttributeModel().update(
    {
      visibility,
      updatedBy: toDbBigintOrNull(actorId),
      updatedAt: new Date(),
    },
    { where: { id: toDbBigint(id) } },
  );
}

export async function ensureBuiltinUserJsonAttribute(
  key: string,
  label: string,
  actorId: number | null,
): Promise<number> {
  const actor = toDbBigintOrNull(actorId);
  const attributes = getSettingsAttributeModel();
  await updateOrCreateRow(attributes, { scope: 'USER', key }, {
    label,
    sourceType: 'CUSTOM',
    dataType: 'json',
    cardinality: 'single',
    visibility: 'CLIENT',
    isRequired: false,
    isActive: true,
    userEditable: false,
    userEditPolicy: 'NONE',
    isBuiltin: true,
    viewOrder: 0,
    createdBy: actor,
    updatedBy: actor,
  }, {
    isActive: true,
    visibility: 'CLIENT',
    dataType: 'json',
    cardinality: 'single',
    isBuiltin: true,
    userEditable: false,
    userEditPolicy: 'NONE',
    updatedAt: new Date(),
    ...(actor ? { updatedBy: actor } : {}),
  });
  const row = await attributes.findOne({ attributes: ['id'], where: { scope: 'USER', key }, raw: true });
  if (!row) {
    throw new Error(`Settings attribute USER/${key} was not found after upsert.`);
  }
  return fromDbId(row.id);
}

export async function deleteSettingsAttribute(id: number, scope: 'USER' | 'ROLE') {
  await getSettingsAttributeModel().destroy({
    where: { id: toDbBigint(id), scope },
  });
}

export async function reorderSettingsAttributes(
  scope: 'USER' | 'ROLE',
  orderedIds: number[],
  actorId: number | null,
) {
  const actor = toDbBigintOrNull(actorId);
  for (let index = 0; index < orderedIds.length; index += 1) {
    await getSettingsAttributeModel().update(
      {
        viewOrder: index * 10,
        updatedBy: actor,
        updatedAt: new Date(),
      },
      { where: { id: toDbBigint(orderedIds[index]), scope } },
    );
  }
}
