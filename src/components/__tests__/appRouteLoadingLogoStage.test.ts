import { describe, expect, it } from 'vitest';
import { classifyLoadingLogoShape } from '../appRouteLoadingLogoStage';

describe('classifyLoadingLogoShape', () => {
  it('treats private-vertical marks as square', () => {
    expect(classifyLoadingLogoShape('/assets/private-vertical/mark-blue.png')).toBe('square');
  });

  it('treats workspace portal logos as wide', () => {
    expect(classifyLoadingLogoShape('/assets/workspace/portals/shop/logo.png')).toBe('wide');
  });

  it('treats appendo mark-only asset as square', () => {
    expect(classifyLoadingLogoShape('/assets/appendo/brand/transparent/appendo-mark-currentColor.svg')).toBe(
      'square',
    );
  });

  it('treats appendo wordmark assets as appendo (not square — "mark" is a substring of wordmark)', () => {
    expect(
      classifyLoadingLogoShape('/assets/appendo/brand/transparent/appendo-wordmark-currentColor.svg'),
    ).toBe('appendo');
    expect(classifyLoadingLogoShape('/assets/appendo/brand/appendo-wordmark.svg')).toBe('appendo');
  });
});
