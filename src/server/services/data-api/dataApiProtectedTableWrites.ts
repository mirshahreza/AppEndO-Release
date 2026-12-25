import type { EdgeApiOperation, EdgeModelDefinition } from '../../../shared/api/contracts/data-api';
import { HttpError } from '../../errors/HttpError';

/**
 * Tables the generic Data API may read but not write.
 *
 * - `base_*` (#327 Q4): platform tables hold logins, roles and sessions. Their rules live in the
 *   platform services, so no Data API write runs on them, new or already published.
 * - `vertical_*` (owner decision 2026-12-06, A8, O-03): package-owned; those writes go through the
 *   package routes. Write operations already published under `/api/vertical-product/*` stay (they
 *   back existing package screens); a new one and Datasheet row edits are refused.
 */
const PLATFORM_TABLE_PREFIX = 'base_';
const PACKAGE_TABLE_PREFIX = 'vertical_';

const WRITE_OPERATION_KINDS: ReadonlySet<EdgeApiOperation['kind']> = new Set([
  'create',
  'update',
  'patch',
  'delete',
]);

export const PROTECTED_TABLE_WRITE_BLOCKED_MESSAGE =
  'Data API writes to this table are not allowed. Use the owning package routes instead.';

export const PLATFORM_TABLE_WRITE_BLOCKED_MESSAGE =
  'Data API writes to platform (base_) tables are not allowed. Remove the write operations; the platform routes change these tables.';

export type ProtectedTableModel =
  & Pick<EdgeModelDefinition, 'objectName'>
  & { sequelize?: Pick<EdgeModelDefinition['sequelize'], 'tableName'> };

/** The model's object name is a label; the table Sequelize writes to counts as well. */
const hasTablePrefix = (model: ProtectedTableModel, prefix: string): boolean => (
  [model.objectName, model.sequelize?.tableName].some((name) => (
    (String(name ?? '').trim().toLowerCase().split('.').pop() ?? '').replace(/^[["`]/, '').startsWith(prefix)
  ))
);

export const isPlatformTable = (model: ProtectedTableModel): boolean => hasTablePrefix(model, PLATFORM_TABLE_PREFIX);

export const isDataApiWriteProtectedTable = (model: ProtectedTableModel): boolean => (
  isPlatformTable(model) || hasTablePrefix(model, PACKAGE_TABLE_PREFIX)
);

/** Why Datasheet edits and new write operations are refused on this table, or null when they are not. */
export const protectedTableWriteMessage = (model: ProtectedTableModel): string | null => {
  if (isPlatformTable(model)) return PLATFORM_TABLE_WRITE_BLOCKED_MESSAGE;
  return isDataApiWriteProtectedTable(model) ? PROTECTED_TABLE_WRITE_BLOCKED_MESSAGE : null;
};

export const isDataApiWriteOperation = (operation: Pick<EdgeApiOperation, 'kind'>): boolean =>
  WRITE_OPERATION_KINDS.has(operation.kind);

const isReadOnlyObject = (model: Partial<Pick<EdgeModelDefinition, 'readOnly' | 'objectType'>>): boolean => (
  model.readOnly === true || model.objectType === 'VIEW'
);

/** Default collection operations for a protected or read-only model keep only the read operations. */
export const withoutProtectedTableWriteOperations = (
  model: ProtectedTableModel & Partial<Pick<EdgeModelDefinition, 'readOnly' | 'objectType'>>,
  operations: EdgeApiOperation[],
): EdgeApiOperation[] => (
  isDataApiWriteProtectedTable(model) || isReadOnlyObject(model)
    ? operations.filter((operation) => !isDataApiWriteOperation(operation))
    : operations
);

/**
 * Refuses write operations on a protected model when a definition is saved. On a `vertical_*` model
 * an operation the definition already had stays; on a `base_*` model none does.
 */
export const assertNoNewProtectedTableWriteOperations = (
  model: ProtectedTableModel,
  nextOperations: readonly EdgeApiOperation[],
  existingOperations: readonly EdgeApiOperation[] = [],
): void => {
  const message = protectedTableWriteMessage(model);
  if (!message) return;
  const keptIds = new Set(
    isPlatformTable(model)
      ? []
      : existingOperations.filter(isDataApiWriteOperation).map((operation) => operation.id),
  );
  if (nextOperations.some((operation) => isDataApiWriteOperation(operation) && !keptIds.has(operation.id))) {
    throw new HttpError(403, message);
  }
};

/** The last check, right before a write runs: covers definitions saved before this rule and packages. */
export const assertDataApiWriteAllowed = (
  model: ProtectedTableModel & Partial<Pick<EdgeModelDefinition, 'readOnly' | 'objectType'>>,
  operation: Pick<EdgeApiOperation, 'kind'>,
): void => {
  if (!isDataApiWriteOperation(operation)) return;
  if (isPlatformTable(model)) throw new HttpError(403, PLATFORM_TABLE_WRITE_BLOCKED_MESSAGE);
  // A view can write through to a protected table under another name.
  if (isReadOnlyObject(model)) throw new HttpError(403, 'This object is read-only.');
};
