import { describe, expect, it } from 'vitest';
import {
  coalesceCultureTranslationBundleBuild,
  cultureBundleCacheControl,
  cultureBundleEntityTag,
  cultureBundleEtagMatches,
  invalidateCultureTranslationBundleHttpCache,
  peekCultureTranslationBundleEtag,
  readBuiltCultureTranslationBundle,
  resetCultureTranslationBundleBuildStateForTests,
  storeBuiltCultureTranslationBundle,
} from '../platformCultureTranslations.service';
import {
  bootstrapServerCultureTranslationsCache,
  resetServerCultureTranslationsCacheForTests,
} from '../platformCultureTranslationsRuntimeCache';
import { toCultureTranslationsBootMeta } from '../../../../core/culture/CultureTranslationOverrides';

describe('culture bundle cache', () => {
  it('advertises a revalidating cache and matches the bundle etag', () => {
    const etag = cultureBundleEntityTag(4, 'iq');
    expect(etag).toBe('"ct-4-iq-merged"');
    expect(cultureBundleCacheControl()).toContain('must-revalidate');
    expect(cultureBundleEtagMatches('"ct-4-iq-merged"', etag)).toBe(true);
    expect(cultureBundleEtagMatches('W/"ct-4-iq-merged"', etag)).toBe(true);
    expect(cultureBundleEtagMatches('"ct-3-iq"', etag)).toBe(false);
  });

  it('reuses a built bundle and its etag without rebuilding', () => {
    bootstrapServerCultureTranslationsCache({
      revision: 7,
      bundles: { iq: { 'nav.home': 'بيت' } },
      cultureOverrides: {},
    });
    const stored = storeBuiltCultureTranslationBundle({
      success: true,
      bundleId: 'iq',
      revision: 7,
      bundle: { 'nav.home': 'بيت' },
    });
    expect(peekCultureTranslationBundleEtag('iq')).toBe('"ct-7-iq-merged"');
    expect(readBuiltCultureTranslationBundle(' iq ')?.etag).toBe(stored.etag);
    expect(stored.gzip.subarray(0, 2).toString('hex')).toBe('1f8b');
    invalidateCultureTranslationBundleHttpCache();
    expect(readBuiltCultureTranslationBundle('iq')).toBeNull();
    resetServerCultureTranslationsCacheForTests();
  });

  it('shares one in-flight build for the same bundle id', async () => {
    resetCultureTranslationBundleBuildStateForTests();
    bootstrapServerCultureTranslationsCache({
      revision: 3,
      bundles: { iq: { 'nav.home': 'بيت' } },
      cultureOverrides: {},
    });
    let builds = 0;
    const build = () => {
      builds += 1;
      return storeBuiltCultureTranslationBundle({
        success: true,
        bundleId: 'iq',
        revision: 3,
        bundle: { 'nav.home': 'بيت' },
      });
    };
    const [first, second] = await Promise.all([
      coalesceCultureTranslationBundleBuild('iq', build),
      coalesceCultureTranslationBundleBuild(' iq ', build),
    ]);
    expect(builds).toBe(1);
    expect(first.etag).toBe(second.etag);
    expect(first.gzip.byteLength).toBeGreaterThan(0);
    resetCultureTranslationBundleBuildStateForTests();
    resetServerCultureTranslationsCacheForTests();
  });

  it('keeps the full translation bundles off the boot payload', () => {
    const meta = toCultureTranslationsBootMeta({
      revision: 2,
      bundles: {
        iq: { 'nav.home': 'x'.repeat(2000) },
        ir: { 'nav.home': 'y'.repeat(2000) },
      },
      cultureOverrides: { iq: { 'nav.home': 'خانه' } },
    });
    expect(meta).toEqual({
      revision: 2,
      cultureOverrides: { iq: { 'nav.home': 'خانه' } },
    });
    expect(JSON.stringify(meta)).not.toContain('x'.repeat(50));
  });
});
