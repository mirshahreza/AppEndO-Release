import { describe, expect, it } from 'vitest';
import {
  resolveExperiencePageOutletKey,
  resolveShellFormattedRevealResetKey,
} from '../experiencePageOutletKey';

describe('experiencePageOutletKey', () => {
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
