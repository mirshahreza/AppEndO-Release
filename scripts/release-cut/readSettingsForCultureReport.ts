import fs from 'node:fs';
import path from 'node:path';
import { assertSettingsTextIsNotLegacy } from './cultureSettingsDiff';

export function resolveSettingsPath(): string {
  const fromEnv = process.env.APPENDO_SETTINGS_PATH?.trim() || process.env.VERTICAL_SETTINGS_PATH?.trim();
  return fromEnv || path.join(process.cwd(), 'settings.json');
}

export function readSettingsForCultureReport(settingsPath: string): Record<string, unknown> | null {
  if (!fs.existsSync(settingsPath)) return null;
  const text = fs.readFileSync(settingsPath, 'utf8');
  assertSettingsTextIsNotLegacy(text);
  return JSON.parse(text) as Record<string, unknown>;
}

export function readStoredCulture(settings: Record<string, unknown> | null): {
  bundles: Record<string, Record<string, string>>;
  cultureOverrides: Record<string, Record<string, string>>;
} {
  const raw = settings?.platformCultureTranslations;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { bundles: {}, cultureOverrides: {} };
  }
  const record = raw as Record<string, unknown>;
  const bundles = record.bundles && typeof record.bundles === 'object'
    ? record.bundles as Record<string, Record<string, string>>
    : {};
  const cultureOverrides = record.cultureOverrides && typeof record.cultureOverrides === 'object'
    ? record.cultureOverrides as Record<string, Record<string, string>>
    : {};
  return { bundles, cultureOverrides };
}
