import { describe, expect, it } from 'vitest';
import {
  applyEntityAccessDecision,
  applyEntityAccessSelection,
  buildRoleAccessEntityKey,
  buildUserAccessEntityKeys,
  entityInAccessList,
  resolveEntityFunctionAccessDecision,
  resolvePrimaryUserAccessEntityKey,
} from '../entityAccess';

describe('entityAccess', () => {
  it('builds user entity keys from id and email', () => {
    expect(buildUserAccessEntityKeys(7, 'user@example.com')).toEqual(['7', 'user@example.com']);
    expect(resolvePrimaryUserAccessEntityKey(7)).toBe('7');
  });

  it('normalizes role entity keys', () => {
    expect(buildRoleAccessEntityKey('developer')).toBe('DEVELOPER');
  });

  it('finds a user in an allow list by id only, and in a deny list by id or email', () => {
    const acl = {
      accessMode: 'specific' as const,
      allowRoles: [],
      allowUsers: ['User@Example.com', '7'],
      denyRoles: [],
      denyUsers: ['Other@Example.com'],
    };

    expect(entityInAccessList(acl, 'user', ['7', 'x@example.com'], 'allow')).toBe(true);
    expect(entityInAccessList(acl, 'user', ['8', 'user@example.com'], 'allow')).toBe(false);
    expect(entityInAccessList(acl, 'user', ['8', 'other@example.com'], 'deny')).toBe(true);
    expect(entityInAccessList(acl, 'user', ['9'], 'allow')).toBe(false);
  });

  it('adds allow user and removes same user from deny list', () => {
    const next = applyEntityAccessSelection(
      {
        accessMode: 'authenticated',
        allowRoles: [],
        allowUsers: [],
        denyRoles: [],
        denyUsers: ['user@example.com'],
      },
      'user',
      ['7', 'user@example.com'],
      '7',
      'allow',
      true,
    );

    expect(next.accessMode).toBe('specific');
    expect(next.allowUsers).toEqual(['7']);
    expect(next.denyUsers).toEqual([]);
  });

  it('replaces an old email entry with the id when the user is allowed again', () => {
    const next = applyEntityAccessDecision(
      { accessMode: 'specific', allowRoles: [], allowUsers: ['user@example.com', '9'], denyRoles: [], denyUsers: [] },
      'user', ['7', 'user@example.com'], '7', 'allow',
    );
    expect(next.allowUsers).toEqual(['9', '7']);
  });

  it('keeps an open function open to the others when one user is denied, then cleared', () => {
    const open = { accessMode: 'authenticated' as const, allowRoles: [], allowUsers: [], denyRoles: [], denyUsers: [] };
    const denied = applyEntityAccessDecision(open, 'user', ['7'], '7', 'deny');
    expect(denied).toEqual({ ...open, denyUsers: ['7'] });
    expect(applyEntityAccessDecision(denied, 'user', ['7'], '7', 'none')).toEqual(open);
  });

  it('removes role from deny list when unselected', () => {
    const next = applyEntityAccessSelection(
      {
        accessMode: 'specific',
        allowRoles: [],
        allowUsers: [],
        denyRoles: ['DEVELOPER', 'USER'],
        denyUsers: [],
      },
      'role',
      ['DEVELOPER'],
      'DEVELOPER',
      'deny',
      false,
    );

    expect(next.denyRoles).toEqual(['USER']);
  });

  it('resolves unified access decisions from allow and deny lists', () => {
    const acl = {
      accessMode: 'specific' as const,
      allowRoles: [],
      allowUsers: ['7'],
      denyRoles: [],
      denyUsers: [],
    };

    expect(resolveEntityFunctionAccessDecision(acl, 'user', ['7', 'user@example.com'])).toBe('allow');
    expect(resolveEntityFunctionAccessDecision({
      ...acl,
      allowUsers: [],
      denyUsers: ['user@example.com'],
    }, 'user', ['7', 'user@example.com'])).toBe('deny');
    expect(resolveEntityFunctionAccessDecision({
      accessMode: 'authenticated',
      allowRoles: [],
      allowUsers: [],
      denyRoles: [],
      denyUsers: [],
    }, 'user', ['7', 'user@example.com'])).toBe('none');
  });

  it('sorts entries by folder then name then id', async () => {
    const { compareEntityFunctionAccessEntries, sortEntityFunctionAccessEntries } = await import('../entityAccess');
    const entries = sortEntityFunctionAccessEntries([
      {
        id: 'b-fn',
        name: 'beta',
        method: 'GET',
        path: '/api/b',
        folder: 'auth',
        accessMode: 'authenticated',
        decision: 'none',
        editable: true,
      },
      {
        id: 'a-fn',
        name: 'alpha',
        method: 'GET',
        path: '/api/a',
        folder: 'auth',
        accessMode: 'authenticated',
        decision: 'allow',
        editable: true,
      },
      {
        id: 'z-fn',
        name: 'zebra',
        method: 'GET',
        path: '/api/z',
        folder: 'users',
        accessMode: 'authenticated',
        decision: 'deny',
        editable: true,
      },
    ]);

    expect(entries.map((entry) => entry.name)).toEqual(['alpha', 'beta', 'zebra']);
    expect(compareEntityFunctionAccessEntries(entries[0], entries[1])).toBeLessThan(0);
  });

  it('applies unified none decision by clearing both lists', () => {
    const next = applyEntityAccessDecision(
      {
        accessMode: 'specific',
        allowRoles: [],
        allowUsers: ['user@example.com'],
        denyRoles: [],
        denyUsers: ['user@example.com'],
      },
      'user',
      ['7', 'user@example.com'],
      '7',
      'none',
    );

    expect(next.allowUsers).toEqual([]);
    expect(next.denyUsers).toEqual([]);
  });
});
