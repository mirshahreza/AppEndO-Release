import { describe, expect, it } from 'vitest';
import { navGroupKey, navLabelKey } from '../../../../core/culture/cultureShellKeys';
import {
  buildPackageStudioModuleExtras,
  PACKAGE_CULTURE_KEYS_ENTRY,
  PACKAGE_STUDIO_NAV_PATCH_ENTRY,
  studioModuleExtraFiles,
} from '../packageStudioModuleExtras';

describe('buildPackageStudioModuleExtras', () => {
  it('returns null when there are no studio routes', () => {
    expect(buildPackageStudioModuleExtras({
      packageName: 'Demo Pack',
      routes: [],
      pageSeeds: [],
    })).toBeNull();
  });

  it('names the Studio nav group after the package and emits English culture keys', () => {
    const extras = buildPackageStudioModuleExtras({
      packageName: 'Demo Pack',
      routes: [{
        pageKey: 'crm-contacts',
        entry: 'ui/crm/contacts.tsx',
        suggestedRoutePattern: 'crm/contacts',
        suggestedMountId: 'studio',
      }],
      pageSeeds: [{
        id: 'draft-1',
        componentKey: 'crm/contacts',
        label: 'Contacts',
        exportBundle: {
          entry: 'ui/crm/contacts.tsx',
          code: 'export default function Contacts() { return null; }',
        },
      }],
    });

    expect(extras).not.toBeNull();
    expect(extras?.navigationPatch).toEqual({
      navigationId: 'studio',
      heading: 'Demo Pack',
      items: [{
        pageKey: 'crm-contacts',
        label: 'Contacts',
        order: 0,
        routePattern: 'crm/contacts',
      }],
    });
    expect(extras?.navigationPatchCapability.entry).toBe(PACKAGE_STUDIO_NAV_PATCH_ENTRY);
    expect(extras?.cultureKeysCapability.entry).toBe(PACKAGE_CULTURE_KEYS_ENTRY);
    expect(extras?.cultureKeys[navGroupKey('Demo Pack')]).toBe('Demo Pack');
    expect(extras?.cultureKeys[navLabelKey('crm-contacts')]).toBe('Contacts');

    const files = studioModuleExtraFiles(extras!);
    expect(files.map((file) => file.entry)).toEqual([
      PACKAGE_STUDIO_NAV_PATCH_ENTRY,
      PACKAGE_CULTURE_KEYS_ENTRY,
    ]);
    expect(JSON.parse(files[0]!.content)).toMatchObject({
      navigationId: 'studio',
      heading: 'Demo Pack',
    });
    expect(JSON.parse(files[1]!.content)[navGroupKey('Demo Pack')]).toBe('Demo Pack');
  });

  it('keeps the package sidebar to lists and Settings and skips editor/vocab/comments', () => {
    const extras = buildPackageStudioModuleExtras({
      packageName: 'Shop',
      routes: [
        {
          pageKey: 'shop-contents-editor',
          entry: 'ui/shop/shop-contents-editor.tsx',
          suggestedRoutePattern: 'shop/shop-contents-editor',
          suggestedMountId: 'studio',
        },
        {
          pageKey: 'shop-contents-list',
          entry: 'ui/shop/shop-contents-list.tsx',
          suggestedRoutePattern: 'shop/shop-contents-list',
          suggestedMountId: 'studio',
        },
        {
          pageKey: 'shop-vocab-languages',
          entry: 'ui/shop/shop-vocab-languages.tsx',
          suggestedRoutePattern: 'shop/shop-vocab-languages',
          suggestedMountId: 'studio',
        },
        {
          pageKey: 'shop-settings',
          entry: 'ui/shop/shop-settings.tsx',
          suggestedRoutePattern: 'shop/shop-settings',
          suggestedMountId: 'studio',
        },
        {
          pageKey: 'shop-comments',
          entry: 'ui/shop/shop-comments.tsx',
          suggestedRoutePattern: 'shop/shop-comments',
          suggestedMountId: 'studio',
        },
      ],
      pageSeeds: [],
    });

    expect(extras?.navigationPatch.items).toEqual([
      {
        pageKey: 'shop-contents-list',
        label: 'Shop Contents List',
        order: 0,
        routePattern: 'shop/shop-contents-list',
      },
      {
        pageKey: 'shop-settings',
        label: 'Shop Settings',
        order: 1,
        routePattern: 'shop/shop-settings',
      },
    ]);
    expect(extras?.cultureKeys[navLabelKey('shop-contents-list')]).toBe('Shop Contents List');
    expect(extras?.cultureKeys[navLabelKey('shop-settings')]).toBe('Shop Settings');
  });

  it('puts Settings last even when the route list has it first', () => {
    const extras = buildPackageStudioModuleExtras({
      packageName: 'Shop',
      routes: [
        {
          pageKey: 'shop-settings',
          entry: 'ui/shop/shop-settings.tsx',
          suggestedRoutePattern: 'shop/shop-settings',
          suggestedMountId: 'studio',
        },
        {
          pageKey: 'shop-contents-list',
          entry: 'ui/shop/shop-contents-list.tsx',
          suggestedRoutePattern: 'shop/shop-contents-list',
          suggestedMountId: 'studio',
        },
      ],
      pageSeeds: [],
    });

    expect(extras?.navigationPatch.items.map((item) => item.pageKey)).toEqual([
      'shop-contents-list',
      'shop-settings',
    ]);
    expect(extras?.navigationPatch.items.map((item) => item.order)).toEqual([0, 1]);
  });
});
