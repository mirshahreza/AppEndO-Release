import { describe, expect, it } from 'vitest';
import {
  formatPrimaryKeyLabel,
  formatSchemaObjectStructureLabel,
} from '../formatSchemaObjectStructure';

const EN: Record<string, string> = {
  'dataStudio.card.columnCount': '{count} columns',
  'dataStudio.card.columnCountOne': '{count} column',
  'dataStudio.card.paramCount': '{count} params',
  'dataStudio.card.paramCountOne': '{count} param',
  'dataStudio.card.primaryKey': 'PK: {key}',
  'dataStudio.card.noPrimaryKey': 'No PK',
};
const t = (key: string): string => EN[key] ?? key;

describe('formatSchemaObjectStructure', () => {
  it('formats table column count and primary key', () => {
    expect(formatSchemaObjectStructureLabel({
      objectKind: 'TABLE',
      columnCount: 5,
      primaryKey: 'id',
    }, t)).toBe('5 columns · PK: id');
  });

  it('formats composite primary keys', () => {
    expect(formatPrimaryKeyLabel(['tenant_id', 'id'])).toBe('tenant_id, id');
    expect(formatSchemaObjectStructureLabel({
      objectKind: 'TABLE',
      columnCount: 2,
      primaryKey: ['tenant_id', 'id'],
    }, t)).toBe('2 columns · PK: tenant_id, id');
  });

  it('formats routines without primary key', () => {
    expect(formatSchemaObjectStructureLabel({
      objectKind: 'STORED_PROCEDURE',
      columnCount: 3,
      primaryKey: null,
    }, t)).toBe('3 params');
  });
});
