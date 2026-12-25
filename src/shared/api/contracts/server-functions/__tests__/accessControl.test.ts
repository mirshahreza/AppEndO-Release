import { describe, expect, it } from 'vitest';
import {
  AUTHENTICATED_FUNCTION_ACCESS_CONTROL,
  addFunctionAccessListEntry,
  canAccessManagedFunction,
  FUNCTION_ACCESS_CONTRADICTION_RULES,
  normalizeFunctionAccessControl,
  DENIED_FUNCTION_ACCESS_CONTROL,
  parseFunctionAccessControl,
  PUBLIC_FUNCTION_ACCESS_CONTROL,
  reconcileFunctionAccessListConflicts,
  resolveFunctionAccessMode,
} from '../accessControl';

describe('accessControl', () => {
  it('defaults empty ACL to authenticated mode', () => {
    expect(resolveFunctionAccessMode({ allowRoles: [], allowUsers: [], denyRoles: [], denyUsers: [] }))
      .toBe('authenticated');
    expect(normalizeFunctionAccessControl({ allowRoles: [], allowUsers: [], denyRoles: [], denyUsers: [] }))
      .toEqual(AUTHENTICATED_FUNCTION_ACCESS_CONTROL);
  });

  it('infers specific mode when allow/deny lists are populated', () => {
    expect(resolveFunctionAccessMode({
      allowRoles: ['ADMIN'],
      allowUsers: [],
      denyRoles: [],
      denyUsers: [],
    })).toBe('specific');
  });

  it('allows anonymous access for public mode', () => {
    expect(canAccessManagedFunction(
      { isAuthenticated: false, roles: [] },
      PUBLIC_FUNCTION_ACCESS_CONTROL,
    )).toBe(true);
  });

  it('requires authentication for authenticated mode', () => {
    expect(canAccessManagedFunction(
      { isAuthenticated: false, roles: [] },
      AUTHENTICATED_FUNCTION_ACCESS_CONTROL,
    )).toBe(false);
    expect(canAccessManagedFunction(
      { isAuthenticated: true, roles: ['USER'] },
      AUTHENTICATED_FUNCTION_ACCESS_CONTROL,
    )).toBe(true);
  });

  it('bypasses specific ACL for DEVELOPER role', () => {
    const acl = normalizeFunctionAccessControl({
      allowRoles: ['USER'],
      allowUsers: [],
      denyRoles: ['DEVELOPER'],
      denyUsers: [],
    });
    expect(canAccessManagedFunction(
      { isAuthenticated: true, roles: ['DEVELOPER'] },
      acl,
    )).toBe(true);
  });

  it('enforces specific allow lists', () => {
    const acl = normalizeFunctionAccessControl({
      accessMode: 'specific',
      allowRoles: ['DEVELOPER'],
      allowUsers: [],
      denyRoles: [],
      denyUsers: [],
    });

    expect(canAccessManagedFunction({ isAuthenticated: true, roles: ['USER'] }, acl)).toBe(false);
    expect(canAccessManagedFunction({ isAuthenticated: true, roles: ['DEVELOPER'] }, acl)).toBe(true);
  });

  /** #327 A4 — an access list that says nothing, or cannot be read, opens nothing. */
  it('denies a specific ACL without an allow entry', () => {
    const user = { isAuthenticated: true, userId: 7, email: 'user@example.com', roles: ['STAFF'] };
    expect(canAccessManagedFunction(user, DENIED_FUNCTION_ACCESS_CONTROL)).toBe(false);
    expect(canAccessManagedFunction(user, { ...DENIED_FUNCTION_ACCESS_CONTROL, denyUsers: ['8'] })).toBe(false);
    expect(canAccessManagedFunction({ ...user, roles: ['ADMIN'] }, DENIED_FUNCTION_ACCESS_CONTROL)).toBe(true);
  });

  it.each([
    ['broken JSON', '{"accessMode":"specific"'],
    ['a list', ['ADMIN']],
    ['a JSON list', '["ADMIN"]'],
    ['a number', 1],
    ['false', false],
    ['an unknown mode', { accessMode: 'everyone' }],
  ])('denies %s', (_name, value) => {
    expect(canAccessManagedFunction({ isAuthenticated: true, roles: ['STAFF'] }, parseFunctionAccessControl(value))).toBe(false);
  });

  it('keeps the signed-in default when no ACL is stored', () => {
    for (const value of [null, undefined, '', 'null', {}]) {
      expect(parseFunctionAccessControl(value).accessMode).toBe('authenticated');
    }
  });

  it('lets a deny list narrow the signed-in mode without shutting out the others', () => {
    const acl = addFunctionAccessListEntry(AUTHENTICATED_FUNCTION_ACCESS_CONTROL, 'denyUsers', '7');
    expect(acl).toMatchObject({ accessMode: 'authenticated', denyUsers: ['7'] });
    expect(canAccessManagedFunction({ isAuthenticated: true, userId: 7, roles: [] }, acl)).toBe(false);
    expect(canAccessManagedFunction({ isAuthenticated: true, userId: 8, roles: [] }, acl)).toBe(true);
  });

  /** #327 A2 — an email can be taken by someone else, a user id cannot. */
  it('matches an allowed user by id only, and a denied user by id or email', () => {
    const user = { isAuthenticated: true, userId: 7, email: 'User@example.com', roles: [] };
    const allow = (allowUsers: string[]) => normalizeFunctionAccessControl({ accessMode: 'specific', allowUsers });
    expect(canAccessManagedFunction(user, allow(['7']))).toBe(true);
    expect(canAccessManagedFunction(user, allow(['user@example.com']))).toBe(false);
    expect(canAccessManagedFunction(user, normalizeFunctionAccessControl({ accessMode: 'authenticated', denyUsers: ['user@example.com'] }))).toBe(false);
  });

  it('clears ACL lists for non-specific modes on normalize', () => {
    expect(normalizeFunctionAccessControl({
      accessMode: 'public',
      allowRoles: ['ADMIN'],
      allowUsers: ['bob'],
      denyRoles: ['USER'],
      denyUsers: ['alice'],
    })).toEqual(PUBLIC_FUNCTION_ACCESS_CONTROL);
  });

  it('parses JSON access control payloads', () => {
    expect(parseFunctionAccessControl(JSON.stringify({
      accessMode: 'specific',
      allowRoles: ['admin'],
      allowUsers: [],
      denyRoles: [],
      denyUsers: [],
    }))).toEqual({
      accessMode: 'specific',
      allowRoles: ['ADMIN'],
      allowUsers: [],
      denyRoles: [],
      denyUsers: [],
    });
  });

  it('documents contradiction rules for access list storage', () => {
    expect(FUNCTION_ACCESS_CONTRADICTION_RULES.map((rule) => rule.id)).toEqual([
      'role_allow_deny_exclusive',
      'user_allow_deny_exclusive',
      'mode_clears_specific_lists',
    ]);
  });

  it('removes conflicting allow entries when deny wins during normalize', () => {
    expect(normalizeFunctionAccessControl({
      accessMode: 'specific',
      allowRoles: ['DEVELOPER', 'USER'],
      allowUsers: ['7', 'user@example.com'],
      denyRoles: ['DEVELOPER'],
      denyUsers: ['User@Example.com'],
    })).toEqual({
      accessMode: 'specific',
      allowRoles: ['USER'],
      allowUsers: ['7'],
      denyRoles: ['DEVELOPER'],
      denyUsers: ['User@Example.com'],
    });
  });

  it('reconciles explicit allow edits by removing the opposite deny entry', () => {
    expect(addFunctionAccessListEntry({
      accessMode: 'specific',
      allowRoles: [],
      allowUsers: [],
      denyRoles: ['DEVELOPER'],
      denyUsers: [],
    }, 'allowRoles', 'developer')).toEqual({
      accessMode: 'specific',
      allowRoles: ['DEVELOPER'],
      allowUsers: [],
      denyRoles: [],
      denyUsers: [],
    });
  });

  it('reconciles explicit deny edits by removing the opposite allow entry', () => {
    expect(reconcileFunctionAccessListConflicts({
      accessMode: 'specific',
      allowRoles: ['DEVELOPER'],
      allowUsers: [],
      denyRoles: ['DEVELOPER'],
      denyUsers: [],
    }, 'allow')).toEqual({
      accessMode: 'specific',
      allowRoles: ['DEVELOPER'],
      allowUsers: [],
      denyRoles: [],
      denyUsers: [],
    });
  });
});
