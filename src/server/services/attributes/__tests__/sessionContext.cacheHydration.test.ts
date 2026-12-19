import { beforeEach, describe, expect, it, vi } from 'vitest';

import { cacheManager } from '../../../../core/cache/CacheManager';
import {
  getCachedSessionContext,
  sessionContextCacheKey,
  setCachedSessionContext,
} from '../sessionContextCache';
import { hydrateCachedSessionContextWithRoleAttributes } from '../sessionContext.service';
import { getRoleAttributeRows } from '../roleAttributesCache';

vi.mock('../roleAttributesCache', () => ({
  getRoleAttributeRows: vi.fn(),
}));

describe('session context role hydration (issue #622)', () => {
  beforeEach(() => {
    vi.mocked(getRoleAttributeRows).mockReset();
  });

  it('hydrates merged and per-role keys from the role attribute cache only', async () => {
    vi.mocked(getRoleAttributeRows).mockImplementation(async (roleName) => {
      if (roleName === 'STAFF') {
        return [{
          id: 1,
          key: 'region',
          label: 'Region',
          scope: 'ROLE',
          source_type: 'BASE_INFO',
          base_info_root_id: null,
          profile_field: null,
          data_type: 'text',
          cardinality: 'single',
          min_selections: null,
          max_selections: null,
          visibility: 'SERVER',
          is_required: false,
          is_active: true,
          is_builtin: false,
          user_editable: false,
          user_edit_policy: 'NONE',
          view_order: 0,
          created_at: '2026-01-01T00:00:00.000Z',
          created_by: null,
          created_by_username: null,
          updated_at: '2026-01-01T00:00:00.000Z',
          updated_by: null,
          updated_by_username: null,
          value_id: 1,
          value_text: '"north"',
        }];
      }
      return [];
    });

    const base = {
      serverContext: {
        'sys.roles': ['STAFF'],
        'user.id': 4,
      },
      clientContext: {
        'sys.roles': ['STAFF'],
        'user.id': 4,
      },
    };

    await cacheManager.set(sessionContextCacheKey(4), base, 60);
    const cached = await getCachedSessionContext(4);
    expect(cached).not.toBeNull();

    const hydrated = await hydrateCachedSessionContextWithRoleAttributes(cached!, ['STAFF']);
    expect(hydrated.serverContext['role.region']).toBe('north');
    expect(hydrated.serverContext['roles.STAFF.region']).toBe('north');
    expect(getRoleAttributeRows).toHaveBeenCalledWith('STAFF');

    await setCachedSessionContext(4, base);
  });
});