import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  enabled: new Set<string>(),
  applied: {} as Record<string, { packageId: string; navigations?: string[]; portalCompile?: { navigationIds: string[] }; designerPages?: Array<{ path: string; draftId: string }> }>,
}));

vi.mock('../../../../core/packages/PackageFileStore', () => ({
  listDeploymentAppliedRecords: () => [],
  readPackageIndex: () => ({ packages: Object.keys(state.applied).map((packageId) => ({ packageId })) }),
  readPlatformCapabilitiesApplied: (packageId: string) => state.applied[packageId] ?? null,
}));
vi.mock('../../../domain/package-domain/installStateRepository', () => ({
  isPluginRuntimeEnabled: (packageId: string) => state.enabled.has(packageId),
}));

import { filterPackageNavigationsUnlessInstalled } from '../installedPackageRuntime';

const nav = (id: string) => ({
  id,
  groups: [{ items: [{ pageKey: 'acme-orders-open', routePattern: 'orders/open' }] }],
});

describe('navigations a package installed (#111)', () => {
  beforeEach(() => {
    state.enabled.clear();
    state.applied = { acme: { packageId: 'acme', navigations: ['acme'], portalCompile: { navigationIds: ['studio'] } } };
  });

  it('keeps every item of an enabled package navigation, sub-route keys included', () => {
    state.enabled.add('acme');
    expect(filterPackageNavigationsUnlessInstalled([nav('acme')])).toEqual([nav('acme')]);
  });

  it('drops the navigation while the package is disabled', () => {
    expect(filterPackageNavigationsUnlessInstalled([nav('acme')])).toEqual([]);
  });

  it('never hands a built-in navigation to a package', () => {
    state.enabled.add('acme');
    expect(filterPackageNavigationsUnlessInstalled([nav('studio')])).toEqual([]);
  });
});

describe('Designer pages a package installed (#111)', () => {
  beforeEach(() => {
    state.enabled.clear();
    state.applied = {
      acme: { packageId: 'acme', designerPages: [{ path: 'general/acme-list', draftId: 'draft-acme-list' }] },
    } as typeof state.applied;
  });

  it('keeps the page record that loads one while the package is enabled, pinned or not', async () => {
    const { includePackageHostRow } = await import('../installedPackageRuntime');
    state.enabled.add('acme');
    expect(includePackageHostRow({ pageKey: 'acme-list', loaderRef: 'general/acme-list' })).toBe(true);
    expect(includePackageHostRow({ pageKey: 'acme-list', loaderRef: 'general/acme-list@v4' })).toBe(true);
    state.enabled.clear();
    expect(includePackageHostRow({ pageKey: 'acme-list', loaderRef: 'general/acme-list' })).toBe(false);
  });
});
