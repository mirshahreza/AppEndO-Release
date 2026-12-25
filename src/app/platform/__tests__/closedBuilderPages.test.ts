import { describe, expect, it } from 'vitest';
import { normalizePlatformStudioToolsConfig } from '../../../shared/api/contracts/studioTools/config';
import type { PlatformRuntimeConfig } from '../../../shared/api/contracts/platform/types';
import { hideClosedBuilderPages } from '../closedBuilderPages';

const config = {
  version: 'v1',
  navigations: [{
    id: 'studio',
    groups: [{
      id: 'g',
      items: [
        { id: 'cc', pageKey: 'client-components' },
        { id: 'line-1', type: 'separator' },
        { id: 'dev', children: [{ id: 'sf', pageKey: 'server-functions', children: [{ id: 'child', pageKey: 'sample-child' }] }, { id: 'users', pageKey: 'users' }] },
      ],
    }],
  }],
  pageModules: [
    { pageKey: 'client-components', homeWidgets: [{ id: 'w' }] },
    { pageKey: 'users', homeWidgets: [{ id: 'u' }] },
  ],
  routeBindings: [{ id: 'cc', pageKey: 'client-components' }],
} as unknown as PlatformRuntimeConfig;

const ids = (result: PlatformRuntimeConfig) => result.navigations[0].groups[0].items
  .flatMap((item) => [item.id, ...(item.children ?? []).map((child) => child.id)]);

describe('hideClosedBuilderPages', () => {
  it('returns the same config when every area is open', () => {
    expect(hideClosedBuilderPages(config, normalizePlatformStudioToolsConfig(undefined))).toBe(config);
  });

  it('removes what the node leaves out, whatever the switches say', () => {
    const open = normalizePlatformStudioToolsConfig(undefined);
    expect(ids(hideClosedBuilderPages(config, open, ['administration', 'apps', 'worker']))).toEqual(['dev', 'child', 'users']);
    expect(hideClosedBuilderPages(config, open, ['development', 'administration', 'apps', 'worker'])).toBe(config);
  });

  it('removes closed pages at every menu level and keeps their routes', () => {
    const noFunctions = hideClosedBuilderPages(config, normalizePlatformStudioToolsConfig({ builders: { serverFunctions: false } }));
    expect(ids(noFunctions)).toEqual(['cc', 'line-1', 'dev', 'child', 'users']);

    const noComponents = hideClosedBuilderPages(config, normalizePlatformStudioToolsConfig({ builders: { clientComponents: false } }));
    expect(ids(noComponents)).toEqual(['dev', 'sf', 'users']);
    expect(noComponents.pageModules.map((page) => page.homeWidgets?.length)).toEqual([0, 1]);
    expect(noComponents.routeBindings).toBe(config.routeBindings);
    expect(noComponents.version).not.toBe(config.version);
  });
});
