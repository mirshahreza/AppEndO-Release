import type {
  EdgeModelDefinition,
  EdgeModelStudioColumnMeta,
  QuerySurfaceBindingDocument,
} from '../../../shared/api/contracts/data-api';
import type { ListWhereColumnMap } from '../../../shared/ui/list-filter/listWhereQuery';
import {
  resolveEffectiveFilterRole,
  columnParticipatesInListWhere,
} from '../../domain/data-api/querySurfaceDefaultHeuristics';
import { grantAllowsPrincipal, type QuerySurfacePrincipal } from '../../domain/data-api/querySurfaceGrants';

type EdgeModelColumnDefinition = EdgeModelDefinition['columns'][number];

/** Binary, JSON and XML columns never take part in list filters. */
const NON_FILTERABLE_TYPE = /BINARY|VARBINARY|IMAGE|BLOB|BYTEA|JSON|XML|GEOGRAPHY|GEOMETRY|HIERARCHYID/i;
const DATE_TYPE = /DATE|TIME/i;
const BOOLEAN_TYPE = /^(BIT|BOOL|BOOLEAN)$/i;
const NUMBER_TYPE = /INT|DECIMAL|NUMERIC|FLOAT|REAL|DOUBLE|MONEY/i;
/** Ids and reference codes compare exactly ("5" must not match region 15), even when stored as text. */
const REFERENCE_FIELD = /(^id$|Id$|_id$|ID$|Code$|_code$)/;
/** Unique codes people type in part (a username, a phone number) keep partial matching. */
const UNIQUE_TEXT_CODE_FIELD = /(user_?name|national_?(id|code)|phone|mobile|email|tracking|family_?code|serial|card_?no)/i;

const columnListWhereType = (sqlType: string): ListWhereColumnMap[string]['type'] => {
  if (DATE_TYPE.test(sqlType)) return 'date';
  if (BOOLEAN_TYPE.test(sqlType)) return 'boolean';
  if (NUMBER_TYPE.test(sqlType)) return 'number';
  return 'string';
};

/**
 * How a column filters in a list. The SQL dataType is the source (sequelizeType says STRING for
 * datetime2). Text matches in part only when it is meaningful text or a unique code; ids, foreign
 * keys and reference codes match exactly. Returns null for columns that never filter.
 */
export const edgeColumnListWhere = (
  column: EdgeModelColumnDefinition,
): ListWhereColumnMap[string] | null => {
  const sqlType = String(column.dataType || column.sequelizeType || '');
  if (NON_FILTERABLE_TYPE.test(sqlType)) return null;
  const type = columnListWhereType(sqlType);
  const field = column.field;
  const isReference = column.isPrimaryKey || column.isForeignKey || REFERENCE_FIELD.test(field);
  const preferContains = type === 'string' && (UNIQUE_TEXT_CODE_FIELD.test(field) || !isReference);
  return { path: field, type, preferContains };
};

export const edgeModelListWhereColumns = (model: EdgeModelDefinition): ListWhereColumnMap => {
  const map: ListWhereColumnMap = {};
  for (const column of model.columns) {
    const entry = edgeColumnListWhere(column);
    if (entry) map[column.field] = entry;
  }
  return map;
};

export const edgeModelListWhereColumnsFromRoles = (
  model: EdgeModelDefinition,
  columnMeta: readonly EdgeModelStudioColumnMeta[],
  binding: QuerySurfaceBindingDocument,
  principal: QuerySurfacePrincipal,
  allowedFields: Set<string>,
): ListWhereColumnMap => {
  const map: ListWhereColumnMap = {};
  for (const column of model.columns) {
    const field = column.field;
    if (!allowedFields.has(field) && !allowedFields.has(column.name)) {
      continue;
    }
    const role = resolveEffectiveFilterRole(column, columnMeta);
    if (!columnParticipatesInListWhere(role)) {
      continue;
    }
    if (role === 'restricted') {
      const grant = binding.columnWhereGrants[field] ?? binding.columnWhereGrants[column.name];
      if (!grantAllowsPrincipal(grant, principal)) {
        continue;
      }
    }
    const entry = edgeColumnListWhere(column);
    if (entry) map[field] = entry;
  }
  return map;
};
