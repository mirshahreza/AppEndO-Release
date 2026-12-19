import { getCachedFlatSettings } from '../settings/appSettingsCache';
import type { MergedContextEntry } from './sessionContextTypes';

/** Flat app settings exposed as server-only `app.*` session context keys. */
const APP_CONTEXT_SETTING_KEYS = [
  'defaultCulture',
  'productId',
  'platformName',
] as const;

export const mergeAppContextEntries = (): Record<string, MergedContextEntry> => {
  const flat = getCachedFlatSettings();
  const merged: Record<string, MergedContextEntry> = {};

  for (const key of APP_CONTEXT_SETTING_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(flat, key)) continue;
    merged[`app.${key}`] = {
      value: flat[key],
      visibility: 'SERVER',
    };
  }

  return merged;
};