import { useSyncExternalStore } from 'react';
import type { ColorModePreference } from '../api/contracts/appearance/shellExperience.schema';

export type { ColorModePreference };

/** The mode that is painted: the preference with `auto` resolved against the system setting. */
export type ResolvedColorMode = 'light' | 'dim' | 'dark';

/** Same key as the first-paint script in index.html. */
export const COLOR_MODE_STORAGE_KEY = 'appendo-color-mode';

export const COLOR_MODE_PREFERENCES: readonly ColorModePreference[] = ['light', 'dim', 'dark', 'auto'];

const DARK_QUERY = '(prefers-color-scheme: dark)';

export const isColorModePreference = (value: unknown): value is ColorModePreference => (
  typeof value === 'string' && (COLOR_MODE_PREFERENCES as readonly string[]).includes(value)
);

/** `auto` follows the operating system: dark when it prefers dark, otherwise light. */
export const resolveColorMode = (preference: ColorModePreference, prefersDark: boolean): ResolvedColorMode => {
  if (preference === 'auto') {
    return prefersDark ? 'dark' : 'light';
  }
  return preference;
};

const systemPrefersDark = (): boolean => (
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches
);

const readStoredPreference = (): ColorModePreference => {
  try {
    const raw = localStorage.getItem(COLOR_MODE_STORAGE_KEY);
    return isColorModePreference(raw) ? raw : 'light';
  } catch {
    return 'light';
  }
};

/** Paints a mode: `data-color-mode` drives colorModes.css; `.dark` turns on HeroUI's dark theme. */
export const applyResolvedColorModeToDocument = (mode: ResolvedColorMode): void => {
  if (typeof document === 'undefined') {
    return;
  }
  const root = document.documentElement;
  if (mode === 'light') {
    root.removeAttribute('data-color-mode');
    root.classList.remove('dark');
  } else {
    root.setAttribute('data-color-mode', mode);
    root.classList.add('dark');
  }
};

let preference: ColorModePreference = typeof window === 'undefined' ? 'light' : readStoredPreference();
const listeners = new Set<() => void>();
let mediaListenerInstalled = false;

const paint = (): void => {
  applyResolvedColorModeToDocument(resolveColorMode(preference, systemPrefersDark()));
};

const installMediaListener = (): void => {
  if (mediaListenerInstalled || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return;
  }
  mediaListenerInstalled = true;
  window.matchMedia(DARK_QUERY).addEventListener('change', () => {
    if (preference === 'auto') {
      paint();
    }
  });
};

/** Call once at app start: paints the stored preference and follows the system while it is `auto`. */
export const initColorMode = (): void => {
  installMediaListener();
  paint();
};

export const getColorModePreference = (): ColorModePreference => preference;

/** Applies and remembers on this device. Saving to the account is the caller's job (shell_experience). */
export const setColorModePreference = (next: ColorModePreference): void => {
  if (!isColorModePreference(next)) {
    return;
  }
  installMediaListener();
  try {
    localStorage.setItem(COLOR_MODE_STORAGE_KEY, next);
  } catch {
    // ignore storage failures
  }
  if (next === preference) {
    paint();
    return;
  }
  preference = next;
  paint();
  for (const listener of listeners) {
    listener();
  }
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useColorModePreference = (): ColorModePreference => (
  useSyncExternalStore(subscribe, getColorModePreference, () => 'light')
);
