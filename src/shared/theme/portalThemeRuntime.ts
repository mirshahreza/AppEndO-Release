import type { ThemeTokenMap } from './themePresetUtils';

/**
 * The portal theme in effect for the portal on screen (#116 step 5c-2, owner decision 8):
 * inside a portal its accent and skin win over the user's personal accent. Null in Studio
 * and in a portal that has no theme.
 */
export type ActivePortalTheme = {
  /** Portal segment, as on the Portals page. */
  portal: string;
  accentHex: string;
  tokens: ThemeTokenMap;
};

let activePortalTheme: ActivePortalTheme | null = null;
const listeners = new Set<() => void>();

export function setActivePortalTheme(next: ActivePortalTheme | null): void {
  activePortalTheme = next;
  listeners.forEach((listener) => listener());
}

export function getActivePortalTheme(): ActivePortalTheme | null {
  return activePortalTheme;
}

export function subscribeActivePortalTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
