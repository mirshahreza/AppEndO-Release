import {
  APPENDO_BRAND_ASSET_ROOT,
  APPENDO_LOGO_SRC,
} from '../../../../config/appendoBrandAssets';

/** Per-portal identity shown in chrome, about, and loading surfaces. */

export type PortalBrand = {
  /** Public image URL. Empty/null uses the built-in AppEnd mark. */
  logoUrl?: string | null;
  /** Product title (chrome, logo alt). Empty uses AppEnd. */
  title?: string | null;
  /** Browser tab prefix; empty uses {@link PortalBrand.title}. */
  windowTitle?: string | null;
  /** About dialog headline. Empty uses the built-in AppEnd headline. */
  aboutTitle?: string | null;
  /** About dialog body. Empty uses the built-in AppEnd about copy. */
  aboutBody?: string | null;
  /** In-app assistant (EndO) identity on this portal. Null uses the platform defaults. */
  assistant?: PortalAssistantBrand | null;
};

/**
 * #32 — per-portal assistant identity. Name falls back to the platform AI setting
 * `agentDisplayName`, then EndO; icon falls back to the built-in Bot icon.
 */
export type PortalAssistantBrand = {
  /** Assistant name on this portal. Empty uses the platform name. */
  displayName?: string | null;
  /** Assistant icon image URL. Empty uses the built-in Bot icon. */
  iconUrl?: string | null;
  /** False hides the assistant trigger and panel on this portal. Default true. */
  enabled?: boolean;
};

const PORTAL_BRAND_TITLE_MAX = 80;
const PORTAL_BRAND_ABOUT_TITLE_MAX = 160;
const PORTAL_BRAND_ABOUT_BODY_MAX = 8000;
const PORTAL_BRAND_LOGO_URL_MAX = 500;
/** Same limit as the platform AI setting `agentDisplayName`. */
export const PORTAL_ASSISTANT_DISPLAY_NAME_MAX = 40;

/** Built-in product title — used when a portal has not set `title`. */
export const DEFAULT_PORTAL_TITLE = 'AppEnd';

/** Built-in logo — used when a portal has not uploaded a custom mark. */
export const DEFAULT_PORTAL_LOGO_URL = APPENDO_LOGO_SRC;

/** Built-in About headline — used when a portal has not set `aboutTitle`. */
export const DEFAULT_PORTAL_ABOUT_TITLE =
  'AI-Assisted Framework for Rapid Application Development';

/** Built-in About body — used when a portal has not set `aboutBody`. */
export const DEFAULT_PORTAL_ABOUT_BODY =
  'AppEnd is a purpose-built administrative workspace designed for speed, modularity, and AI-native workflows. It serves as the definitive core for managing enterprise distributions through a clean, high-performance interface.';

export function defaultPortalBrand(): PortalBrand {
  return {
    logoUrl: DEFAULT_PORTAL_LOGO_URL,
    title: DEFAULT_PORTAL_TITLE,
    aboutTitle: DEFAULT_PORTAL_ABOUT_TITLE,
    aboutBody: DEFAULT_PORTAL_ABOUT_BODY,
  };
}

/** Fill empty identity fields so the Identity form and About dialog never go blank. */
export function withPortalBrandDefaults(brand: PortalBrand | null | undefined): PortalBrand {
  const windowTitle = brand?.windowTitle?.trim();
  return {
    logoUrl: brand?.logoUrl?.trim() || DEFAULT_PORTAL_LOGO_URL,
    title: brand?.title?.trim() || DEFAULT_PORTAL_TITLE,
    ...(windowTitle ? { windowTitle } : {}),
    aboutTitle: brand?.aboutTitle?.trim() || DEFAULT_PORTAL_ABOUT_TITLE,
    aboutBody: brand?.aboutBody?.trim() || DEFAULT_PORTAL_ABOUT_BODY,
    ...(brand?.assistant ? { assistant: brand.assistant } : {}),
  };
}

const PORTAL_BRAND_LOGO_PATH_RE = /^\/assets\/workspace\/portals\/[a-z0-9._-]+\/logo\.[a-z0-9]+$/i;
const PORTAL_ASSISTANT_ICON_PATH_RE = /^\/assets\/workspace\/portals\/[a-z0-9._-]+\/assistant\.[a-z0-9]+$/i;
const VERTICAL_PUBLIC_BRAND_LOGO_PATH_RE = /^\/assets\/private-vertical\/(?:[a-z0-9._-]+\/)*[a-z0-9._-]+\.(png|webp|svg|jpe?g|gif|ico)$/i;
const VERTICAL_INSTITUTE_LOGO_API_PATH_RE = /^\/api\/vertical-product\/institutes\/\d+\/logo$/i;
/** A static asset of an installed package (capabilities.static_assets, #163). */
export const PACKAGE_STATIC_ASSET_PATH_RE = /^\/api\/packages\/[a-z][a-z0-9-]{1,63}\/assets\/[a-z][a-z0-9-]{1,63}$/;

export function isAllowedPortalBrandLogoUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > PORTAL_BRAND_LOGO_URL_MAX) {
    return false;
  }

  const pathOnly = trimmed.split('?')[0] ?? trimmed;
  if (pathOnly.includes('..') || pathOnly.includes('//', 1) || pathOnly.includes('<')) {
    return false;
  }

  if (pathOnly === DEFAULT_PORTAL_LOGO_URL || pathOnly.startsWith(`${APPENDO_BRAND_ASSET_ROOT}/`)) {
    return true;
  }

  if (VERTICAL_PUBLIC_BRAND_LOGO_PATH_RE.test(pathOnly)) {
    return true;
  }

  if (VERTICAL_INSTITUTE_LOGO_API_PATH_RE.test(pathOnly) || PACKAGE_STATIC_ASSET_PATH_RE.test(pathOnly)) {
    return true;
  }

  return PORTAL_BRAND_LOGO_PATH_RE.test(pathOnly);
}

/** Assistant icons: an uploaded portal `assistant.<ext>` asset or a built-in brand asset. */
export function isAllowedPortalAssistantIconUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > PORTAL_BRAND_LOGO_URL_MAX) {
    return false;
  }

  const pathOnly = trimmed.split('?')[0] ?? trimmed;
  if (pathOnly.includes('..') || pathOnly.includes('//', 1) || pathOnly.includes('<')) {
    return false;
  }

  if (pathOnly.startsWith(`${APPENDO_BRAND_ASSET_ROOT}/`)) {
    return true;
  }

  return PORTAL_ASSISTANT_ICON_PATH_RE.test(pathOnly);
}

function readOptionalBrandString(
  value: unknown,
  maxLength: number,
): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  return trimmed.slice(0, maxLength);
}

export function normalizePortalAssistantBrand(raw: unknown): PortalAssistantBrand | null {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const item = raw as Record<string, unknown>;
  const displayName = readOptionalBrandString(item.displayName, PORTAL_ASSISTANT_DISPLAY_NAME_MAX) ?? null;
  const iconRaw = readOptionalBrandString(item.iconUrl, PORTAL_BRAND_LOGO_URL_MAX);
  const iconUrl = iconRaw && isAllowedPortalAssistantIconUrl(iconRaw) ? iconRaw.split('?')[0] : null;
  const enabled = item.enabled !== false;

  if (!displayName && !iconUrl && enabled) {
    return null;
  }

  return { displayName, iconUrl, enabled };
}

function parsePortalAssistantField(raw: unknown): string | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return 'brand.assistant must be an object when provided.';
  }

  const item = raw as Record<string, unknown>;
  if (item.displayName != null && typeof item.displayName !== 'string') {
    return 'brand.assistant.displayName must be a string when provided.';
  }
  if (item.iconUrl != null && typeof item.iconUrl !== 'string') {
    return 'brand.assistant.iconUrl must be a string when provided.';
  }
  if (item.enabled != null && typeof item.enabled !== 'boolean') {
    return 'brand.assistant.enabled must be a boolean when provided.';
  }
  if (typeof item.displayName === 'string' && item.displayName.trim().length > PORTAL_ASSISTANT_DISPLAY_NAME_MAX) {
    return `brand.assistant.displayName must be at most ${PORTAL_ASSISTANT_DISPLAY_NAME_MAX} characters.`;
  }
  const iconRaw = typeof item.iconUrl === 'string' ? item.iconUrl.trim() : '';
  if (iconRaw && !isAllowedPortalAssistantIconUrl(iconRaw)) {
    return 'brand.assistant.iconUrl must be a portal assistant icon asset path.';
  }

  return null;
}

export function normalizePortalBrand(raw: unknown): PortalBrand | null {
  if (raw == null) {
    return null;
  }

  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const item = raw as Record<string, unknown>;
  const logoRaw = readOptionalBrandString(item.logoUrl, PORTAL_BRAND_LOGO_URL_MAX);
  const logoUrl = logoRaw && isAllowedPortalBrandLogoUrl(logoRaw) ? logoRaw.split('?')[0] : null;
  const title = readOptionalBrandString(item.title, PORTAL_BRAND_TITLE_MAX) ?? null;
  const windowTitle = readOptionalBrandString(item.windowTitle, PORTAL_BRAND_TITLE_MAX) ?? null;
  const aboutTitle = readOptionalBrandString(item.aboutTitle, PORTAL_BRAND_ABOUT_TITLE_MAX) ?? null;
  const aboutBody = readOptionalBrandString(item.aboutBody, PORTAL_BRAND_ABOUT_BODY_MAX) ?? null;
  const assistant = normalizePortalAssistantBrand(item.assistant);

  if (!logoUrl && !title && !windowTitle && !aboutTitle && !aboutBody && !assistant) {
    return null;
  }

  return {
    logoUrl,
    title,
    windowTitle,
    aboutTitle,
    aboutBody,
    ...(assistant ? { assistant } : {}),
  };
}

