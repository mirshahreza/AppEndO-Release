import { describe, expect, it } from 'vitest';
import type { EdgeApiOperation } from '../../../../shared/api/contracts/data-api';
import {
  PROTECTED_TABLE_WRITE_BLOCKED_MESSAGE,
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

describe('dataApiProtectedTableWrites (owner decision A8)', () => {
  it('recognises vertical_* tables only', () => {
    expect(isDataApiWriteProtectedTable(vertical)).toBe(true);
    expect(isDataApiWriteProtectedTable({ objectName: 'VERTICAL_Members' })).toBe(true);
    expect(isDataApiWriteProtectedTable(base)).toBe(false);
  });

  it('keeps only read operations in the defaults for a vertical_* model', () => {
    const ops = [op('l', 'list'), op('g', 'getOne'), op('c', 'create'), op('d', 'delete')];
    expect(withoutProtectedTableWriteOperations(vertical, ops).map((item) => item.id)).toEqual(['l', 'g']);
    expect(withoutProtectedTableWriteOperations(base, ops)).toHaveLength(4);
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
    expect(() => assertNoNewProtectedTableWriteOperations(base, [op('c', 'create')])).not.toThrow();
  });
});
