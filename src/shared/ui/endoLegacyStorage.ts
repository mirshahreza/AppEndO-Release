/**
 * #201 — compatibility for the AppEndoo → EndO rename.
 * New localStorage keys win; a first read of a missing new key copies the old key across.
 * The `appendo:` prefix is the platform name (single o) and is unchanged.
 */
/** First legacy hop from the current EndO key (EndOP-era keys from #201). */
export const ENDO_LEGACY_STORAGE_KEYS: Record<string, string> = {
  'appendo:endo-open': 'appendo:endop-open',
  'appendo:endo-ui-state': 'appendo:endop-ui-state',
  'appendo:endo-dock-width': 'appendo:endop-dock-width',
  'appendo:endo-companion-position': 'appendo:endop-companion-position',
};

const ENDO_STORAGE_KEY_CHAIN: Record<string, readonly string[]> = {
  'appendo:endo-open': ['appendo:endop-open', 'appendo:appendoo-open'],
  'appendo:endo-ui-state': ['appendo:endop-ui-state', 'appendo:appendoo-ui-state'],
  'appendo:endo-dock-width': ['appendo:endop-dock-width', 'appendo:appendoo-dock-width'],
  'appendo:endo-companion-position': ['appendo:endop-companion-position', 'appendo:appendoo-companion-position'],
};

export function readEndoStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const next = window.localStorage.getItem(key);
    if (next !== null) return next;
    for (const legacyKey of ENDO_STORAGE_KEY_CHAIN[key] ?? []) {
      const previous = window.localStorage.getItem(legacyKey);
      if (previous !== null) {
        window.localStorage.setItem(key, previous);
        return previous;
      }
    }
    return null;
  } catch {
    return null;
  }
}
