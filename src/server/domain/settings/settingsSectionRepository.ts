import type { AppSettingsSectionKey } from '../../../shared/api/contracts/settings/sections';
import { fromDbDate, fromDbIdOrNull } from '../../db/controlPlaneDbValues';
import { getSettingsSectionModel, upsertSettingsSectionValue, type SettingsSectionAttributes } from './settingsSequelizeModels';

type SettingsSectionRow = {
  section_key: string;
  value: Record<string, unknown>;
  created_at: string;
  created_by: number | null;
  updated_at: string;
  updated_by: number | null;
};

const parseSectionValue = (raw: string): Record<string, unknown> => {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // fall through
  }
  return {};
};

const toIsoString = (value: unknown): string => fromDbDate(value)?.toISOString() ?? String(value ?? '');

const mapSectionRow = (row: SettingsSectionAttributes): SettingsSectionRow => ({
  section_key: row.sectionKey,
  value: parseSectionValue(row.value),
  created_at: toIsoString(row.createdAt),
  created_by: fromDbIdOrNull(row.createdBy),
  updated_at: toIsoString(row.updatedAt),
  updated_by: fromDbIdOrNull(row.updatedBy),
});

export async function listSettingsSections(): Promise<SettingsSectionRow[]> {
  const rows = await getSettingsSectionModel().findAll({
    order: [['sectionKey', 'ASC']],
    raw: true,
  });
  return rows.map(mapSectionRow);
}

export async function getSettingsSection(sectionKey: AppSettingsSectionKey): Promise<SettingsSectionRow | undefined> {
  const row = await getSettingsSectionModel().findOne({
    where: { sectionKey },
    raw: true,
  });
  if (!row) return undefined;
  return mapSectionRow(row);
}

export async function upsertSettingsSection(
  sectionKey: AppSettingsSectionKey,
  value: Record<string, unknown>,
  actorId: number | null,
): Promise<void> {
  await upsertSettingsSectionValue(sectionKey, JSON.stringify(value), actorId);
}
