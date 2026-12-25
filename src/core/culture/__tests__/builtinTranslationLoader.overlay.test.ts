import { afterEach, describe, expect, it, vi } from 'vitest';
import { bootstrapCultureTranslationRuntime } from '../CultureTranslationOverrides';
import { loadBuiltinTranslationBundle } from '../builtinTranslationLoader';

describe('builtinTranslationLoader overlays', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    bootstrapCultureTranslationRuntime({
      revision: Date.now(),
      cultureOverrides: {},
    });
  });

  it('merges private-vertical iq overlay into the API bundle', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        bundleId: 'iq',
        revision: 1,
        bundle: { 'actions.cancel': 'إلغاء' },
      }),
    })));

    const bundle = await loadBuiltinTranslationBundle('iq');
    expect(bundle['vertical.paymentDocuments.column.id']).toBe('المعرّف');
    expect(bundle['nav.vertical-payment-documents']).toBe('إدارة منح مسؤولي التنظيم');
  });
});