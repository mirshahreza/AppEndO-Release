const readNestedRowValue = (row: Record<string, unknown>, field: string): unknown => {
  if (!field.includes('.')) {
    return row[field];
  }
  return field.split('.').reduce<unknown>((current, segment) => {
    if (current === null || current === undefined || typeof current !== 'object') {
      return undefined;
    }
    return (current as Record<string, unknown>)[segment];
  }, row);
};

const collectSearchableStrings = (value: unknown): string[] => {
  if (value === null || value === undefined) {
    return [];
  }
  if (Array.isArray(value)) {
    return value.flatMap((entry) => collectSearchableStrings(entry));
  }
  if (typeof value === 'object') {
    return [JSON.stringify(value)];
  }
  return [String(value)];
};

export const rowMatchesToolbarSearch = (
  row: Record<string, unknown>,
  query: string,
  searchFields: readonly string[] | undefined,
): boolean => {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return true;
  }
  if (searchFields?.length) {
    return searchFields.some((field) => (
      collectSearchableStrings(readNestedRowValue(row, field)).some((entry) => (
        entry.toLowerCase().includes(needle)
      ))
    ));
  }
  return Object.values(row).some((value) => (
    collectSearchableStrings(value).some((entry) => entry.toLowerCase().includes(needle))
  ));
};