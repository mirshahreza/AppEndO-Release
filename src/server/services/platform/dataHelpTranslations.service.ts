import { SETTINGS_PATH } from '../../config/settingsFile';
import {
  bootstrapCultureTranslationRuntime,
  toCultureTranslationsBootMeta,
} from '../../../core/culture/CultureTranslationOverrides';
import {
  MASTER_TRANSLATION_BUNDLE_ID,
  type PlatformCultureTranslationsConfig,
} from '../../../shared/api/contracts/platform/cultureTranslations';
import {
  dataHelpColumnKey,
  dataHelpGroupKey,
  dataHelpRelationKey,
  isDataHelpTranslationKey,
} from '../../../shared/lib/dataHelpTranslations';
import {
  getPlatformCultureTranslationsConfig,
  savePlatformCultureTranslationsConfig,
} from '../../db/platformCultureTranslationsStore';
import { bootstrapServerCultureTranslationsCache } from './platformCultureTranslationsRuntimeCache';
import { sanitizeLatinSlugInput } from '../../../shared/lib/latinSlug';

const applyRuntime = (config: PlatformCultureTranslationsConfig): PlatformCultureTranslationsConfig => {
  bootstrapServerCultureTranslationsCache(config);
  bootstrapCultureTranslationRuntime(toCultureTranslationsBootMeta(config));
  return config;
};

const removeKeyFromConfig = (
  config: PlatformCultureTranslationsConfig,
  translationKey: string,
): PlatformCultureTranslationsConfig => {
  const bundles: PlatformCultureTranslationsConfig['bundles'] = {};
  for (const [bundleId, bundle] of Object.entries(config.bundles)) {
    if (!(translationKey in bundle)) {
      bundles[bundleId] = bundle;
      continue;
    }
    const next = { ...bundle };
    delete next[translationKey];
    bundles[bundleId] = next;
  }

  const cultureOverrides: PlatformCultureTranslationsConfig['cultureOverrides'] = {};
  for (const [cultureId, overrides] of Object.entries(config.cultureOverrides)) {
    if (!(translationKey in overrides)) {
      cultureOverrides[cultureId] = overrides;
      continue;
    }
    const next = { ...overrides };
    delete next[translationKey];
    cultureOverrides[cultureId] = next;
  }

  return {
    ...config,
    revision: config.revision + 1,
    bundles,
    cultureOverrides,
  };
};

export type UpsertDataHelpTranslationInput = {
  key: string;
  masterValue: string;
  cultureId?: string;
  cultureValue?: string;
};

export function upsertDataHelpTranslation(
  input: UpsertDataHelpTranslationInput,
  settingsPath: string = SETTINGS_PATH,
): { revision: number } {
  const key = input.key.trim();
  if (!key || !isDataHelpTranslationKey(key)) {
    throw new Error('Invalid data help translation key.');
  }

  const config = getPlatformCultureTranslationsConfig(settingsPath);
  const masterValue = input.masterValue.trim();
  const cultureId = input.cultureId?.trim() ?? '';
  const cultureValue = input.cultureValue?.trim() ?? '';

  let next: PlatformCultureTranslationsConfig = { ...config, revision: config.revision + 1 };

  const master = { ...(next.bundles[MASTER_TRANSLATION_BUNDLE_ID] ?? {}) };
  if (masterValue) {
    master[key] = masterValue;
  } else {
    delete master[key];
  }
  next = {
    ...next,
    bundles: {
      ...next.bundles,
      [MASTER_TRANSLATION_BUNDLE_ID]: master,
    },
  };

  if (cultureId) {
    const overrides = { ...(next.cultureOverrides[cultureId] ?? {}) };
    if (cultureValue) {
      overrides[key] = cultureValue;
    } else {
      delete overrides[key];
    }
    next = {
      ...next,
      cultureOverrides: {
        ...next.cultureOverrides,
        [cultureId]: overrides,
      },
    };
  }

  const saved = savePlatformCultureTranslationsConfig(settingsPath, next);
  applyRuntime(saved);
  return { revision: saved.revision };
}

export function removeDataHelpTranslation(
  key: string,
  settingsPath: string = SETTINGS_PATH,
): void {
  const translationKey = key.trim();
  if (!translationKey || !isDataHelpTranslationKey(translationKey)) {
    return;
  }
  const config = getPlatformCultureTranslationsConfig(settingsPath);
  const next = removeKeyFromConfig(config, translationKey);
  if (next.revision === config.revision) {
    return;
  }
  applyRuntime(savePlatformCultureTranslationsConfig(settingsPath, next));
}

export function renameDataHelpColumnTranslation(
  objectName: string,
  previousColumnName: string,
  nextColumnName: string,
  settingsPath: string = SETTINGS_PATH,
): void {
  const previous = previousColumnName.trim();
  const next = nextColumnName.trim();
  if (!previous || !next || previous === next) {
    return;
  }
  moveDataHelpTranslationKey(
    dataHelpColumnKey(objectName, previous),
    dataHelpColumnKey(objectName, next),
    settingsPath,
  );
}

export function renameDataHelpGroupTranslation(
  objectName: string,
  previousGroupName: string,
  nextGroupName: string,
  settingsPath: string = SETTINGS_PATH,
): void {
  const previous = sanitizeLatinSlugInput(previousGroupName.trim());
  const next = sanitizeLatinSlugInput(nextGroupName.trim());
  if (!previous || !next || previous === next) {
    return;
  }
  moveDataHelpTranslationKey(
    dataHelpGroupKey(objectName, previousGroupName),
    dataHelpGroupKey(objectName, nextGroupName),
    settingsPath,
  );
}

export function renameDataHelpRelationTranslation(
  objectName: string,
  previousRelationKey: string,
  nextRelationKey: string,
  settingsPath: string = SETTINGS_PATH,
): void {
  const previous = previousRelationKey.trim();
  const next = nextRelationKey.trim();
  if (!previous || !next || previous === next) {
    return;
  }
  moveDataHelpTranslationKey(
    dataHelpRelationKey(objectName, previous),
    dataHelpRelationKey(objectName, next),
    settingsPath,
  );
}

function moveDataHelpTranslationKey(
  previousKey: string,
  nextKey: string,
  settingsPath: string,
): void {
  if (previousKey === nextKey) {
    return;
  }
  const config = getPlatformCultureTranslationsConfig(settingsPath);
  const master = config.bundles[MASTER_TRANSLATION_BUNDLE_ID] ?? {};
  const value = master[previousKey];
  if (value === undefined) {
    removeDataHelpTranslation(previousKey, settingsPath);
    return;
  }
  upsertDataHelpTranslation({ key: nextKey, masterValue: value }, settingsPath);
  removeDataHelpTranslation(previousKey, settingsPath);
}

export function upsertDataHelpFromLegacyInterfaceNote(
  objectName: string,
  kind: 'column' | 'relation' | 'group',
  subjectKey: string,
  body: string,
  settingsPath: string = SETTINGS_PATH,
): void {
  const trimmed = body.trim();
  if (!trimmed) {
    return;
  }
  const key = kind === 'column'
    ? dataHelpColumnKey(objectName, subjectKey)
    : kind === 'relation'
      ? dataHelpRelationKey(objectName, subjectKey)
      : dataHelpGroupKey(objectName, subjectKey);
  const config = getPlatformCultureTranslationsConfig(settingsPath);
  const master = config.bundles[MASTER_TRANSLATION_BUNDLE_ID] ?? {};
  if (master[key] === trimmed) {
    return;
  }
  upsertDataHelpTranslation({ key, masterValue: trimmed }, settingsPath);
}