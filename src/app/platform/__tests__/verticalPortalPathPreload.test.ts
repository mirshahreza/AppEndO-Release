// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  isVerticalPortalPath,
  registerClientVerticalExtension,
  resetClientVerticalExtensionsForTests,
} from '../clientVerticalExtension';

describe('isVerticalPortalPath', () => {
  afterEach(() => {
    resetClientVerticalExtensionsForTests();
  });

  it('returns false when no vertical extension is registered', () => {
    expect(isVerticalPortalPath('/iq/sample-portal/members-all')).toBe(false);
    expect(isVerticalPortalPath('/studio/users')).toBe(false);
  });

  it('uses registered softNavigation.isPortalPath when present', () => {
    registerClientVerticalExtension({
      softNavigation: {
        isPortalPath: (pathname) => /^\/[^/]+\/sample-portal(?:\/|$)/.test(pathname),
        isPortalListPath: () => false,
        isRecordDetailPath: () => false,
        isPortalSoftNavigation: () => false,
        isRecordDetailSoftNavigation: () => false,
        resolveOutletKey: () => null,
        resolveFormattedRevealResetKey: () => null,
        shouldWarmParallelBundles: () => false,
      },
    });

    expect(isVerticalPortalPath('/iq/sample-portal/members-all')).toBe(true);
    expect(isVerticalPortalPath('/iq/sample-portal/members-institute-gov')).toBe(true);
    expect(isVerticalPortalPath('/studio/users')).toBe(false);
  });
});
