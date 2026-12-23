import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  registerClientVerticalExtension,
  resetClientVerticalExtensionsForTests,
} from '../clientVerticalExtension';
import {
  resolveExperiencePageOutletKey,
  resolveShellFormattedRevealResetKey,
} from '../experiencePageOutletKey';

const RECORD_DETAIL_PATH = /^\/iq\/private-vertical\/[^/]+\/(view|edit)\/(\d+)/;

describe('experiencePageOutletKey', () => {
  // Portal outlet keys come from the installed package, so the test registers one.
  beforeEach(() => {
    const isPortalPath = (pathname: string) => pathname.startsWith('/iq/private-vertical/');
    const recordKey = (pathname: string) => {
      const match = RECORD_DETAIL_PATH.exec(pathname);
      return match ? `member-dossier:${match[1]}:${match[2]}` : null;
    };
    registerClientVerticalExtension({
      softNavigation: {
        isPortalPath,
        isPortalListPath: (pathname) => isPortalPath(pathname) && !recordKey(pathname),
        isRecordDetailPath: (pathname) => recordKey(pathname) !== null,
        isPortalSoftNavigation: (from, to) => isPortalPath(from) && isPortalPath(to),
        isRecordDetailSoftNavigation: (from, to) => recordKey(from) !== null && recordKey(from) === recordKey(to),
        resolveOutletKey: (pageKey, pathname) => {
          if (!isPortalPath(pathname)) return null;
          const record = recordKey(pathname);
          return record ? `${pageKey}:${record}` : pageKey;
        },
        resolveFormattedRevealResetKey: recordKey,
        shouldWarmParallelBundles: () => false,
      },
    });
  });

  afterEach(() => {
    resetClientVerticalExtensionsForTests();
  });

  // appendo-package:private-vertical:start
  it('keeps a stable outlet key across dossier section pathnames', () => {
    const pageKey = 'vertical-member-dossier-view';
    const a = resolveExperiencePageOutletKey(pageKey, '/iq/private-vertical/members-all/view/852317/files');
    const b = resolveExperiencePageOutletKey(pageKey, '/iq/private-vertical/members-all/view/852317/kasb');
    expect(a).toBe(b);
    expect(a).toBe(`${pageKey}:member-dossier:view:852317`);
  });

  it('varies outlet key across members and modes', () => {
    const pageKey = 'vertical-member-dossier-view';
    expect(
      resolveExperiencePageOutletKey(pageKey, '/iq/private-vertical/members-all/view/1/kasb'),
    ).not.toBe(
      resolveExperiencePageOutletKey(pageKey, '/iq/private-vertical/members-all/view/2/kasb'),
    );
    expect(
      resolveExperiencePageOutletKey('vertical-member-dossier-view', '/iq/private-vertical/members-all/view/42'),
    ).not.toBe(
      resolveExperiencePageOutletKey('vertical-member-dossier-edit', '/iq/private-vertical/members-all/edit/42'),
    );
  });
  // appendo-package:private-vertical:end

  it('uses pathname for non-dossier studio routes', () => {
    expect(resolveExperiencePageOutletKey('users', '/iq/studio/users')).toBe('users:/iq/studio/users');
  });

  // appendo-package:private-vertical:start
  it('stabilizes private-vertical list outlet key on pageKey', () => {
    expect(
      resolveExperiencePageOutletKey('vertical-members-all', '/iq/private-vertical/members-all'),
    ).toBe('vertical-members-all');
    expect(
      resolveExperiencePageOutletKey('vertical-members-montadhemin', '/iq/private-vertical/members-montadhemin'),
    ).not.toBe('vertical-members-all');
  });

  it('stabilizes shell reveal reset key for dossier section swaps', () => {
    expect(
      resolveShellFormattedRevealResetKey('/iq/private-vertical/members-all/view/99/notes'),
    ).toBe(
      resolveShellFormattedRevealResetKey('/iq/private-vertical/members-all/view/99/kasb'),
    );
  });
  // appendo-package:private-vertical:end
});
