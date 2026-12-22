import { useSyncExternalStore } from 'react';
import type { ColorModePreference } from '../api/contracts/appearance/shellExperience.schema';

export type { ColorModePreference };

/** The mode that is painted: the preference with `auto` resolved against the system setting. */
export type ResolvedColorMode = 'light' | 'dim' | 'dark';

/** Same key as the first-paint script in index.html. */
export const COLOR_MODE_STORAGE_KEY = 'appendo-color-mode';

/** Pinned modes of the portals opened on this device, by portal segment; read by index.html for first paint. */
export const PORTAL_COLOR_MODES_STORAGE_KEY = 'appendo-portal-color-modes';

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

const isResolvedColorMode = (value: unknown): value is ResolvedColorMode => (
  value === 'light' || value === 'dim' || value === 'dark'
);

const readStoredPortalColorModes = (): Record<string, ResolvedColorMode> => {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(PORTAL_COLOR_MODES_STORAGE_KEY) ?? '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    return Object.fromEntries(
      Object.entries(raw).filter((entry): entry is [string, ResolvedColorMode] => isResolvedColorMode(entry[1])),
    );
  } catch {
    return {};
  }
};

export const readStoredPortalColorMode = (portal: string): ResolvedColorMode | null => (
  readStoredPortalColorModes()[portal] ?? null
);

/** Remembers a portal's pin on this device, so its next first paint is already in that mode. */
export const rememberPortalColorMode = (portal: string, mode: ResolvedColorMode | null): void => {
  const { [portal]: current, ...rest } = readStoredPortalColorModes();
  if ((current ?? null) === mode) return;
  try {
    localStorage.setItem(PORTAL_COLOR_MODES_STORAGE_KEY, JSON.stringify(mode ? { ...rest, [portal]: mode } : rest));
  } catch {
    // ignore storage failures
  }
};

/** Pin that index.html already painted, so app start does not flash the personal mode. */
const readFirstPaintPin = (): ResolvedColorMode | null => {
  const pin = (window as Window & { __appendoPinnedColorMode?: unknown }).__appendoPinnedColorMode;
  return isResolvedColorMode(pin) ? pin : null;
};

/** What is painted: the Theme Designer preview, else the portal's pin, else the personal preference. */
let previewMode: ResolvedColorMode | null = null;
let pinnedMode: ResolvedColorMode | null = typeof window === 'undefined' ? null : readFirstPaintPin();
let preference: ColorModePreference = typeof window === 'undefined' ? 'light' : readStoredPreference();
const listeners = new Set<() => void>();
let mediaListenerInstalled = false;

const paintedMode = (): ResolvedColorMode => (
  previewMode ?? pinnedMode ?? resolveColorMode(preference, systemPrefersDark())
);

const paint = (): void => {
  applyResolvedColorModeToDocument(paintedMode());
};

const repaintAndNotify = (): void => {
  paint();
  for (const listener of listeners) {
    listener();
  }
};

/** The mode the admin pinned for the portal on screen; null in Studio and in portals without a pin. */
export const setPinnedColorMode = (mode: ResolvedColorMode | null): void => {
  if (mode === pinnedMode) return;
  pinnedMode = mode;
  repaintAndNotify();
};

/** The mode the Theme Designer previews on the Studio around it; null ends the preview. */
export const setColorModePreview = (mode: ResolvedColorMode | null): void => {
  if (mode === previewMode) return;
  previewMode = mode;
  repaintAndNotify();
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
  repaintAndNotify();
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

const subscribeResolved = (listener: () => void): (() => void) => {
  const unsubscribe = subscribe(listener);
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return unsubscribe;
  }
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener?.('change', listener);
  return () => {
    unsubscribe();
    query.removeEventListener?.('change', listener);
  };
};

/** The painted mode, for canvas and editor surfaces that CSS variables cannot reach (charts, Monaco). */
export const useResolvedColorMode = (): ResolvedColorMode => (
  useSyncExternalStore(subscribeResolved, paintedMode, () => 'light')
);

/** Monaco theme for the painted mode; an explicitly dark theme stays as it is. */
export const useMonacoTheme = (theme = 'vs'): string => {
  const mode = useResolvedColorMode();
  return theme === 'vs' && mode !== 'light' ? 'vs-dark' : theme;
};
