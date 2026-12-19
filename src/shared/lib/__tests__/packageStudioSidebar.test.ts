import { describe, expect, it } from 'vitest';
import {
  isPackageStudioSidebarRoute,
  sortPackageStudioSidebarItems,
} from '../packageStudioSidebar';

describe('packageStudioSidebar', () => {
  it('keeps lists and Settings and skips editor, vocab, and comments', () => {
    expect(isPackageStudioSidebarRoute('shop-orders-list')).toBe(true);
    expect(isPackageStudioSidebarRoute('shop-settings')).toBe(true);
    expect(isPackageStudioSidebarRoute('shop-orders-editor')).toBe(false);
    expect(isPackageStudioSidebarRoute('shop-vocab-languages')).toBe(false);
    expect(isPackageStudioSidebarRoute('shop-comments')).toBe(false);
  });

  it('keeps Settings last even when it is listed first', () => {
    expect(sortPackageStudioSidebarItems([
      { pageKey: 'shop-settings' },
      { pageKey: 'shop-orders-list' },
    ]).map((item) => item.pageKey)).toEqual([
      'shop-orders-list',
      'shop-settings',
    ]);
  });
});