export function parsePortalBrandField(
  raw: unknown,
): { ok: true; brand: PortalBrand | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, brand: null };
  }

  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'brand must be an object when provided.' };
  }

  const item = raw as Record<string, unknown>;
  if (item.logoUrl != null && typeof item.logoUrl !== 'string') {
    return { ok: false, error: 'brand.logoUrl must be a string when provided.' };
  }
  if (item.title != null && typeof item.title !== 'string') {
    return { ok: false, error: 'brand.title must be a string when provided.' };
  }
  if (item.windowTitle != null && typeof item.windowTitle !== 'string') {
    return { ok: false, error: 'brand.windowTitle must be a string when provided.' };
  }
  if (item.aboutTitle != null && typeof item.aboutTitle !== 'string') {
    return { ok: false, error: 'brand.aboutTitle must be a string when provided.' };
  }
  if (item.aboutBody != null && typeof item.aboutBody !== 'string') {
    return { ok: false, error: 'brand.aboutBody must be a string when provided.' };
  }

  const logoRaw = typeof item.logoUrl === 'string' ? item.logoUrl.trim() : '';
  if (logoRaw && !isAllowedPortalBrandLogoUrl(logoRaw)) {
    return { ok: false, error: 'brand.logoUrl must be a portal logo asset path or the built-in AppEnd logo.' };
  }

  if (typeof item.title === 'string' && item.title.trim().length > PORTAL_BRAND_TITLE_MAX) {
    return { ok: false, error: `brand.title must be at most ${PORTAL_BRAND_TITLE_MAX} characters.` };
  }
  if (typeof item.windowTitle === 'string' && item.windowTitle.trim().length > PORTAL_BRAND_TITLE_MAX) {
    return { ok: false, error: `brand.windowTitle must be at most ${PORTAL_BRAND_TITLE_MAX} characters.` };
  }
  if (typeof item.aboutTitle === 'string' && item.aboutTitle.trim().length > PORTAL_BRAND_ABOUT_TITLE_MAX) {
    return { ok: false, error: `brand.aboutTitle must be at most ${PORTAL_BRAND_ABOUT_TITLE_MAX} characters.` };
  }
  if (typeof item.aboutBody === 'string' && item.aboutBody.trim().length > PORTAL_BRAND_ABOUT_BODY_MAX) {
    return { ok: false, error: `brand.aboutBody must be at most ${PORTAL_BRAND_ABOUT_BODY_MAX} characters.` };
  }
  const assistantError = parsePortalAssistantField(item.assistant);
  if (assistantError) {
    return { ok: false, error: assistantError };
  }

  return { ok: true, brand: normalizePortalBrand(raw) };
}

export type ResolvedPortalBrand = {
  logoUrl?: string;
  title?: string;
  /** Browser tab prefix; falls back to {@link ResolvedPortalBrand.title}. */
  windowTitle?: string;
  aboutTitle?: string;
  aboutBody?: string;
  /** Portal assistant identity. Absent means platform defaults and enabled. */
  assistant?: ResolvedPortalAssistantBrand;
  /** True when the portal persisted any identity field. Fallback names do not count. */
  hasCustomBrand?: boolean;
};

export type ResolvedPortalAssistantBrand = {
  /** Portal override; empty means use the platform `agentDisplayName`, then EndO. */
  displayName?: string;
  /** Portal icon; empty means the built-in Bot icon. */
  iconUrl?: string;
  enabled: boolean;
};

/** Resolved assistant identity, with `enabled: true` when the portal set nothing. */
export function resolvePortalAssistantBrand(
  assistant: PortalAssistantBrand | null | undefined,
): ResolvedPortalAssistantBrand {
  const normalized = normalizePortalAssistantBrand(assistant);
  const displayName = normalized?.displayName?.trim();
  const iconUrl = normalized?.iconUrl?.trim();
  return {
    ...(displayName ? { displayName } : {}),
    ...(iconUrl ? { iconUrl } : {}),
    enabled: normalized?.enabled !== false,
  };
}

export function resolvePortalBrand(
  brand: PortalBrand | null | undefined,
  fallbackTitle?: string | null,
): ResolvedPortalBrand {
  const normalized = normalizePortalBrand(brand);
  const title = normalized?.title?.trim() || DEFAULT_PORTAL_TITLE || fallbackTitle?.trim();
  const windowTitle = normalized?.windowTitle?.trim() || title;
  const aboutTitle = normalized?.aboutTitle?.trim() || DEFAULT_PORTAL_ABOUT_TITLE;
  const aboutBody = normalized?.aboutBody?.trim() || DEFAULT_PORTAL_ABOUT_BODY;
  const logoUrl = normalized?.logoUrl?.trim() || DEFAULT_PORTAL_LOGO_URL;

  return {
    logoUrl,
    title,
    windowTitle,
    aboutTitle,
    aboutBody,
    assistant: resolvePortalAssistantBrand(normalized?.assistant),
    hasCustomBrand: Boolean(normalized),
  };
}

export function portalBrandHasCustomAbout(brand: ResolvedPortalBrand | PortalBrand | null | undefined): boolean {
  if (!brand) {
    return false;
  }

  if (typeof (brand as ResolvedPortalBrand).hasCustomBrand === 'boolean') {
    return Boolean((brand as ResolvedPortalBrand).hasCustomBrand);
  }

  return Boolean(normalizePortalBrand(brand));
}
