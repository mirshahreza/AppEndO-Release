import { describe, expect, it } from 'vitest';
import {
  applyNavigationPatchFieldsToExistingItems,
  applyNavigationPatchUninstall,
  relocateNavigationItemsToHeading,
  resolveNavigationHeadingClaim,
  sortNavigationGroupsByOrder,
} from '../packageNavigationPatch.service';

describe('resolveNavigationHeadingClaim', () => {
  it('creates the group when it is absent', () => {
    expect(resolveNavigationHeadingClaim({
      groupExists: false,
      ourSidecarMatches: false,
      foreignSidecarMatches: false,
    })).toBe('create');
  });

  it('reuses this package sidecar on reinstall', () => {
    expect(resolveNavigationHeadingClaim({
      groupExists: true,
      ourSidecarMatches: true,
      foreignSidecarMatches: false,
    })).toBe('ours');
  });

  it('adopts an unowned leftover group with the same heading', () => {
    expect(resolveNavigationHeadingClaim({
      groupExists: true,
      ourSidecarMatches: false,
      foreignSidecarMatches: false,
    })).toBe('adopt');
  });

  it('conflicts when another package sidecar owns the heading', () => {
    expect(resolveNavigationHeadingClaim({
      groupExists: true,
      ourSidecarMatches: false,
      foreignSidecarMatches: true,
    })).toBe('conflict');
  });
});

describe('applyNavigationPatchUninstall', () => {
  const contents = { pageKey: 'shop-contents-list', label: 'Contents', routePattern: 'shop/contents' };
  const settings = { pageKey: 'shop-settings', label: 'Settings', routePattern: 'shop/settings/*' };
  const callsTool = { pageKey: 'net-calls', label: 'Calls', routePattern: 'net-calls' };
  const filesTool = { pageKey: 'files-tool', label: 'Files Tool', routePattern: 'files-tool/*' };
  const shellTool = { pageKey: 'shell-tool', label: 'Shell Tool', routePattern: 'shell-tool/*' };

  it('drops the heading when every remaining item was tracked', () => {
    const groups = applyNavigationPatchUninstall(
      [
        { heading: 'Development', items: [{ pageKey: 'data-studio', label: 'Data Studio' }] },
        { heading: 'Shop', items: [contents, settings] },
      ],
      {
        heading: 'Shop',
        itemPageKeys: ['shop-contents-list', 'shop-settings'],
      },
    );
    expect(groups.map((group) => group.heading)).toEqual(['Development']);
  });

  it('keeps untracked leftover items when uninstalling hubs from Net tools', () => {
    const groups = applyNavigationPatchUninstall(
      [
        { heading: 'Net tools', items: [callsTool, filesTool, shellTool] },
      ],
      {
        heading: 'Net tools',
        itemPageKeys: ['files-tool', 'shell-tool', 'desk-tool'],
      },
    );
    expect(groups).toEqual([{ heading: 'Net tools', items: [callsTool] }]);
  });

  it('removes only tracked items when the heading was not created by this package', () => {
    const groups = applyNavigationPatchUninstall(
      [{ heading: 'Shop', items: [contents, settings] }],
      {
        heading: 'Shop',
        itemPageKeys: ['shop-contents-list'],
      },
    );
    expect(groups).toEqual([{ heading: 'Shop', items: [settings] }]);
  });
});

describe('applyNavigationPatchFieldsToExistingItems', () => {
  it('moves Settings to the last order on upgrade', () => {
    const items = applyNavigationPatchFieldsToExistingItems(
      [
        { pageKey: 'shop-settings', label: 'Settings', order: 0 },
        { pageKey: 'shop-contents-list', label: 'Contents', order: 1 },
      ],
      [
        { pageKey: 'shop-contents-list', label: 'Contents', order: 0 },
        { pageKey: 'shop-settings', label: 'Settings', order: 1 },
      ],
    );
    expect(items.map((item) => ({ pageKey: item.pageKey, order: item.order }))).toEqual([
      { pageKey: 'shop-settings', order: 1 },
      { pageKey: 'shop-contents-list', order: 0 },
    ]);
  });
});

describe('sortNavigationGroupsByOrder', () => {
  it('places Net tools after Records', () => {
    const groups = sortNavigationGroupsByOrder([
      { heading: 'Records', order: 5 },
      { heading: 'Development', order: 1 },
      { heading: 'Net tools', order: 6 },
      { heading: 'Operations', order: 2 },
    ]);
    expect(groups.map((group) => group.heading)).toEqual([
      'Development',
      'Operations',
      'Records',
      'Net tools',
    ]);
  });
});

describe('relocateNavigationItemsToHeading', () => {
  it('moves hub pageKeys out of Operations so a new group can own them', () => {
    const groups = relocateNavigationItemsToHeading(
      [
        {
          heading: 'Operations',
          items: [
            { pageKey: 'file-manager', label: 'File Manager' },
            { pageKey: 'files-tool', label: 'Files Tool' },
            { pageKey: 'shell-tool', label: 'Shell Tool' },
          ],
        },
        { heading: 'Records', items: [{ pageKey: 'users', label: 'Users' }] },
      ],
      'Net tools',
      new Set(['files-tool', 'shell-tool', 'desk-tool']),
    );
    expect(groups[0]?.items.map((item) => item.pageKey)).toEqual(['file-manager']);
    expect(groups[1]?.items.map((item) => item.pageKey)).toEqual(['users']);
  });
});
