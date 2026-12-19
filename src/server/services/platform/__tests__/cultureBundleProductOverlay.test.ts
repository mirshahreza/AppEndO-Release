import { afterEach, describe, expect, it } from 'vitest';
import {
  PlatformCultureTranslationsService,
  invalidateCultureTranslationBundleHttpCache,
} from '../platformCultureTranslations.service';
import {
  bootstrapServerCultureTranslationsCache,
  resetServerCultureTranslationsCacheForTests,
} from '../platformCultureTranslationsRuntimeCache';
import {
  ensureRepoProductCultureOverlaysLoaded,
  getRepoProductCultureOverlays,
} from '../../../../core/culture/repoProductCultureOverlays';
import { mergeRepoProductCultureOverlays } from '../../../../core/culture/cultureTranslationLayers';
import iqBundle from '../../../../core/system-extensions/culture-packs/iq/bundle.ts';

const SHOP_OVERLAY_SAMPLE_KEY = 'base_info.title.101';

describe('server culture bundle applies repo product overlays', () => {
  afterEach(() => {
    resetServerCultureTranslationsCacheForTests();
    invalidateCultureTranslationBundleHttpCache();
  });

  it('returns stored bundle, then repo base, then product overlay (overlay wins over stored)', async () => {
    await ensureRepoProductCultureOverlaysLoaded();
    const overlayKey = SHOP_OVERLAY_SAMPLE_KEY;
    bootstrapServerCultureTranslationsCache({
      revision: 3,
      bundles: {
        us: { 'stored.only': 'stored-us' },
        iq: { 'stored.only.iq': 'stored-iq', [overlayKey]: 'stale stored text' },
      },
      cultureOverrides: {},
    });

    const service = new PlatformCultureTranslationsService('/nonexistent/settings.json');
    const { body } = service.getCultureTranslationBundle('iq');

    expect(body.bundle['stored.only.iq']).toBe('stored-iq');
    expect(body.bundle['stored.only']).toBe('stored-us');
    expect(body.bundle[overlayKey]).toBe(getRepoProductCultureOverlays().iq?.[overlayKey]);
    // Same result as the client order: stored (master fallback + culture) -> product overlays.
    const clientOrder = mergeRepoProductCultureOverlays(
      'iq',
      { ...iqBundle, 'stored.only': 'stored-us', 'stored.only.iq': 'stored-iq' } as Record<string, string>,
      getRepoProductCultureOverlays(),
    );
    expect(body.bundle[overlayKey]).toBe(clientOrder[overlayKey]);
  });
});
