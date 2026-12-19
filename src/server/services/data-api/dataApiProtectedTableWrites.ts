import type { EdgeApiOperation, EdgeModelDefinition } from '../../../shared/api/contracts/data-api';

/**
 * Owner decision 2026-12-06 (A8, O-03): the generic Data API may read package-owned `vertical_*` tables but
 * not write them — those writes go through the package routes and stored procedures. The write
 * operations already published under `/api/vertical-product/*` stay (they back existing package screens); a
 * new write operation on a `vertical_*` table and Datasheet row edits are refused.
 */
/** Table-name prefixes the generic Data API may read but not write (package-owned tables). */
export const DATA_API_WRITE_PROTECTED_TABLE_PREFIXES: readonly string[] = ['vertical_'];

const WRITE_OPERATION_KINDS: ReadonlySet<EdgeApiOperation['kind']> = new Set([
  'create',
  'update',
  'patch',
  'delete',
]);

export const PROTECTED_TABLE_WRITE_BLOCKED_MESSAGE =
  'Data API writes to this table are not allowed. Use the owning package routes instead.';

export const isDataApiWriteProtectedTable = (model: Pick<EdgeModelDefinition, 'objectName'>): boolean => {
  const name = String(model.objectName ?? '').trim().toLowerCase();
  return DATA_API_WRITE_PROTECTED_TABLE_PREFIXES.some((prefix) => name.startsWith(prefix));
};

export const isDataApiWriteOperation = (operation: Pick<EdgeApiOperation, 'kind'>): boolean =>
  WRITE_OPERATION_KINDS.has(operation.kind);

/** Default collection operations for a `vertical_*` model keep only the read operations. */
export const withoutProtectedTableWriteOperations = (
  model: Pick<EdgeModelDefinition, 'objectName'>,
  operations: EdgeApiOperation[],
): EdgeApiOperation[] => (
  isDataApiWriteProtectedTable(model)
    ? operations.filter((operation) => !isDataApiWriteOperation(operation))
    : operations
);

/**
 * Refuses a write operation on a `vertical_*` model unless the definition already had an operation
 * with the same id (the published `/api/vertical-product/*` write operations stay).
 */
export const assertNoNewProtectedTableWriteOperations = (
  model: Pick<EdgeModelDefinition, 'objectName'>,
  nextOperations: readonly EdgeApiOperation[],
  existingOperations: readonly EdgeApiOperation[] = [],
): void => {
  if (!isDataApiWriteProtectedTable(model)) {
    return;
  }
  const existingWriteIds = new Set(
    existingOperations.filter(isDataApiWriteOperation).map((operation) => operation.id),
  );
  const added = nextOperations.filter(
    (operation) => isDataApiWriteOperation(operation) && !existingWriteIds.has(operation.id),
  );
  if (added.length > 0) {
    throw new Error(PROTECTED_TABLE_WRITE_BLOCKED_MESSAGE);
  }
};
