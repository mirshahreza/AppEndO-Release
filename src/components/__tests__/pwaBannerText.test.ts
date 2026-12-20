// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PWA_SETTINGS } from '../../shared/api/contracts/settings/pwa';
import { PORTAL_BRAND_CACHE_KEY } from '../../shared/lib/portalBrandCache';
import iqBundle from '../../core/system-extensions/culture-packs/iq/bundle.ts';
import {
  buildPwaBannerText,
  loadPwaBannerTranslation,
  pwaManifestHrefForPortal,
  resolvePwaBannerAppName,
  resolvePwaBannerPortalSegment,
} from '../pwaBannerText';

const iqT = (key: string) => iqBundle[key] ?? key;

describe('PWA banner text', () => {
  afterEach(() => {
    window.localStorage.removeItem(PORTAL_BRAND_CACHE_KEY);
  });

  it('names the portal and uses the culture text while the settings are at their defaults', () => {
    const text = buildPwaBannerText(DEFAULT_PWA_SETTINGS, iqT, 'هويتي');
    expect(text.installTitle).toBe('تثبيت هويتي');
    expect(text.installMessage).toContain('هويتي');
    expect(text.installMessage).not.toContain('AppEndO');
    expect(text.installButton).toBe('تثبيت');
    expect(text.dismissButton).toBe('ليس الآن');
  });

  it('keeps text an admin wrote in Settings → PWA', () => {
    const text = buildPwaBannerText({ ...DEFAULT_PWA_SETTINGS, installPromptTitle: 'Custom title' }, iqT, 'هويتي');
    expect(text.installTitle).toBe('Custom title');
    expect(text.installButton).toBe('تثبيت');
  });

  it('takes the name from the portal brand, else the PWA name', () => {
    window.localStorage.setItem(
      PORTAL_BRAND_CACHE_KEY,
      JSON.stringify({ hawiety: { title: 'Hawiety', windowTitle: 'هويتي' } }),
    );
    expect(resolvePwaBannerAppName('/iq/hawiety/members', DEFAULT_PWA_SETTINGS)).toBe('هويتي');
    expect(resolvePwaBannerAppName('/us/studio/settings', DEFAULT_PWA_SETTINGS)).toBe('AppEndO');
  });

  it('prefers the name the server gave, which works signed out on the first visit', () => {
    expect(resolvePwaBannerAppName('/iq/hawiety', DEFAULT_PWA_SETTINGS, 'هويتي')).toBe('هويتي');
    expect(resolvePwaBannerAppName('/iq/hawiety', DEFAULT_PWA_SETTINGS, null)).toBe('AppEndO');
  });

  it('finds the portal of the page and its manifest', () => {
    expect(resolvePwaBannerPortalSegment('/iq/hawiety/members')).toBe('hawiety');
    expect(resolvePwaBannerPortalSegment('/us/studio/settings')).toBe('');
    expect(resolvePwaBannerPortalSegment('/login')).toBe('');
    expect(pwaManifestHrefForPortal('hawiety')).toBe('/manifest.webmanifest?portal=hawiety');
    expect(pwaManifestHrefForPortal('')).toBe('/manifest.webmanifest');
  });

  it('loads the translation of the culture in the path', async () => {
    const t = await loadPwaBannerTranslation('/iq/hawiety');
    expect(t('pwa.install.button')).toBe('تثبيت');
  });
});
