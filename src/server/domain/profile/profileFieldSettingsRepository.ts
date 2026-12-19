import type { AttributeUserEditPolicy } from '../../../shared/api/contracts/attributes/editPolicy';
import type { AttributeVisibility } from '../../../shared/api/contracts/attributes/types';
import { Op, type Order } from 'sequelize';
import { fromDbDate, fromDbIdOrNull, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import { updateOrCreateRow } from '../../db/controlPlaneTableModel';
import {
  getSettingsProfileFieldModel,
  type SettingsProfileFieldAttributes,
} from '../settings/settingsSequelizeModels';

export type ProfileFieldSettingRow = {
  profile_field: string;
  context_key: string;
  label_en: string | null;
  is_active: boolean;
  user_edit_policy: AttributeUserEditPolicy;
  visibility: AttributeVisibility;
  view_order: number;
  created_at: string;
  created_by: number | null;
  updated_at: string;
  updated_by: number | null;
};

type ProfileFieldSettingWriteInput = {
  profileField: string;
  contextKey: string;
  labelEn: string | null;
  isActive: boolean;
  userEditPolicy: AttributeUserEditPolicy;
  visibility: AttributeVisibility;
  viewOrder: number;
};

const toIsoString = (value: unknown): string => fromDbDate(value)?.toISOString() ?? String(value ?? '');

const toViewOrderNumber = (value: number | string | null | undefined): number => {
  if (value === null || value === undefined) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const mapProfileFieldRow = (row: SettingsProfileFieldAttributes): ProfileFieldSettingRow => ({
  profile_field: row.profileField,
  context_key: row.contextKey,
  label_en: row.labelEn,
  is_active: row.isActive === true || Number(row.isActive) === 1,
  user_edit_policy: row.userEditPolicy as AttributeUserEditPolicy,
  visibility: row.visibility as AttributeVisibility,
  view_order: toViewOrderNumber(row.viewOrder),
  created_at: toIsoString(row.createdAt),
  created_by: fromDbIdOrNull(row.createdBy),
  updated_at: toIsoString(row.updatedAt),
  updated_by: fromDbIdOrNull(row.updatedBy),
});

const profileFieldOrderBy: Order = [
  ['viewOrder', 'ASC'],
  ['profileField', 'ASC'],
];

const ACTIVE_PROFILE_FIELD_SETTINGS_TTL_MS = 60_000;
let cachedActiveProfileFieldSettings: ProfileFieldSettingRow[] | null = null;
let cachedActiveProfileFieldSettingsAt = 0;

const invalidateActiveProfileFieldSettingsCache = (): void => {
  cachedActiveProfileFieldSettings = null;
  cachedActiveProfileFieldSettingsAt = 0;
};

export async function listProfileFieldSettingRows() {
  const rows = await getSettingsProfileFieldModel().findAll({
    order: profileFieldOrderBy,
    raw: true,
  });
  return rows.map(mapProfileFieldRow);
}

export async function listActiveProfileFieldSettingRows() {
  const now = Date.now();
  if (
    cachedActiveProfileFieldSettings
    && now - cachedActiveProfileFieldSettingsAt < ACTIVE_PROFILE_FIELD_SETTINGS_TTL_MS
  ) {
    return cachedActiveProfileFieldSettings;
  }

  const rows = await getSettingsProfileFieldModel().findAll({
    where: { isActive: true },
    order: profileFieldOrderBy,
    raw: true,
  });
  cachedActiveProfileFieldSettings = rows.map(mapProfileFieldRow);
  cachedActiveProfileFieldSettingsAt = now;
  return cachedActiveProfileFieldSettings;
}

export async function listEditableProfileFieldSettingRows() {
  const rows = await getSettingsProfileFieldModel().findAll({
    where: { isActive: true, userEditPolicy: { [Op.ne]: 'NONE' } },
    order: profileFieldOrderBy,
    raw: true,
  });
  return rows.map(mapProfileFieldRow);
}

async function findProfileFieldSettingRow(profileField: string) {
  const row = await getSettingsProfileFieldModel().findOne({
    where: { profileField },
    raw: true,
  });
  return row ? mapProfileFieldRow(row) : undefined;
}

export async function upsertProfileFieldSetting(
  input: ProfileFieldSettingWriteInput,
  actorId: number | null,
) {
  const actor = toDbBigintOrNull(actorId);
  const values = {
    contextKey: input.contextKey,
    labelEn: input.labelEn,
    isActive: input.isActive,
    userEditPolicy: input.userEditPolicy,
    visibility: input.visibility,
    viewOrder: input.viewOrder,
  };
  await updateOrCreateRow(
    getSettingsProfileFieldModel(),
    { profileField: input.profileField },
    { ...values, createdBy: actor, updatedBy: actor },
    { ...values, updatedBy: actor, updatedAt: new Date() },
  );
  invalidateActiveProfileFieldSettingsCache();
}

export async function hasActiveProfileFieldSettingsForFields(profileFields: string[]) {
  if (profileFields.length === 0) return false;

  const row = await getSettingsProfileFieldModel().findOne({
    attributes: ['profileField'],
    where: {
      isActive: true,
      profileField: { [Op.in]: profileFields },
    },
    raw: true,
  });
  return Boolean(row);
}
