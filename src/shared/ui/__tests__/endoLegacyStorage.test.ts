// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { ENDO_OPEN_STORAGE_KEY } from '../endoPreferences';
import { ENDO_LEGACY_STORAGE_KEYS, readEndoStorage } from '../endoLegacyStorage';

afterEach(() => {
  window.localStorage.clear();
});

describe('readEndoStorage (#201 AppEndoo compatibility)', () => {
  it('reads the new key', () => {
    window.localStorage.setItem(ENDO_OPEN_STORAGE_KEY, 'true');
    expect(readEndoStorage(ENDO_OPEN_STORAGE_KEY)).toBe('true');
  });

  it('copies the EndOP-era key to the new key on first read', () => {
    const legacy = ENDO_LEGACY_STORAGE_KEYS[ENDO_OPEN_STORAGE_KEY];
    expect(legacy).toBe('appendo:endop-open');
    window.localStorage.setItem(legacy, 'true');
    expect(readEndoStorage(ENDO_OPEN_STORAGE_KEY)).toBe('true');
    expect(window.localStorage.getItem(ENDO_OPEN_STORAGE_KEY)).toBe('true');
  });

  it('chains through AppEndoo-era keys when EndOP keys are unset', () => {
    window.localStorage.setItem('appendo:appendoo-open', 'true');
    expect(readEndoStorage(ENDO_OPEN_STORAGE_KEY)).toBe('true');
    expect(window.localStorage.getItem(ENDO_OPEN_STORAGE_KEY)).toBe('true');
  });

  it('lets the new key win over the legacy key', () => {
    window.localStorage.setItem(ENDO_OPEN_STORAGE_KEY, 'false');
    window.localStorage.setItem(ENDO_LEGACY_STORAGE_KEYS[ENDO_OPEN_STORAGE_KEY], 'true');
    expect(readEndoStorage(ENDO_OPEN_STORAGE_KEY)).toBe('false');
  });
});
