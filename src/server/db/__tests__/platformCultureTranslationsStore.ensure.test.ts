import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  config: {
    revision: 4,
    bundles: {} as Record<string, Record<string, string>>,
    cultureOverrides: {} as Record<string, Record<string, string>>,
  },
  writes: 0,
}));

vi.mock('../../services/settings/platformSettingsStore', () => ({
  readPlatformBlob: (
    _settingsPath: string,
    _sectionKey: string,
    _readFromFile: unknown,
    normalize: (raw: Record<string, unknown>) => unknown,
  ) => normalize(state.config as unknown as Record<string, unknown>),
  writePlatformBlob: (
    _settingsPath: string,
    _sectionKey: string,
    value: Record<string, unknown>,
  ) => {
    state.writes += 1;
    state.config = value as typeof state.config;
    return value;
  },
}));

import { ensurePlatformCultureTranslationsSettings } from '../platformCultureTranslationsStore';
import { buildRepoDefinedCultureBundles } from '../../../core/culture/repoCultureBundles';

/** A key the repo defines for iq, so ensure must replace a stale stored value. */
const REPO_IQ_SAMPLE_KEY = Object.keys(buildRepoDefinedCultureBundles().iq ?? {})[0] ?? '';

const reverseKeys = (bundle: Record<string, string>): Record<string, string> => {
  const next: Record<string, string> = {};
  for (const key of Object.keys(bundle).reverse()) {
    next[key] = bundle[key]!;
  }
  return next;
};

describe('ensurePlatformCultureTranslationsSettings', () => {
  beforeEach(() => {
    const repo = buildRepoDefinedCultureBundles();
    const bundles: Record<string, Record<string, string>> = {};
    for (const [bundleId, bundle] of Object.entries(repo)) {
      bundles[bundleId] = reverseKeys(bundle);
    }
    state.config = {
      revision: 4,
      bundles,
      cultureOverrides: {},
    };
    state.writes = 0;
  });

  it('does not write when repeated ensures see the same content in a different key order', () => {
    const first = ensurePlatformCultureTranslationsSettings('/tmp/settings.json');
    const second = ensurePlatformCultureTranslationsSettings('/tmp/settings.json');
    const third = ensurePlatformCultureTranslationsSettings('/tmp/settings.json');

    expect(state.writes).toBe(0);
    expect(first.revision).toBe(4);
    expect(second.revision).toBe(4);
    expect(third.revision).toBe(4);
  });

  it('bumps the revision once when content changes, then writes nothing', () => {
    state.config = {
      revision: 4,
      bundles: { us: { 'ensure.test.only': 'before' } },
      cultureOverrides: {},
    };
    state.writes = 0;

    const changed = ensurePlatformCultureTranslationsSettings('/tmp/settings.json');
    expect(state.writes).toBe(1);
    expect(changed.revision).toBe(5);

    ensurePlatformCultureTranslationsSettings('/tmp/settings.json');
    ensurePlatformCultureTranslationsSettings('/tmp/settings.json');
    expect(state.writes).toBe(1);
    expect(state.config.revision).toBe(5);
  });
});

describe('ensurePlatformCultureTranslationsSettings repo sync', () => {
  it('replaces only repo-defined keys, keeps other stored keys, and keeps admin overrides', () => {
    const overlayKey = REPO_IQ_SAMPLE_KEY;
    expect(overlayKey).not.toBe('');
    state.config = {
      revision: 4,
      bundles: {
        iq: { 'stored.only': 'keep me', [overlayKey]: 'stale stored text' },
        custom: { 'custom.key': 'custom' },
      },
      cultureOverrides: { us: { [overlayKey]: 'admin text' } },
    };
    state.writes = 0;

    const result = ensurePlatformCultureTranslationsSettings('/tmp/settings.json');

    expect(result.bundles.iq['stored.only']).toBe('keep me');
    expect(result.bundles.iq[overlayKey]).toBe(buildRepoDefinedCultureBundles().iq?.[overlayKey]);
    expect(result.bundles.iq[overlayKey]).not.toBe('stale stored text');
    expect(result.bundles.custom).toEqual({ 'custom.key': 'custom' });
    expect(result.cultureOverrides).toEqual({ us: { [overlayKey]: 'admin text' } });
    expect(state.writes).toBe(1);

    ensurePlatformCultureTranslationsSettings('/tmp/settings.json');
    expect(state.writes).toBe(1);
  });
});
