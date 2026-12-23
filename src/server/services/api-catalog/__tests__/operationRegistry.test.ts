import { describe, expect, it } from 'vitest';
import {
  OperationRegistry,
  buildDefaultDispatchRequest,
  checkOperationVisibility,
  effectiveRisk,
  fillRoutePath,
  type OperationDefinition,
} from '../operationRegistry';
import { isForbiddenOperationPath } from '../forbiddenSurfaces';
import { MY_SCHEDULES_OPERATIONS } from '../../../routes/my-schedules.routes.descriptions';
import { normalizeRouteShape } from '../../../../shared/api/contracts/api-catalog/routeShape';
import { searchOperations, normalizeSearchText } from '../operationSearch';
import { resetOperationTextForTests } from '../operationText';

const op = (overrides: Partial<OperationDefinition>): OperationDefinition => ({
  id: 'core.users.list',
  catalogId: 'core',
  routes: [{ method: 'GET', path: '/api/users' }],
  summary: 'Lists users.',
  purpose: 'Find a user.',
  titleKey: 't.users.list',
  examplesKey: 'e.users.list',
  input: { type: 'object', properties: {}, additionalProperties: false },
  risk: 'read',
  ...overrides,
});

const principal = { isAdmin: true, roles: ['ADMIN'], userId: 1, isAuthenticated: true };
const allow = async () => true;
const state = { enabled: true, attachedCatalogIds: new Set(['core']) };

describe('operation registry', () => {
  it('rejects duplicate ids and composite operations without run()', () => {
    const registry = new OperationRegistry();
    registry.register([op({})]);
    expect(() => registry.register([op({})])).toThrow(/duplicate/);
    expect(() => registry.register([op({
      id: 'core.x.y',
      routes: [{ method: 'GET', path: '/a' }, { method: 'PUT', path: '/b' }],
    })])).toThrow(/composite/);
  });

  it('applies the stricter risk only', () => {
    expect(effectiveRisk(op({ risk: 'write' }), { disabled: false, risk: 'read' })).toBe('write');
    expect(effectiveRisk(op({ risk: 'write' }), { disabled: false, risk: 'sensitive' })).toBe('sensitive');
  });

  it('hides operations by layer, catalog, override, forbidden surface and access', async () => {
    const base = { principal, catalogState: state, canAccessRoute: allow };
    expect(await checkOperationVisibility({ ...base, operation: op({}) })).toEqual({ visible: true });
    expect(await checkOperationVisibility({ ...base, operation: op({}), catalogState: { ...state, enabled: false } }))
      .toEqual({ visible: false, reason: 'layer_disabled' });
    expect(await checkOperationVisibility({ ...base, operation: op({}), catalogState: { enabled: true, attachedCatalogIds: new Set() } }))
      .toEqual({ visible: false, reason: 'catalog_detached' });
    expect(await checkOperationVisibility({ ...base, operation: op({}), override: { disabled: true, risk: null } }))
      .toEqual({ visible: false, reason: 'operation_disabled' });
    expect(await checkOperationVisibility({ ...base, operation: op({ routes: [{ method: 'POST', path: '/api/sql-console/run' }] }) }))
      .toEqual({ visible: false, reason: 'forbidden_surface' });
    expect(await checkOperationVisibility({ ...base, operation: op({}), canAccessRoute: async () => false }))
      .toEqual({ visible: false, reason: 'no_access' });
  });

  it('fills path params and splits the rest into query or body', () => {
    expect(fillRoutePath('/api/users/:id/roles', { id: 7, roles: ['A'] })).toEqual({ path: '/api/users/7/roles', rest: { roles: ['A'] } });
    expect(() => fillRoutePath('/api/users/:id', {})).toThrow(/Missing/);
    expect(buildDefaultDispatchRequest(op({}), { search: 'ali', page: 2 }))
      .toEqual({ method: 'GET', path: '/api/users', query: { search: 'ali', page: '2' } });
    expect(buildDefaultDispatchRequest(op({ routes: [{ method: 'PUT', path: '/api/users/:id' }] }), { id: 3, email: 'a@b.c' }))
      .toEqual({ method: 'PUT', path: '/api/users/3', body: { email: 'a@b.c' } });
  });
});

describe('forbidden surfaces', () => {
  it('blocks platform surfaces but not users, roles or settings', () => {
    expect(isForbiddenOperationPath('/api/sql-console/run')).toBe(true);
    expect(isForbiddenOperationPath('/api/packages/install')).toBe(true);
    expect(isForbiddenOperationPath('/api/auth/login')).toBe(true);
    expect(isForbiddenOperationPath('/api/users/:id')).toBe(false);
    expect(isForbiddenOperationPath('/api/roles')).toBe(false);
    expect(isForbiddenOperationPath('/api/shop/contents')).toBe(false);
  });

  it('#203 — opens only the own planned work under /api/ai, and the chat can find a reminder', async () => {
    expect(isForbiddenOperationPath('/api/ai/my-schedules/reminders')).toBe(false);
    for (const path of ['/api/ai/my-grants', '/api/ai/my-grants/:id/renew', '/api/ai/agents/settings', '/api/ai/budgets', '/api/ai/my-memory', '/api/ai/chats', '/api/ai/my-schedules-x', '/api/x/ai/my-schedules']) {
      expect(isForbiddenOperationPath(path), path).toBe(true);
    }
    const principal = { isAdmin: false, isAuthenticated: true, roles: [] };
    for (const operation of MY_SCHEDULES_OPERATIONS) {
      // eslint-disable-next-line no-await-in-loop
      expect(await checkOperationVisibility({
        operation, principal, catalogState: { enabled: true, attachedCatalogIds: new Set([operation.catalogId]) }, canAccessRoute: async () => true,
      }), operation.id).toEqual({ visible: true });
    }
  });
});

describe('route shape', () => {
  it('treats :param and {param} the same', () => {
    expect(normalizeRouteShape('/api/users/:id/')).toBe(normalizeRouteShape('/api/users/{userId}'));
  });
});

describe('operation search', () => {
  it('ranks by translated titles and examples with Persian normalization and prefixes', () => {
    resetOperationTextForTests({
      us: { 't.create': 'Create user', 'e.create': 'add a new user', 't.unpub': 'Unpublish content', 'e.unpub': 'take a news item offline' },
      ir: { 't.create': 'ایجاد کاربر', 'e.create': '', 't.unpub': '', 'e.unpub': '' },
    });
    const create = op({ id: 'core.users.create', titleKey: 't.create', examplesKey: 'e.create', summary: 'Creates a user.', purpose: 'Add an account.' });
    const unpublish = op({ id: 'shop.contents.unpublish', titleKey: 't.unpub', examplesKey: 'e.unpub', summary: 'Unpublishes content.', purpose: 'Hide a published item.' });
    expect(searchOperations('unpublish news', [create, unpublish])[0]?.id).toBe('shop.contents.unpublish');
    // Arabic yeh/kaf typed instead of Persian, plus a plural suffix on the stem.
    expect(searchOperations('ايجاد كاربران', [create, unpublish])[0]?.id).toBe('core.users.create');
    expect(searchOperations('zzz', [create, unpublish])).toEqual([]);
    expect(normalizeSearchText('a‌b')).toBe('ab');
    resetOperationTextForTests();
  });

  it('caps results at 15', () => {
    resetOperationTextForTests({ us: {} });
    const many = Array.from({ length: 30 }, (_, index) => op({ id: `core.users.op${index}` }));
    expect(searchOperations('users', many, 50)).toHaveLength(15);
    resetOperationTextForTests();
  });
});
