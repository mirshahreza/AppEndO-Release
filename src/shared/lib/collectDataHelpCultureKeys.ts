import type { EdgeModelStudioMeta } from '../api/contracts/data-api';
import { sanitizeLatinSlugInput } from './latinSlug';
import { MASTER_TRANSLATION_BUNDLE_ID } from '../api/contracts/platform/cultureTranslations';
import {
  dataHelpColumnKey,
  dataHelpGroupKey,
  dataHelpRelationKey,
} from './dataHelpTranslations';

/**
 * English master values for package culture_keys export from studio-meta subjects.
 * Values come from the active master bundle when present.
 */
export function collectDataHelpCultureKeysForStudioMeta(
  objectName: string,
  meta: EdgeModelStudioMeta,
  masterBundle: Record<string, string>,
): Record<string, string> {
  const object = sanitizeLatinSlugInput(objectName.trim());
  if (!object) {
    return {};
  }

  const keys: Record<string, string> = {};
  const remember = (key: string) => {
    const value = masterBundle[key]?.trim();
    if (value) {
      keys[key] = value;
    }
  };

  for (const column of meta.columnMeta) {
  const columnName = column.columnName.trim();
    if (columnName) {
      remember(dataHelpColumnKey(object, columnName));
    }
  }
  for (const relation of meta.associationMeta) {
    const relationKey = relation.relationKey.trim();
    if (relationKey) {
      remember(dataHelpRelationKey(object, relationKey));
    }
  }
  const groupNames = new Set<string>();
  for (const column of meta.columnMeta) {
    const group = column.group?.trim();
    if (group) {
      groupNames.add(group);
    }
  }
  for (const groupName of groupNames) {
    remember(dataHelpGroupKey(object, groupName));
  }

  return keys;
}

export { MASTER_TRANSLATION_BUNDLE_ID };