import type { PlatformBlobSectionKey } from '../../../shared/api/contracts/settings/scopes';
import { Op } from 'sequelize';
import { fromDbDate, fromDbIdOrNull } from '../../db/controlPlaneDbValues';
import { getSettingsSectionModel, upsertSettingsSectionValue, type SettingsSectionAttributes } from './settingsSequelizeModels';

type PlatformBlobSectionRow = {
  section_key: PlatformBlobSectionKey;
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

const mapRow = (row: SettingsSectionAttributes): PlatformBlobSectionRow => ({
  section_key: row.sectionKey as PlatformBlobSectionKey,
  value: parseSectionValue(row.value),
  created_at: toIsoString(row.createdAt),
  created_by: fromDbIdOrNull(row.createdBy),
  updated_at: toIsoString(row.updatedAt),
  updated_by: fromDbIdOrNull(row.updatedBy),
});

async function listPlatformBlobSections(): Promise<PlatformBlobSectionRow[]> {
  const rows = await getSettingsSectionModel().findAll({
    where: {
      sectionKey: {
        [Op.in]: [
          'ai',
          'cache',
          'platformCultures',
          'platformCultureTranslations',
          'platformWebFonts',
          'platformFeedback',
          'identity-providers',
          'security',
          'scheduler',
          'git',
          'appearancePortalDefaults',
          'appearancePortalThemes',
          'platformRouteLoading',
          'platformStudioTools',
          'platformMessaging',
        ],
      },
    },
    order: [['sectionKey', 'ASC']],
    raw: true,
  });
  return rows.map(mapRow);
}

export async function getPlatformBlobSection(
  sectionKey: PlatformBlobSectionKey,
): Promise<PlatformBlobSectionRow | undefined> {
  const row = await getSettingsSectionModel().findOne({
    where: { sectionKey },
    raw: true,
  });
  if (!row) return undefined;
  return mapRow(row);
}

export async function upsertPlatformBlobSection(
  sectionKey: PlatformBlobSectionKey,
  value: Record<string, unknown>,
  actorId: number | null,
): Promise<void> {
  await upsertSettingsSectionValue(sectionKey, JSON.stringify(value), actorId);
}

async function deletePlatformBlobSection(sectionKey: PlatformBlobSectionKey): Promise<void> {
  await getSettingsSectionModel().destroy({
    where: { sectionKey },
  });
}
