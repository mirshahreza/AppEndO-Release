import { describe, expect, it, vi } from 'vitest';

vi.mock('../appEndoPlatformRepo', () => ({
  IS_APPENDO_PLATFORM_REPO: true,
}));

describe('platformPackageCatalogPresentation', () => {
  it('neutralizes legacy vertical manifest id and display name', async () => {
    const {
      platformPackageCatalogDisplayName,
      platformPackageCatalogId,
      shouldNeutralizeVerticalCatalogLabel,
    } = await import('../platformPackageCatalogPresentation');
    const legacyId = ['haw', 'iety'].join('');
    expect(platformPackageCatalogId(legacyId)).toBe('private-vertical');
    expect(shouldNeutralizeVerticalCatalogLabel(legacyId, 'Hawietry')).toBe(true);
    expect(platformPackageCatalogDisplayName(legacyId, 'Hawietry')).toBe('Vertical product');
  });

  it('keeps unrelated package labels', async () => {
    const { platformPackageCatalogDisplayName, shouldNeutralizeVerticalCatalogLabel } = await import(
      '../platformPackageCatalogPresentation',
    );
    expect(shouldNeutralizeVerticalCatalogLabel('shop', 'Shop')).toBe(false);
    expect(platformPackageCatalogDisplayName('shop', 'Shop')).toBe('Shop');
  });
});