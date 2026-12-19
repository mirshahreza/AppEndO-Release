import { beforeEach, describe, expect, it, vi } from 'vitest';

import { cacheManager } from '../../../../core/cache/CacheManager';
import {
  SESSION_CONTEXT_SHELL_IDENTITY_REVISION,
  SESSION_CONTEXT_SHELL_IDENTITY_REVISION_KEY,
} from '../../../../shared/api/contracts/settings/sessionContext';
import { PRESET_SCOPE_CONTEXT_KEYS } from '../../../../shared/api/contracts/record-policy';
import { roleAttributesCacheKey } from '../roleAttributesCache';
import { getSessionContextForUser } from '../sessionContext.service';
import { sessionContextCacheKey, setCachedSessionContext } from '../sessionContextCache';
import { resolveSessionScope } from '../../record-policy/sessionScope.service';

vi.mock('../../../domain/users/userRoleRepository', () => ({
  getUserRolesForRequest: vi.fn(),
}));

vi.mock('../../../domain/attributes/valueRepository', () => ({
  listUserAttributeRows: vi.fn(),
  getUserProfileContextRow: vi.fn(),
  listRoleAttributeRows: vi.fn(),
}));

vi.mock('../../../domain/users/userQueryHelpers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../domain/users/userQueryHelpers')>();
  return {
    ...actual,
  };
});

vi.mock('../../record-policy/resolveScopeMemberships', () => ({
  resolveScopeDimensionSnapshots: vi.fn(),
}));

vi.mock('../sessionContextPackageProviders', () => ({
  runSessionContextPackageProviders: vi.fn(async () => ({})),
}));

import { getUserRolesForRequest } from '../../../domain/users/userRoleRepository';
import { listUserAttributeRows } from '../../../domain/attributes/valueRepository';
import { resolveScopeDimensionSnapshots } from '../../record-policy/resolveScopeMemberships';

const buildValidCachedContext = () => {
  const clientContext: Record<string, unknown> = {
    [SESSION_CONTEXT_SHELL_IDENTITY_REVISION_KEY]: SESSION_CONTEXT_SHELL_IDENTITY_REVISION,
    'user.id': 42,
    'user.username': 'ada',
    'user.email': 'ada@test',
    'user.firstname': 'Ada',
    'user.lastname': 'Test',
    'user.profile_image': false,
    'user.has_profile_image_xs': false,
    'sys.roles': ['STAFF'],
  };
  const serverContext: Record<string, unknown> = {
    ...clientContext,
    [PRESET_SCOPE_CONTEXT_KEYS.org]: [],
    [PRESET_SCOPE_CONTEXT_KEYS.geo]: [],
    'user.verticalOperatorLimitsLoaded': true,
    'user.genderLimits': [10011],
  };
  return { serverContext, clientContext };
};

describe('session context Data API hot path (issue #622)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await cacheManager.invalidate(sessionContextCacheKey(42));
    await cacheManager.invalidate(roleAttributesCacheKey('STAFF'));
  });

  it('resolves session context and scope from cache without database rebuild queries', async () => {
    const cached = buildValidCachedContext();
    await setCachedSessionContext(42, cached);
    await cacheManager.set(roleAttributesCacheKey('STAFF'), [], 60);

    const context = await getSessionContextForUser(42, undefined, ['STAFF']);

    expect(getUserRolesForRequest).not.toHaveBeenCalled();
    expect(listUserAttributeRows).not.toHaveBeenCalled();

    const session = await resolveSessionScope({
      userId: 42,
      roles: ['STAFF'],
      isAdmin: false,
      serverContext: context.serverContext,
    });

    expect(resolveScopeDimensionSnapshots).not.toHaveBeenCalled();
    expect(session.serverContext['scope.org']).toEqual([]);
    expect(session.serverContext['user.genderLimits']).toEqual([10011]);
  });
});
describe('package session-context keys on the hot path (#30)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await cacheManager.invalidate(sessionContextCacheKey(42));
    await cacheManager.invalidate(roleAttributesCacheKey('STAFF'));
  });

  it('serves package keys from the cached context without calling package providers', async () => {
    const { runSessionContextPackageProviders } = await import('../sessionContextPackageProviders');
    const cached = buildValidCachedContext();
    cached.serverContext['user.pkg.crm.tier'] = 'gold';
    cached.serverContext['app.pkg.crm.edition'] = 'enterprise';
    await setCachedSessionContext(42, cached);
    await cacheManager.set(roleAttributesCacheKey('STAFF'), [], 60);

    const context = await getSessionContextForUser(42, undefined, ['STAFF']);
    const session = await resolveSessionScope({
      userId: 42,
      roles: ['STAFF'],
      isAdmin: false,
      serverContext: context.serverContext,
    });

    expect(runSessionContextPackageProviders).not.toHaveBeenCalled();
    expect(listUserAttributeRows).not.toHaveBeenCalled();
    expect(session.serverContext['user.pkg.crm.tier']).toBe('gold');
    expect(session.serverContext['app.pkg.crm.edition']).toBe('enterprise');
  });
});
