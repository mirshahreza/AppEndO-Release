import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../core/cache/CacheManager', () => ({
  cacheManager: {
    get: vi.fn(),
    set: vi.fn(),
    invalidate: vi.fn(),
    invalidateByPrefix: vi.fn(),
  },
}));

vi.mock('../../../domain/users/roleRepository', () => ({
  listRoleRows: vi.fn(),
}));

vi.mock('../../../domain/attributes/valueRepository', () => ({
  listAllRoleAttributeRowsByRoleName: vi.fn(),
  listRoleAttributeRows: vi.fn(),
}));

import { cacheManager } from '../../../../core/cache/CacheManager';
import {
  listAllRoleAttributeRowsByRoleName,
  listRoleAttributeRows,
} from '../../../domain/attributes/valueRepository';
import { listRoleRows } from '../../../domain/users/roleRepository';
import {
  buildPlatformCacheKey,
  ROLES_CATALOG_CACHE_KEY,
} from '../../../../shared/lib/cacheKeyFormat';
import {
  getCachedRoleById,
  getCachedRoleListRows,
  getRoleAttributeRows,
  invalidateAllRoleAttributes,
  invalidateRoleAttributes,
  preloadAllRoleAttributesCache,
  refreshRolesCatalogCache,
  roleAttributesCacheKey,
  warmRoleAttributesCacheInBackground,
} from '../roleAttributesCache';

describe('roleAttributesCache', () => {
  const agentCacheKey = buildPlatformCacheKey('role', 'attrs', 'AGENT');
  const adminRows = [{ id: 1, key: 'region', value_text: '"north"' }];
  const catalog = [
    {
      id: 1,
      name: 'ADMIN',
      note: null,
      created_at: null,
      created_by: null,
      created_by_username: null,
      updated_at: null,
      updated_by: null,
      updated_by_username: null,
      attributes: adminRows,
    },
    {
      id: 2,
      name: 'AGENT',
      note: null,
      created_at: null,
      created_by: null,
      created_by_username: null,
      updated_at: null,
      updated_by: null,
      updated_by_username: null,
      attributes: [],
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('builds cache keys as role:attrs:{roleName}', () => {
    expect(roleAttributesCacheKey('agent')).toBe(agentCacheKey);
  });

  it('returns cached role rows without querying the database', async () => {
    vi.mocked(cacheManager.get).mockResolvedValue(adminRows as never);

    const rows = await getRoleAttributeRows('AGENT');

    expect(rows).toEqual(adminRows);
    expect(listRoleAttributeRows).not.toHaveBeenCalled();
  });

  it('loads and caches role rows on cache miss', async () => {
    const dbRows = [{ id: 2, key: 'city', value_text: '"103.5"' }];
    vi.mocked(cacheManager.get).mockResolvedValue(null);
    vi.mocked(listRoleAttributeRows).mockResolvedValue(dbRows as never);

    const rows = await getRoleAttributeRows('AGENT');

    expect(rows).toEqual(dbRows);
    expect(cacheManager.set).toHaveBeenCalledWith(agentCacheKey, dbRows, 86_400);
  });

  it('warms catalog and per-role entries in one load pass', async () => {
    vi.mocked(listRoleRows).mockResolvedValue([
      { id: 1, name: 'ADMIN' },
      { id: 2, name: 'AGENT' },
    ] as never);
    vi.mocked(listAllRoleAttributeRowsByRoleName).mockResolvedValue(
      new Map([
        ['ADMIN', adminRows as never],
        ['AGENT', []],
      ]),
    );

    await preloadAllRoleAttributesCache();

    expect(listRoleAttributeRows).not.toHaveBeenCalled();
    expect(cacheManager.set).toHaveBeenCalledWith(ROLES_CATALOG_CACHE_KEY, expect.any(Array), 86_400);
    expect(cacheManager.set).toHaveBeenCalledWith(
      buildPlatformCacheKey('role', 'attrs', 'ADMIN'),
      adminRows,
      86_400,
    );
    expect(cacheManager.set).toHaveBeenCalledWith(
      buildPlatformCacheKey('role', 'attrs', 'AGENT'),
      [],
      86_400,
    );
  });

  it('reads role list and attributes without database after warm', async () => {
    vi.mocked(cacheManager.get).mockImplementation(async (key) => {
      if (key === ROLES_CATALOG_CACHE_KEY) {
        return catalog as never;
      }
      if (key === agentCacheKey) {
        return [] as never;
      }
      return null;
    });

    const list = await getCachedRoleListRows();
    const role = await getCachedRoleById(1);
    const attrs = await getRoleAttributeRows('AGENT');

    expect(list.map((row) => row.name)).toEqual(['ADMIN', 'AGENT']);
    expect(role?.name).toBe('ADMIN');
    expect(attrs).toEqual([]);
    expect(listRoleRows).not.toHaveBeenCalled();
    expect(listAllRoleAttributeRowsByRoleName).not.toHaveBeenCalled();
    expect(listRoleAttributeRows).not.toHaveBeenCalled();
  });

  it('invalidates catalog and per-role prefix', async () => {
    await invalidateAllRoleAttributes();

    expect(cacheManager.invalidate).toHaveBeenCalledWith(ROLES_CATALOG_CACHE_KEY);
    expect(cacheManager.invalidateByPrefix).toHaveBeenCalled();
  });

  it('invalidates a single role cache entry', async () => {
    await invalidateRoleAttributes('agent');

    expect(cacheManager.invalidate).toHaveBeenCalledWith(agentCacheKey);
  });

  it('background warm skips work when catalog is already present', async () => {
    vi.mocked(cacheManager.get).mockResolvedValue(catalog as never);

    warmRoleAttributesCacheInBackground();
    warmRoleAttributesCacheInBackground();

    await vi.waitFor(() => {
      expect(cacheManager.get).toHaveBeenCalled();
    });

    expect(listRoleRows).not.toHaveBeenCalled();
    expect(listAllRoleAttributeRowsByRoleName).not.toHaveBeenCalled();
  });

  it('coalesces concurrent catalog refresh', async () => {
    vi.mocked(listRoleRows).mockResolvedValue([{ id: 1, name: 'ADMIN' }] as never);
    vi.mocked(listAllRoleAttributeRowsByRoleName).mockResolvedValue(
      new Map([['ADMIN', []]]),
    );

    const [first, second] = await Promise.all([
      refreshRolesCatalogCache(),
      refreshRolesCatalogCache(),
    ]);

    expect(first).toEqual(second);
    expect(listRoleRows).toHaveBeenCalledTimes(1);
  });
});