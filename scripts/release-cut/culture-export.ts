/**
 * Promotes admin culture overrides into the repo culture packs so the result is a git diff.
 * Does not change settings or the database.
 *
 *   npm run culture:export
 */
import fs from 'node:fs';
import path from 'node:path';
import { applyOverridesToPack, listKeptOverrides } from './cultureSettingsDiff';
import { readSettingsForCultureReport, readStoredCulture, resolveSettingsPath } from './readSettingsForCultureReport';

const PACK_BY_CULTURE: Record<string, string> = {
  us: 'private-vertical.us.json',
  ir: 'private-vertical.ir.json',
  iq: 'private-vertical.iq.json',
};

const overlayDir = path.join(
  process.cwd(),
  'src',
  'core',
  'system-extensions',
  'culture-packs',
  'overlays',
);

const settingsPath = resolveSettingsPath();
const settings = readSettingsForCultureReport(settingsPath);
if (!settings) {
  console.error(`No settings file at ${settingsPath}. Nothing exported.`);
  process.exitCode = 1;
} else {
  const stored = readStoredCulture(settings);
  let written = 0;
  for (const [cultureId, fileName] of Object.entries(PACK_BY_CULTURE)) {
    const overrides = stored.cultureOverrides[cultureId];
    if (!overrides || Object.keys(overrides).length === 0) continue;
    const packPath = path.join(overlayDir, fileName);
    const pack = fs.existsSync(packPath)
      ? JSON.parse(fs.readFileSync(packPath, 'utf8')) as Record<string, string>
      : {};
    const next = applyOverridesToPack(pack, overrides);
    fs.mkdirSync(overlayDir, { recursive: true });
    fs.writeFileSync(packPath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    written += Object.keys(overrides).length;
    console.log(`Updated ${path.relative(process.cwd(), packPath)} with ${Object.keys(overrides).length} override(s).`);
  }
  console.log(`Exported ${written} admin override(s) into repo culture packs (${listKeptOverrides(stored.cultureOverrides).length} total). Settings were not modified.`);
}
