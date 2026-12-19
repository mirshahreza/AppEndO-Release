import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { importPackageUiModule } from '../importPackageUiModule';

describe('importPackageUiModule', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('throws the API error body instead of Vite import failures', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ success: false, error: 'UI module "general/shop-vocab-languages" is not registered for package "shop".' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(importPackageUiModule('/api/packages/shop/ui/general/shop-vocab-languages')).rejects.toThrow(
      'UI module "general/shop-vocab-languages" is not registered for package "shop".',
    );
    expect(fetch).toHaveBeenCalledWith(
      '/api/packages/shop/ui/general/shop-vocab-languages',
      expect.objectContaining({ credentials: 'include' }),
    );
  });
});
