import { describe, expect, it } from 'vitest';
import {
  mergeCultureTranslationLayers,
  mergeRepoProductCultureOverlays,
} from '../cultureTranslationLayers';
import {
  ensureRepoProductCultureOverlaysLoaded,
} from '../repoProductCultureOverlays';
import {
  bootstrapCultureTranslationRuntime,
  mergeTranslationBundle,
} from '../CultureTranslationOverrides';
import { BUILTIN_TRANSLATION_MASTER_EN } from '../translations/masterEn';
import usBundle from '../../system-extensions/culture-packs/us/bundle.ts';

describe('culture translation merge order', () => {
  it('later layers win: base -> product overlay -> admin overrides', () => {
    const merged = mergeCultureTranslationLayers(
      { a: 'base', b: 'base', c: 'base' },
      { b: 'product', c: 'product' },
      { c: 'admin' },
    );
    expect(merged).toEqual({ a: 'base', b: 'product', c: 'admin' });
  });

  it('product overlays are primary then vertical, and admin overrides win over both', async () => {
    await ensureRepoProductCultureOverlaysLoaded();
    const overlays = {
      primary: { iq: { k: 'primary', only: 'primary' } },
      vertical: { iq: { k: 'vertical' } },
    };
    const withProducts = mergeRepoProductCultureOverlays('iq', { k: 'base', base: 'base' }, overlays);
    expect(withProducts).toEqual({ k: 'vertical', base: 'base', only: 'primary' });

    bootstrapCultureTranslationRuntime({ revision: 1, cultureOverrides: { iq: { k: 'admin' } } });
    expect(mergeTranslationBundle(withProducts, 'iq').k).toBe('admin');
    bootstrapCultureTranslationRuntime({ revision: 2, cultureOverrides: {} });
    expect(overlays).toBeDefined();
  });

  it('the English master catalog is the us repo base pack', () => {
    expect(BUILTIN_TRANSLATION_MASTER_EN).toBe(usBundle);
  });
});