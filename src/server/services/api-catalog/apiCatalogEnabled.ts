import { SETTINGS_PATH } from '../../config/settingsFile';
import { getAiSettings } from '../../db/aiSettingsStore';

/** #321 — the API catalog switch (AI settings → agent). On unless turned off; on when settings cannot be read. */
export const isApiCatalogEnabled = (): boolean => {
  try {
    return getAiSettings(SETTINGS_PATH).agent.apiCatalogEnabled !== false;
  } catch {
    return true;
  }
};
