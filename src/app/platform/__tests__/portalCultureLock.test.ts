import { describe, expect, it } from 'vitest';
import type { PlatformRuntimeConfig, PlatformShell } from '../../../shared/api/contracts/platform/types';
import { resolvePortalCultureLessRedirect, resolvePortalCultureLockRedirect } from '../portalCultureLock';

const ENABLED = ['us', 'ir', 'iq'];

function configWith(shells: PlatformShell[]): PlatformRuntimeConfig {
  return {
    version: 'culture-lock-v1',
    mounts: [],
    shells,
    shellRules: [],
    pageModules: [],
    bindings: [],
    navigations: [],
  };
}

const privateVerticalPortal: PlatformShell = {
  shellKey: 'private-vertical',
  name: 'Private vertical',
  entry: 'designer:portal-layouts/studio-shell',
  surface: 'studio',
  enabled: true,
  entryMode: 'shell',
  allowedCultures: ['us', 'iq'],
};

const studio: PlatformShell = {
  shellKey: 'studio',
  name: 'Studio',
  entry: 'core:AdminLayout',
  surface: 'studio',
  enabled: true,
};

describe('resolvePortalCultureLockRedirect', () => {
  const config = configWith([privateVerticalPortal, studio]);

  it('sends a locked culture to the platform default when the portal allows it', () => {
    expect(resolvePortalCultureLockRedirect('/ir/private-vertical/members', config, ENABLED, 'us'))
      .toBe('/us/private-vertical/members');
  });

  it('falls back to the first allowed enabled culture when the default is locked', () => {
    const iqOnly = configWith([{ ...privateVerticalPortal, allowedCultures: ['iq'] }]);
    expect(resolvePortalCultureLockRedirect('/us/private-vertical', iqOnly, ENABLED, 'us'))
      .toBe('/iq/private-vertical');
  });

  it('keeps a trailing slash', () => {
    expect(resolvePortalCultureLockRedirect('/ir/private-vertical/', config, ENABLED, 'us'))
      .toBe('/us/private-vertical/');
  });

  it('leaves allowed cultures alone', () => {
    expect(resolvePortalCultureLockRedirect('/iq/private-vertical/members', config, ENABLED, 'us')).toBeNull();
  });

  it('leaves portals without a list alone', () => {
    expect(resolvePortalCultureLockRedirect('/ir/studio/users', config, ENABLED, 'us')).toBeNull();
  });

  it('ignores paths without a culture prefix or portal segment', () => {
    expect(resolvePortalCultureLockRedirect('/private-vertical/members', config, ENABLED, 'us')).toBeNull();
    expect(resolvePortalCultureLockRedirect('/ir', config, ENABLED, 'us')).toBeNull();
  });

  it('does not redirect when no allowed culture is enabled', () => {
    const disabled = configWith([{ ...privateVerticalPortal, allowedCultures: ['de'] }]);
    expect(resolvePortalCultureLockRedirect('/ir/private-vertical', disabled, ENABLED, 'us')).toBeNull();
  });

  it('ignores disabled and redirect-mode portals', () => {
    expect(resolvePortalCultureLockRedirect(
      '/ir/private-vertical',
      configWith([{ ...privateVerticalPortal, enabled: false }]),
      ENABLED,
      'us',
    )).toBeNull();
    expect(resolvePortalCultureLockRedirect(
      '/ir/private-vertical',
      configWith([{ ...privateVerticalPortal, entryMode: 'redirect' }]),
      ENABLED,
      'us',
    )).toBeNull();
  });
});

describe('resolvePortalCultureLockRedirect with a portal default', () => {
  it('prefers the portal default over the app default', () => {
    const config = configWith([{ ...privateVerticalPortal, allowedCultures: ['us', 'iq'], defaultCulture: 'iq' }]);
    expect(resolvePortalCultureLockRedirect('/ir/private-vertical/members', config, ENABLED, 'us'))
      .toBe('/iq/private-vertical/members');
  });
});

describe('resolvePortalCultureLessRedirect', () => {
  it('uses the portal default culture', () => {
    const config = configWith([{ ...privateVerticalPortal, allowedCultures: null, defaultCulture: 'ir' }, studio]);
    expect(resolvePortalCultureLessRedirect('/private-vertical/members', config, ENABLED, 'us'))
      .toBe('/ir/private-vertical/members');
  });

  it('falls back to the app default, then the first allowed culture', () => {
    expect(resolvePortalCultureLessRedirect('/studio/users', configWith([studio]), ENABLED, 'us'))
      .toBe('/us/studio/users');
    const iqOnly = configWith([{ ...privateVerticalPortal, allowedCultures: ['iq'] }]);
    expect(resolvePortalCultureLessRedirect('/private-vertical', iqOnly, ENABLED, 'us'))
      .toBe('/iq/private-vertical');
  });

  it('keeps a trailing slash', () => {
    const config = configWith([{ ...privateVerticalPortal, defaultCulture: 'iq' }]);
    expect(resolvePortalCultureLessRedirect('/private-vertical/', config, ENABLED, 'us'))
      .toBe('/iq/private-vertical/');
  });

  it('leaves paths with a culture, unknown segments and disabled portals alone', () => {
    const config = configWith([privateVerticalPortal, studio]);
    expect(resolvePortalCultureLessRedirect('/us/private-vertical', config, ENABLED, 'us')).toBeNull();
    expect(resolvePortalCultureLessRedirect('/nothing-here', config, ENABLED, 'us')).toBeNull();
    expect(resolvePortalCultureLessRedirect('/', config, ENABLED, 'us')).toBeNull();
    expect(resolvePortalCultureLessRedirect(
      '/private-vertical',
      configWith([{ ...privateVerticalPortal, enabled: false }]),
      ENABLED,
      'us',
    )).toBeNull();
  });

  it('sends redirect-mode portals to the app default', () => {
    const config = configWith([{ ...privateVerticalPortal, entryMode: 'redirect', defaultCulture: 'iq' }]);
    expect(resolvePortalCultureLessRedirect('/private-vertical', config, ENABLED, 'us'))
      .toBe('/us/private-vertical');
  });
});
