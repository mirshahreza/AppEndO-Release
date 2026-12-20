import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LoadedPackageServerModule } from '../packageServerModuleRuntime.service';

const loaded: LoadedPackageServerModule[] = [];

vi.mock('../packageServerModuleRuntime.service', () => ({
  ensurePackageServerModulesCurrent: vi.fn(async () => undefined),
  getLoadedPackageServerModules: () => loaded,
}));

vi.mock('../../attributes/sessionContextCache', () => ({
  invalidateAllSessionContexts: vi.fn(async () => undefined),
  invalidateSessionContextForUsers: vi.fn(async () => undefined),
}));

import { invalidateAllSessionContexts, invalidateSessionContextForUsers } from '../../attributes/sessionContextCache';
import {
  __resetPackageSessionContextForTests,
  buildPackageSessionContextEntries,
  invalidatePackageApplicationSessionContext,
  invalidatePackageUserSessionContext,
  packageSessionContextKey,
} from '../packageSessionContext.service';

const userProvider = vi.fn(async (input: { userId: number; roles: string[] }) => ({
  tier: input.roles.includes('ADMIN') ? 'gold' : 'basic',
  regionIds: [input.userId * 10],
  undeclared: 'ignored',
}));
const applicationProvider = vi.fn(async () => ({ edition: 'enterprise', maxSeats: 50 }));

function addPackage(packageId: string, overrides: Partial<LoadedPackageServerModule> = {}): void {
  loaded.push({
    packageId,
    version: '1.0.0',
    moduleId: 'context',
    router: null,
    sessionContext: { user: userProvider, application: applicationProvider },
    sessionContextKeys: [
      { key: 'tier', scope: 'user', visibility: 'BOTH', label: 'Tier' },
      { key: 'regionIds', scope: 'user', visibility: 'SERVER', label: 'Regions' },
      { key: 'edition', scope: 'application', visibility: 'CLIENT', label: 'Edition' },
      { key: 'maxSeats', scope: 'application', visibility: 'SERVER', label: 'Seats' },
    ],
    publicApiRules: [],
    rateLimitedInternalApiRules: [],
    ...overrides,
  });
}

describe('package session context (#30)', () => {
  beforeEach(() => {
    loaded.length = 0;
    vi.clearAllMocks();
    __resetPackageSessionContextForTests();
  });

  it('namespaces declared keys per package and scope with the declared visibility', async () => {
    addPackage('crm');
    const entries = await buildPackageSessionContextEntries({ userId: 7, roles: ['ADMIN'] });

    expect(entries).toEqual({
      'user.pkg.crm.tier': { value: 'gold', visibility: 'BOTH' },
      'user.pkg.crm.regionIds': { value: [70], visibility: 'SERVER' },
      'app.pkg.crm.edition': { value: 'enterprise', visibility: 'CLIENT' },
      'app.pkg.crm.maxSeats': { value: 50, visibility: 'SERVER' },
    });
    expect(packageSessionContextKey('crm', 'application', 'edition')).toBe('app.pkg.crm.edition');
    expect(userProvider).toHaveBeenCalledWith({ packageId: 'crm', version: '1.0.0', userId: 7, roles: ['ADMIN'] });
  });

  it('reads application values once per package version until they are invalidated', async () => {
    addPackage('crm');
    await buildPackageSessionContextEntries({ userId: 1, roles: [] });
    await buildPackageSessionContextEntries({ userId: 2, roles: [] });
    expect(applicationProvider).toHaveBeenCalledTimes(1);
    expect(userProvider).toHaveBeenCalledTimes(2);

    await invalidatePackageApplicationSessionContext('crm');
    expect(invalidateAllSessionContexts).toHaveBeenCalledTimes(1);
    await buildPackageSessionContextEntries({ userId: 1, roles: [] });
    expect(applicationProvider).toHaveBeenCalledTimes(2);
  });

  it('invalidates the given users for user-scope changes', async () => {
    await invalidatePackageUserSessionContext([3, 4]);
    expect(invalidateSessionContextForUsers).toHaveBeenCalledWith([3, 4]);
  });

  it('skips a failing package without dropping the others', async () => {
    addPackage('broken', {
      sessionContext: { user: async () => { throw new Error('boom'); } },
      sessionContextKeys: [{ key: 'flag', scope: 'user', visibility: 'SERVER', label: 'Flag' }],
    });
    addPackage('crm');
    const entries = await buildPackageSessionContextEntries({ userId: 5, roles: [] });
    expect(Object.keys(entries).some((key) => key.includes('.broken.'))).toBe(false);
    expect(entries['user.pkg.crm.tier']).toEqual({ value: 'basic', visibility: 'BOTH' });
  });

  it('adds nothing for a package without declared keys', async () => {
    addPackage('quiet', { sessionContextKeys: [] });
    expect(await buildPackageSessionContextEntries({ userId: 5, roles: [] })).toEqual({});
    expect(userProvider).not.toHaveBeenCalled();
  });
});
