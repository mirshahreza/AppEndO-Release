/**
 * Seed iq (Arabic) display titles for shipped platform Base Info vocabulary (canonical English titles).
 * Legacy-origin geo nodes (the Iraq geo tree the ETL builds) are skipped: the ETL owns their titles
 * (scripts/vertical-etl/geo/persistGeoPlaceholderIqTitles.ts, migrate-geo.ts).
 *
 *   npx tsx scripts/seed/persist-core-base-info-iq-titles.ts
 */
import { SETTINGS_PATH } from '../../src/server/config/settingsFile';
import { ensureControlPlaneInitialized } from '../../src/server/db/controlPlaneInit';
import { closeControlPlaneScriptPools } from '../lib/closeControlPlaneScriptPools';
import { ensureBaseInfoCultureTextTable } from '../../src/server/domain/base-info/baseInfoCultureTextSequelizeModel';
import { rebuildAllBaseInfoCultureTextFromTranslationStore } from '../../src/server/domain/base-info/baseInfoCultureTextSqlSync';
import { recomputeAllBaseInfoTitlePaths } from '../../src/server/domain/base-info/baseInfoTitlePath';
import { ensureBaseInfoTitlePathTable } from '../../src/server/domain/base-info/baseInfoTitlePathSequelizeModel';
import { persistBaseInfoLocaleTextsBulk } from '../../src/server/domain/base-info/baseInfoCultureTranslationStore';
import { getBaseInfoModel } from '../../src/server/domain/base-info/baseInfoSequelizeModels';
import { isLegacyOriginGeoBaseInfo } from '../../src/shared/lib/baseInfoLegacyGeoNode';
import { CORE_BASE_INFO_IQ_TITLES_BY_ENGLISH } from './coreBaseInfoIqTitlesByEnglish';

async function main(): Promise<void> {
  await ensureControlPlaneInitialized(SETTINGS_PATH, { ensureSchema: false, seedSampleData: false });

  const rows = (await getBaseInfoModel().findAll({
    attributes: ['id', 'title', 'shortName', 'metadata'],
    raw: true,
  })).map((row) => ({ ...row, id: String(row.id) }));

  const entries: Array<{ baseInfoId: string; locales: { iq: { title: string } } }> = [];

  for (const row of rows) {
    const canonical = String(row.title ?? '').trim();
    if (!canonical || isLegacyOriginGeoBaseInfo(row)) {
      continue;
    }
    const mapped = CORE_BASE_INFO_IQ_TITLES_BY_ENGLISH[canonical];
    if (mapped) {
      entries.push({
        baseInfoId: row.id,
        locales: { iq: { title: mapped } },
      });
    }
  }

  if (entries.length > 0) {
    persistBaseInfoLocaleTextsBulk(entries);
  }

  console.log(`[base-info-iq] persisted ${entries.length} iq title override(s).`);

  await ensureBaseInfoCultureTextTable();
  await ensureBaseInfoTitlePathTable();
  const mirrored = await rebuildAllBaseInfoCultureTextFromTranslationStore();
  console.log('[base-info-iq] mirrored base_info_culture_text rows:', mirrored);
  await recomputeAllBaseInfoTitlePaths();
  console.log('[base-info-iq] recomputed base_info_title_path.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => closeControlPlaneScriptPools());
