import type { EdgeApiOperation, EdgeModelDefinition } from '../../../shared/api/contracts/data-api';
import { resolveDefaultDataApiWriteFields } from '../../../shared/lib/edgeApiOperations';
import { HttpError } from '../../errors/HttpError';
import { DATA_API_AUDIT_FIELDS } from './dataApiAuditFields';

type WriteModel = Pick<EdgeModelDefinition, 'columns' | 'primaryKey'>;

const isPrimaryKeyColumn = (model: WriteModel, column: EdgeModelDefinition['columns'][number]): boolean => (
  Array.isArray(model.primaryKey)
    ? model.primaryKey.includes(column.name)
    : model.primaryKey === column.name || model.primaryKey === column.field
);

/** The fields of `fields.write`, or the safe default (no key, no secret) when none is listed. */
export const resolveWritableFields = (
  operation: Pick<EdgeApiOperation, 'fields'>,
  model: EdgeModelDefinition,
): string[] => {
  const listed = operation.fields?.write;
  if (!listed?.length) return resolveDefaultDataApiWriteFields(model);
  const names = new Set(listed);
  return model.columns
    .filter((column) => names.has(column.field) || names.has(column.name))
    .map((column) => column.field);
};

/** A key the database does not make up itself: an insert needs it from the caller. */
const isCallerSuppliedKey = (
  model: WriteModel,
  column: EdgeModelDefinition['columns'][number],
): boolean => isPrimaryKeyColumn(model, column) && (
  Array.isArray(model.primaryKey)
  || !(column.sequelizeType === 'INTEGER' || column.dataType?.toLowerCase() === 'bigint')
);

/**
 * Keeps only what the caller may write. Extra fields are dropped, not refused: generated forms send
 * back whole rows. A request that sends only extra fields is an error, not a silent success.
 */
export const pickWritableValues = (input: {
  payload: Record<string, unknown>;
  writableFields: readonly string[];
  model: WriteModel;
  kind: 'create' | 'update' | 'patch';
  /** Created / updated stamps come from the server; only a workflow may set them itself. */
  allowAuditFields: boolean;
}): Record<string, unknown> => {
  const { payload, model, kind } = input;
  const writable = new Set(input.writableFields);
  const picked: Record<string, unknown> = {};
  for (const column of model.columns) {
    const allowed = writable.has(column.field) || (kind === 'create' && isCallerSuppliedKey(model, column));
    if (!allowed) continue;
    const key = [column.field, column.name].find((name) => (
      Object.prototype.hasOwnProperty.call(payload, name) && payload[name] !== undefined
    ));
    if (key === undefined) continue;
    if (!input.allowAuditFields && DATA_API_AUDIT_FIELDS.has(column.field)) continue;
    picked[column.field] = payload[key];
  }
  if (Object.keys(picked).length === 0 && Object.keys(payload).length > 0) {
    throw new HttpError(400, 'The request has no field this operation can write.');
  }
  return picked;
};

/** The columns a write may answer with: the readable ones and the key of the row. */
export const pickReadableValues = (
  row: Record<string, unknown>,
  readableFields: readonly string[],
  model: WriteModel,
): Record<string, unknown> => {
  const keys = model.columns.filter((column) => isPrimaryKeyColumn(model, column)).map((column) => column.field);
  return Object.fromEntries(
    [...new Set([...keys, ...readableFields])]
      .filter((field) => row[field] !== undefined)
      .map((field) => [field, row[field]]),
  );
};
