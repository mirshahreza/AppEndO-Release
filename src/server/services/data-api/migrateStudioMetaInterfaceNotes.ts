import type { UpsertEdgeModelStudioMetaInput } from '../../../shared/api/contracts/data-api';
import { dataHelpGroupKey } from '../../../shared/lib/dataHelpTranslations';
import { sanitizeLatinSlugInput } from '../../../shared/lib/latinSlug';
import { upsertDataHelpFromLegacyInterfaceNote } from '../platform/dataHelpTranslations.service';

type LegacyColumnMeta = {
  columnName?: string;
  interfaceNotes?: string;
  group?: string;
};

type LegacyAssociationMeta = {
  relationKey?: string;
  interfaceNotes?: string;
};

export function migrateLegacyInterfaceNotesFromStudioMetaInput(
  objectName: string,
  input: UpsertEdgeModelStudioMetaInput,
): { input: UpsertEdgeModelStudioMetaInput; changed: boolean } {
  if (!objectName.trim()) {
    return { input, changed: false };
  }

  let changed = false;
  const columnMeta = input.columnMeta?.map((column) => {
    const legacy = column as LegacyColumnMeta & typeof column;
    const note = legacy.interfaceNotes?.trim();
    if (note && legacy.columnName) {
      upsertDataHelpFromLegacyInterfaceNote(objectName, 'column', legacy.columnName, note);
      changed = true;
    }
    if (!legacy.interfaceNotes) {
      return column;
    }
    const { interfaceNotes: _drop, ...rest } = legacy;
    return rest;
  });

  const associationMeta = input.associationMeta?.map((relation) => {
    const legacy = relation as LegacyAssociationMeta & typeof relation;
    const note = legacy.interfaceNotes?.trim();
    if (note && legacy.relationKey) {
      upsertDataHelpFromLegacyInterfaceNote(objectName, 'relation', legacy.relationKey, note);
      changed = true;
    }
    if (!legacy.interfaceNotes) {
      return relation;
    }
    const { interfaceNotes: _drop, ...rest } = legacy;
    return rest;
  });

  if (!changed) {
    return { input, changed: false };
  }

  return {
    changed: true,
    input: {
      ...input,
      ...(columnMeta ? { columnMeta } : {}),
      ...(associationMeta ? { associationMeta } : {}),
    },
  };
}

export function migrateLegacyInterfaceNotesFromStudioMetaJson(
  objectName: string,
  parsed: Record<string, unknown>,
): { meta: Record<string, unknown>; changed: boolean } {
  const columnMeta = Array.isArray(parsed.columnMeta) ? parsed.columnMeta : [];
  const associationMeta = Array.isArray(parsed.associationMeta) ? parsed.associationMeta : [];

  const migrated = migrateLegacyInterfaceNotesFromStudioMetaInput(objectName, {
    columnMeta: columnMeta as UpsertEdgeModelStudioMetaInput['columnMeta'],
    associationMeta: associationMeta as UpsertEdgeModelStudioMetaInput['associationMeta'],
  });

  if (!migrated.changed) {
    return { meta: parsed, changed: false };
  }

  return {
    changed: true,
    meta: {
      ...parsed,
      ...(migrated.input.columnMeta ? { columnMeta: migrated.input.columnMeta } : {}),
      ...(migrated.input.associationMeta ? { associationMeta: migrated.input.associationMeta } : {}),
    },
  };
}

export function collectDataHelpKeysFromStudioMetaLayout(input: {
  objectName: string;
  columnNames: readonly string[];
  relationKeys: readonly string[];
  groupNames: readonly string[];
}): string[] {
  const object = sanitizeLatinSlugInput(input.objectName.trim());
  if (!object) {
    return [];
  }
  const keys = new Set<string>();
  for (const columnName of input.columnNames) {
    if (columnName.trim()) {
      keys.add(`data.help.${object}.column.${sanitizeLatinSlugInput(columnName.trim())}`);
    }
  }
  for (const relationKey of input.relationKeys) {
    if (relationKey.trim()) {
      keys.add(`data.help.${object}.relation.${sanitizeLatinSlugInput(relationKey.trim())}`);
    }
  }
  for (const groupName of input.groupNames) {
    if (groupName.trim()) {
      keys.add(dataHelpGroupKey(object, groupName));
    }
  }
  return [...keys].sort((a, b) => a.localeCompare(b));
}