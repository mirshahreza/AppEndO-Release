import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PackageDeploymentApplied } from '../../../../shared/api/contracts/package-manifest/deploymentApplied';

const listDeploymentAppliedRecords = vi.fn<() => PackageDeploymentApplied[]>(() => []);
const isPluginRuntimeEnabled = vi.fn<(packageId: string) => boolean>(() => true);

vi.mock('../../../../core/packages/PackageFileStore', () => ({
  listDeploymentAppliedRecords: () => listDeploymentAppliedRecords(),
  readPackageIndex: () => ({ packages: [] }),
  readPlatformCapabilitiesApplied: () => null,
}));

vi.mock('../../../domain/package-domain/installStateRepository', () => ({
  isPluginRuntimeEnabled: (packageId: string) => isPluginRuntimeEnabled(packageId),
}));

import {
  filterPackageNavigationsUnlessInstalled,
  includePackageHostRow,
  installedPackageIdForPageKey,
} from '../installedPackageRuntime';

describe('installedPackageRuntime', () => {
  beforeEach(() => {
    listDeploymentAppliedRecords.mockReset();
    isPluginRuntimeEnabled.mockReset();
    isPluginRuntimeEnabled.mockReturnValue(true);
  });

  it('keeps builtin studio pages without a deployed package', () => {
    listDeploymentAppliedRecords.mockReturnValue([]);
    expect(includePackageHostRow({ pageKey: 'sql-console' })).toBe(true);
    expect(includePackageHostRow({ pageKey: 'users' })).toBe(true);
    expect(includePackageHostRow({ pageKey: 'package-manager' })).toBe(true);
    expect(includePackageHostRow({ pageKey: 'base-info' })).toBe(true);
    expect(includePackageHostRow({ pageKey: 'organization-chart' })).toBe(true);
    expect(
      includePackageHostRow({
        pageKey: 'base-info',
        loaderRef: 'core:BaseInfo',
      }),
    ).toBe(true);
    expect(
      includePackageHostRow({
        pageKey: 'package-manager',
        loaderRef: 'core:PackageManager',
      }),
    ).toBe(true);
  });

  it('keeps shipped studio nav keys even when a disabled package claims the same pageKey', () => {
    listDeploymentAppliedRecords.mockReturnValue([
      {
        schema: 'package-deployment-applied',
        schemaVersion: '1.0.0',
        kind: 'vertical-app',
        packageId: 'private-vertical',
        version: '1.0.0',
        appliedAt: '2026-01-01T00:00:00.000Z',
        deployment: {} as never,
        capabilities: {
          shell: { key: 'private-vertical', name: 'Private vertical', surface: 'portal' },
          pages: [{ pageKey: 'base-info', title: 'Base Info' }],
        },
        includeMount: false,
      },
    ]);
    isPluginRuntimeEnabled.mockReturnValue(false);
    expect(includePackageHostRow({ pageKey: 'base-info' })).toBe(true);
    expect(includePackageHostRow({ pageKey: 'vertical-members-all' })).toBe(false);
  });

  it('hides product page keys that are not deployed or builtin', () => {
    listDeploymentAppliedRecords.mockReturnValue([]);
    expect(includePackageHostRow({ pageKey: 'shell-tool' })).toBe(false);
    expect(includePackageHostRow({ pageKey: 'shop-site-home' })).toBe(false);
  });

  it('shows extension ui_routes pages while that package runtime is enabled', () => {
    listDeploymentAppliedRecords.mockReturnValue([
      {
        schema: 'package-deployment-applied',
        schemaVersion: '1.0.0',
        kind: 'extension-ui-routes',
        packageId: 'net-tools',
        version: '1.0.0',
        appliedAt: '2026-01-01T00:00:00.000Z',
        routes: [
          {
            pageKey: 'shell-tool',
            title: 'SSH',
            routePattern: 'shell-tool/*',
            mountId: 'studio',
            loaderRef: 'net-tools:shell-tool',
            entry: 'ui/ssh.tsx',
          },
        ],
      },
    ]);
    expect(installedPackageIdForPageKey('shell-tool')).toBe('net-tools');
    expect(includePackageHostRow({ pageKey: 'shell-tool' })).toBe(true);
    isPluginRuntimeEnabled.mockReturnValue(false);
    expect(includePackageHostRow({ pageKey: 'shell-tool' })).toBe(false);
  });

  it('keeps Records group studio items including base-info children', () => {
    listDeploymentAppliedRecords.mockReturnValue([]);
    isPluginRuntimeEnabled.mockReturnValue(false);
    const filtered = filterPackageNavigationsUnlessInstalled([
      {
        id: 'studio',
        groups: [
          {
            items: [
              {
                pageKey: 'base-info',
                routePattern: 'base-info',
                children: [
                  { pageKey: 'organization-chart', routePattern: 'organization-chart' },
                  { pageKey: 'geographic-divisions', routePattern: 'geographic-divisions' },
                ],
              },
              { pageKey: 'record-events', routePattern: 'record-events' },
            ],
          },
        ],
      },
    ]);
    const items = filtered[0]?.groups?.[0]?.items ?? [];
    expect(items.map((item) => item.pageKey)).toEqual(['base-info', 'record-events']);
    expect(items[0]?.children?.map((child) => child.pageKey)).toEqual([
      'organization-chart',
      'geographic-divisions',
    ]);
  });

  it('drops nav items for undeployed hub pages from studio navigation', () => {
    listDeploymentAppliedRecords.mockReturnValue([]);
    const filtered = filterPackageNavigationsUnlessInstalled([
      {
        id: 'studio',
        groups: [
          {
            items: [
              { pageKey: 'sql-console', routePattern: 'sql-console/*' },
              { pageKey: 'shell-tool', routePattern: 'ssh/*' },
            ],
          },
        ],
      },
    ]);
    expect(filtered[0]?.groups?.[0]?.items?.map((item) => item.pageKey)).toEqual(['sql-console']);
  });
});