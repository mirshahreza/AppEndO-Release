import { describe, expect, it } from 'vitest';
import {
  buildDashboardMyLinks,
  listDashboardMyLinkDefs,
} from '../dashboardMyLinks';
import type { PlatformRuntimeConfig } from '../../../shared/api/contracts/platform/types';

const emptyConfig: PlatformRuntimeConfig = {
  mounts: [
    {
      id: 'studio',
      pathPrefix: '/studio',
      name: 'Studio',
      enabled: true,
      defaultRoute: '/studio',
      designerRoutePropagation: 'none',
      authProfile: { requireAuth: true },
    },
    {
      id: 'private-vertical',
      pathPrefix: '/private-vertical',
      name: 'private-vertical',
      enabled: true,
      defaultRoute: '/private-vertical',
      designerRoutePropagation: 'none',
      authProfile: { requireAuth: true },
    },
  ],
  shells: [],
  shellRules: [],
  pageModules: [],
  bindings: [],
  navigations: [],
  version: 'v1',
};

describe('dashboardMyLinks', () => {
  it('includes account-menu routes and actions for every user', () => {
    expect(listDashboardMyLinkDefs(false).map((link) => link.id)).toEqual([
      'my-inbox',
      'my-apis',
      'active-sessions',
      'change-password',
      'second-factor',
      'logout',
    ]);
  });

  it('inserts package personal shortcuts after the platform My pages', () => {
    expect(listDashboardMyLinkDefs(false, [{
      id: 'my-office:my-workbooks',
      packageId: 'my-office',
      pageKey: 'my-workbooks',
      labelKey: 'nav.my-workbooks',
      descriptionKey: 'nav.my-workbooks.description',
      icon: 'table-2',
      order: 10,
    }]).map((link) => link.id)).toEqual([
      'my-inbox',
      'my-apis',
      'my-office:my-workbooks',
      'active-sessions',
      'change-password',
      'second-factor',
      'logout',
    ]);
  });

  it('adds delete account when self-delete is allowed', () => {
    expect(listDashboardMyLinkDefs(true).map((link) => link.id)).toEqual([
      'my-inbox',
      'my-apis',
      'active-sessions',
      'change-password',
      'second-factor',
      'delete-account',
      'logout',
    ]);
  });

  it('resolves personal page paths without changing the active portal segment', () => {
    const links = buildDashboardMyLinks({
      config: emptyConfig,
      pathname: '/us/studio/dashboard',
      mountId: 'studio',
      currentUser: { role: 'USER', roles: ['USER'] },
      canDeleteAccount: false,
    });

    expect(links.find((link) => link.id === 'my-apis')?.path).toBe('/us/studio/my-apis');
    expect(links.find((link) => link.id === 'my-inbox')?.path).toBe('/us/studio/my-inbox');
  });

  it('keeps private-vertical portal when opening inbox from the personal menu', () => {
    const config: PlatformRuntimeConfig = {
      ...emptyConfig,
      shells: [
        {
          shellKey: 'private-vertical',
          name: 'private-vertical',
          entry: 'core:AdminLayout',
          surface: 'studio',
          enabled: true,
        },
      ],
    };

    const links = buildDashboardMyLinks({
      config,
      pathname: '/iq/private-vertical/members-all',
      mountId: 'private-vertical',
      currentUser: { role: 'USER', roles: ['USER'] },
      canDeleteAccount: false,
    });

    expect(links.find((link) => link.id === 'my-inbox')?.path).toBe('/iq/private-vertical/my-inbox');
  });
});
