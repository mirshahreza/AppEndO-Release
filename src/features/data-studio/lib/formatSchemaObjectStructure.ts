import type { DataStudioExplorerObjectKind } from '../types';

export const formatPrimaryKeyLabel = (primaryKey: string | string[] | null | undefined): string | null => {
  if (!primaryKey) {
    return null;
  }

  if (Array.isArray(primaryKey)) {
    const parts = primaryKey.filter((part) => part.trim().length > 0);
    return parts.length > 0 ? parts.join(', ') : null;
  }

  return primaryKey.trim() || null;
};

const isRoutineExplorerObjectKind = (objectKind: DataStudioExplorerObjectKind): boolean => (
  objectKind === 'STORED_PROCEDURE'
  || objectKind === 'SCALAR_FUNCTION'
  || objectKind === 'TABLE_VALUED_FUNCTION'
);

export const formatSchemaObjectStructureLabel = (
  input: {
    objectKind: DataStudioExplorerObjectKind;
    columnCount: number;
    primaryKey: string | string[] | null;
  },
  t: (key: string) => string,
): string => {
  const isRoutine = isRoutineExplorerObjectKind(input.objectKind);
  const one = input.columnCount === 1;
  const countKey = isRoutine
    ? (one ? 'dataStudio.card.paramCountOne' : 'dataStudio.card.paramCount')
    : (one ? 'dataStudio.card.columnCountOne' : 'dataStudio.card.columnCount');
  const countLabel = t(countKey).replace('{count}', String(input.columnCount));

  if (isRoutine) {
    return countLabel;
  }

  const primaryKeyLabel = formatPrimaryKeyLabel(input.primaryKey);
  return primaryKeyLabel
    ? `${countLabel} · ${t('dataStudio.card.primaryKey').replace('{key}', primaryKeyLabel)}`
    : `${countLabel} · ${t('dataStudio.card.noPrimaryKey')}`;
};
