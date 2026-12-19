/**
 * Per-portal culture lock (issue #466).
 *
 * A portal may list the culture pack ids it serves. `null` (or an empty list) means
 * every platform-enabled culture is allowed. A culture outside the list is locked:
 * visitors who open `/{lockedCulture}/{portal}/…` are sent to an allowed culture.
 */

const CULTURE_ID_RE = /^[a-z][a-z0-9-]{1,63}$/;

/** Trims, lowercases, de-duplicates, and drops invalid ids. Empty result → `null` (all cultures). */
export function normalizePortalAllowedCultures(value: unknown): string[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const id = item.trim().toLowerCase();
    if (!CULTURE_ID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result.length > 0 ? result : null;
}

/** Validation error for a manifest `allowedCultures` value, or `null` when valid. */
export function validatePortalAllowedCulturesField(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (!Array.isArray(value)) {
    return 'allowedCultures must be an array of culture pack ids when provided.';
  }
  for (const [index, item] of value.entries()) {
    if (typeof item !== 'string' || !CULTURE_ID_RE.test(item.trim().toLowerCase())) {
      return `allowedCultures[${index}] must match ^[a-z][a-z0-9-]{1,63}$.`;
    }
  }
  return null;
}

export function isCultureAllowedForPortal(
  allowedCultures: readonly string[] | null | undefined,
  cultureId: string,
): boolean {
  const allowed = normalizePortalAllowedCultures(allowedCultures);
  if (!allowed) {
    return true;
  }
  return allowed.includes(cultureId.trim().toLowerCase());
}

/**
 * Culture to send a visitor to when the requested one is locked for the portal:
 * the platform default when allowed, otherwise the first allowed culture that is enabled.
 * Returns `null` when no allowed culture is enabled (nothing to redirect to).
 */
export function resolvePortalFallbackCulture(
  allowedCultures: readonly string[] | null | undefined,
  enabledCultureIds: readonly string[],
  defaultCultureId: string,
): string | null {
  const allowed = normalizePortalAllowedCultures(allowedCultures);
  if (!allowed) {
    return null;
  }
  const enabled = new Set(enabledCultureIds);
  if (allowed.includes(defaultCultureId) && enabled.has(defaultCultureId)) {
    return defaultCultureId;
  }
  return allowed.find((id) => enabled.has(id)) ?? null;
}
