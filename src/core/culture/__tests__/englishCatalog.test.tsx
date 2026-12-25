/** @vitest-environment jsdom */
import React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const reply = (bundleId: string, bundle: Record<string, string>) => ({
  ok: true, json: async () => ({ success: true, bundleId, revision: 1, packagesTag: '', bundle }),
});

// Each test starts like a freshly opened page: no text of any language is loaded yet.
beforeEach(() => { vi.resetModules(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('English catalog loaded on demand', () => {
  it('uses the server\'s us bundle as the catalog, without its own chunk', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply('us', { 'actions.cancel': 'Cancel (server)' })));
    const catalog = await import('../englishCatalog');
    const { loadBuiltinTranslationBundle } = await import('../builtinTranslationLoader');
    const { lookupEmbeddedEnglish } = await import('../embeddedTranslationBundles');
    expect(catalog.hasTranslationTexts()).toBe(false);
    await loadBuiltinTranslationBundle('us');
    expect(catalog.isEnglishCatalogLoaded()).toBe(true);
    expect(lookupEmbeddedEnglish('actions.cancel')).toBe('Cancel (server)');
  });

  it('reads the page\'s language until English arrives, never a raw key', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply('ir', { 'actions.cancel': 'انصراف' })));
    const catalog = await import('../englishCatalog');
    const { loadBuiltinTranslationBundle } = await import('../builtinTranslationLoader');
    const { lookupEmbeddedEnglish } = await import('../embeddedTranslationBundles');
    await loadBuiltinTranslationBundle('ir');
    expect(catalog.isEnglishCatalogLoaded()).toBe(false);
    expect(lookupEmbeddedEnglish('actions.cancel')).toBe('انصراف');
    await catalog.loadEnglishCatalog();
    expect(lookupEmbeddedEnglish('actions.cancel')).toBe('Cancel');
  });

  it('holds the page behind the fallback until some text is loaded', async () => {
    let send!: (value: unknown) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => { send = resolve; })));
    const { bootstrapCultureRegistry } = await import('../CultureRegistry');
    bootstrapCultureRegistry({ enabledCulturePackIds: ['us', 'ir'], defaultCultureId: 'us', packs: [] });
    const { CultureProvider, useCultureT } = await import('../CultureContext');
    const Page = () => <span data-testid="text">{useCultureT()('actions.cancel')}</span>;
    render(<CultureProvider cultureId="ir" fallback={<i data-testid="wait" />}><Page /></CultureProvider>);
    expect(screen.getByTestId('wait')).toBeTruthy();
    expect(screen.queryByTestId('text')).toBeNull();
    await waitFor(() => expect(send).toBeTypeOf('function'));
    send(reply('ir', { 'actions.cancel': 'انصراف' }));
    await waitFor(() => expect(screen.getByTestId('text').textContent).toBe('انصراف'));
  });

  it('turns English-only parts English once the catalog is here', async () => {
    const catalog = await import('../englishCatalog');
    catalog.offerServerBundle('ir', { 'actions.cancel': 'انصراف' });
    const { EnglishOnlyCultureScope } = await import('../EnglishOnlyCultureScope');
    const { useCultureT } = await import('../CultureContext');
    const Label = React.memo(() => <span data-testid="text">{useCultureT()('actions.cancel')}</span>);
    render(<EnglishOnlyCultureScope><Label /></EnglishOnlyCultureScope>);
    await waitFor(() => expect(screen.getByTestId('text').textContent).toBe('Cancel'));
  });
});
