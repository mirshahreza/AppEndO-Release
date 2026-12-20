/**
 * Per-portal culture lock (issue #466).
 *
 * A portal may list the culture pack ids it serves. `null` (or an empty list) means
 * every platform-enabled culture is allowed. A culture outside the list is locked:
 * visitors who open `/{lockedCulture}/{portal}/…` are sent to an allowed culture.
 *
 * A portal may also name its own default culture (issue #126): the culture used when the
 * URL has no culture segment (`/{portal}/…`) and the first choice for a locked culture.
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

/** Trimmed, lowercased portal default culture id, or `null` (use the app default). */
export function normalizePortalDefaultCulture(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const id = value.trim().toLowerCase();
  return CULTURE_ID_RE.test(id) ? id : null;
}

/**
 * Validation error for a manifest `defaultCulture` value, or `null` when valid.
 * The default must be one of the portal's allowed cultures when the portal limits them.
 */
export function validatePortalDefaultCultureField(
  value: unknown,
  allowedCultures: readonly string[] | null | undefined,
): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string' || !CULTURE_ID_RE.test(value.trim().toLowerCase())) {
    return 'defaultCulture must match ^[a-z][a-z0-9-]{1,63}$ when provided.';
  }
  if (!isCultureAllowedForPortal(allowedCultures, value)) {
    return 'defaultCulture must be one of the portal\'s allowed cultures.';
  }
  return null;
}

/**
 * Culture a portal opens with when the URL names none, or when the requested culture is
 * locked for the portal (issue #126). First enabled and allowed of: the portal default, the
 * app default, then the portal's allowed cultures in order. `null` when nothing qualifies.
 */
export function resolvePortalDefaultCulture(
  portal: {
    allowedCultures?: readonly string[] | null;
    defaultCulture?: string | null;
  },
  enabledCultureIds: readonly string[],
  appDefaultCultureId: string,
): string | null {
  const enabled = new Set(enabledCultureIds);
  const allowed = normalizePortalAllowedCultures(portal.allowedCultures);
  const candidates = [
    normalizePortalDefaultCulture(portal.defaultCulture),
    appDefaultCultureId.trim().toLowerCase(),
    ...(allowed ?? []),
  ];
  for (const candidate of candidates) {
    if (candidate && enabled.has(candidate) && isCultureAllowedForPortal(allowed, candidate)) {
      return candidate;
    }
  }
  return null;
}
