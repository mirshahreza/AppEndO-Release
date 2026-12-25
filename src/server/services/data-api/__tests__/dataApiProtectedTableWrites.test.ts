import { describe, expect, it } from 'vitest';
import type { EdgeApiOperation } from '../../../../shared/api/contracts/data-api';
import {
  PLATFORM_TABLE_WRITE_BLOCKED_MESSAGE,
  PROTECTED_TABLE_WRITE_BLOCKED_MESSAGE,
  assertDataApiWriteAllowed,
  assertNoNewProtectedTableWriteOperations,
  isDataApiWriteProtectedTable,
  withoutProtectedTableWriteOperations,
} from '../dataApiProtectedTableWrites';

const op = (id: string, kind: EdgeApiOperation['kind']): EdgeApiOperation => ({
  id,
  kind,
  method: kind === 'list' || kind === 'getOne' ? 'GET' : 'POST',
  pathPattern: '/',
  enabled: true,
} as EdgeApiOperation);

const vertical = { objectName: 'vertical_institutes' };
const base = { objectName: 'base_users' };
const other = { objectName: 'orders' };

describe('dataApiProtectedTableWrites (owner decision A8)', () => {
  it('recognises vertical_* and base_* tables only', () => {
    expect(isDataApiWriteProtectedTable(vertical)).toBe(true);
    expect(isDataApiWriteProtectedTable({ objectName: 'VERTICAL_Members' })).toBe(true);
    expect(isDataApiWriteProtectedTable(base)).toBe(true);
    expect(isDataApiWriteProtectedTable({ objectName: 'people', sequelize: { tableName: 'BASE_users' } })).toBe(true);
    expect(isDataApiWriteProtectedTable(other)).toBe(false);
  });

  it('keeps only read operations in the defaults for a vertical_* model', () => {
    const ops = [op('l', 'list'), op('g', 'getOne'), op('c', 'create'), op('d', 'delete')];
    expect(withoutProtectedTableWriteOperations(vertical, ops).map((item) => item.id)).toEqual(['l', 'g']);
    expect(withoutProtectedTableWriteOperations(base, ops).map((item) => item.id)).toEqual(['l', 'g']);
    expect(withoutProtectedTableWriteOperations(other, ops)).toHaveLength(4);
    expect(withoutProtectedTableWriteOperations({ ...other, objectType: 'VIEW' }, ops)).toHaveLength(2);
  });

  it('refuses a new write operation on a vertical_* model', () => {
    expect(() => assertNoNewProtectedTableWriteOperations(vertical, [op('l', 'list'), op('c', 'create')]))
      .toThrow(PROTECTED_TABLE_WRITE_BLOCKED_MESSAGE);
  });

  it('keeps write operations the definition already had', () => {
    const existing = [op('l', 'list'), op('c', 'create'), op('u', 'update')];
    expect(() => assertNoNewProtectedTableWriteOperations(vertical, existing, existing)).not.toThrow();
    expect(() => assertNoNewProtectedTableWriteOperations(vertical, [...existing, op('d', 'delete')], existing))
      .toThrow(PROTECTED_TABLE_WRITE_BLOCKED_MESSAGE);
  });

  it('allows any operation on other tables', () => {
    expect(() => assertNoNewProtectedTableWriteOperations(other, [op('c', 'create')])).not.toThrow();
  });

  it('refuses every write on a base_* table, also one the definition already had (#327 Q4)', () => {
    const existing = [op('l', 'list'), op('u', 'update')];
    expect(() => assertNoNewProtectedTableWriteOperations(base, existing, existing))
      .toThrow(PLATFORM_TABLE_WRITE_BLOCKED_MESSAGE);
    expect(() => assertNoNewProtectedTableWriteOperations(base, [op('l', 'list')], existing)).not.toThrow();
  });

  it('refuses the write again when it runs', () => {
    expect(() => assertDataApiWriteAllowed(base, op('u', 'update'))).toThrow(PLATFORM_TABLE_WRITE_BLOCKED_MESSAGE);
    expect(() => assertDataApiWriteAllowed({ ...other, objectType: 'VIEW' }, op('c', 'create'))).toThrow('read-only');
    expect(() => assertDataApiWriteAllowed(base, op('l', 'list'))).not.toThrow();
    expect(() => assertDataApiWriteAllowed(vertical, op('u', 'update'))).not.toThrow();
    expect(() => assertDataApiWriteAllowed(other, op('u', 'update'))).not.toThrow();
  });
});
