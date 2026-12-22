import {
  PORTAL_THEME_SCHEMA_VERSION,
  portalThemesBlobSchema,
  saveStudioDefaultAccentInputSchema,
  savePortalThemeInputSchema,
  type PortalTheme,
  type PortalThemesBlob,
} from '../../../shared/api/contracts/appearance/portalTheme.schema';
import { STUDIO_PORTAL_SEGMENT } from '../../../shared/api/contracts/platform/mountConstants';
import {
  checkPortalThemeContrast,
  isPaletteAccentHex,
  resolvePortalThemeTokens,
  sanitizePortalThemeTokens,
  type PortalThemeContrastResult,
} from '../../../shared/theme/portalTheme';
import type { ThemeTokenMap } from '../../../shared/theme/themePresetUtils';
import {
  getPlatformBlobSection,
  upsertPlatformBlobSection,
} from '../../domain/settings/platformBlobSectionRepository';
import type { ActorContext } from '../../types/requestContext';
import { actorId } from '../users/shared';
import { invalidateAppearanceSessionCache } from './appearanceSessionCache';

const PORTAL_THEMES_BLOB_KEY = 'appearancePortalThemes' as const;

const EMPTY_BLOB: PortalThemesBlob = { version: PORTAL_THEME_SCHEMA_VERSION, portals: {} };

/** What a portal paints and what the Appearance editor shows for it. */
export type PortalThemeView = {
  /** Portal segment, as on the Portals page. */
  portal: string;
  /** The saved theme, or null when the portal wears the platform default. */
  theme: PortalTheme | null;
  /** The full token map to paint (accent-derived tokens, then the saved overrides). */
  resolvedTokens: ThemeTokenMap | null;
  contrast: PortalThemeContrastResult[];
  /** Admin-chosen Studio accent for users who never picked one; null means the platform default. */
  studioDefaultAccentHex: string | null;
};

export class PortalThemeError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly contrast?: PortalThemeContrastResult[],
  ) {
    super(message);
  }
}

const readBlob = async (): Promise<PortalThemesBlob> => {
  const section = await getPlatformBlobSection(PORTAL_THEMES_BLOB_KEY);
  const parsed = portalThemesBlobSchema.safeParse(section?.value);
  return parsed.success ? parsed.data : EMPTY_BLOB;
};

const writeBlob = async (actor: ActorContext, blob: PortalThemesBlob): Promise<void> => {
  await upsertPlatformBlobSection(PORTAL_THEMES_BLOB_KEY, blob, actorId(actor));
  invalidateAppearanceSessionCache();
};

const normalizePortal = (portal: string): string => {
  const trimmed = portal.trim();
  if (!trimmed) {
    throw new PortalThemeError('A portal segment is required.', 400);
  }
  if (trimmed === STUDIO_PORTAL_SEGMENT) {
    throw new PortalThemeError(
      'Studio has no portal theme: users pick their own Studio accent. Set the Studio default accent instead.',
      400,
    );
  }
  return trimmed;
};

export const readPortalThemeView = async (portal: string): Promise<PortalThemeView> => {
  const trimmed = portal.trim();
  const blob = await readBlob();
  const theme = trimmed && trimmed !== STUDIO_PORTAL_SEGMENT ? blob.portals[trimmed] ?? null : null;
  const resolvedTokens = theme ? resolvePortalThemeTokens(theme) : null;
  return {
    portal: trimmed || STUDIO_PORTAL_SEGMENT,
    theme,
    resolvedTokens,
    contrast: resolvedTokens ? checkPortalThemeContrast(resolvedTokens) : [],
    studioDefaultAccentHex: blob.studioDefaultAccentHex ?? null,
  };
};

/** Saves a portal's theme; refused when a text and fill pair falls below WCAG AA. */
export const savePortalTheme = async (
  actor: ActorContext,
  portal: string,
  input: unknown,
): Promise<PortalThemeView> => {
  const trimmed = normalizePortal(portal);
  const parsed = savePortalThemeInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new PortalThemeError(parsed.error.issues[0]?.message ?? 'Invalid portal theme.', 400);
  }

  const blob = await readBlob();
  const requestedMode = parsed.data.colorMode ?? blob.portals[trimmed]?.colorMode;
  const colorMode = requestedMode === 'personal' ? undefined : requestedMode;
  const theme: PortalTheme = {
    version: PORTAL_THEME_SCHEMA_VERSION,
    accentHex: parsed.data.accentHex.toUpperCase(),
    tokens: sanitizePortalThemeTokens(parsed.data.tokens),
    ...(colorMode ? { colorMode } : {}),
    updatedAt: new Date().toISOString(),
  };
  const contrast = checkPortalThemeContrast(resolvePortalThemeTokens(theme));
  const failing = contrast.filter((pair) => !pair.ok);
  if (failing.length > 0) {
    throw new PortalThemeError(
      `Text would be hard to read: ${failing.map((pair) => `${pair.label} (${pair.ratio}:1)`).join('; ')}. Each pair needs at least 4.5:1.`,
      422,
      contrast,
    );
  }

  await writeBlob(actor, { ...blob, portals: { ...blob.portals, [trimmed]: theme } });
  return readPortalThemeView(trimmed);
};

/** Removes a portal's theme so it wears the platform default again. */
export const resetPortalTheme = async (
  actor: ActorContext,
  portal: string,
): Promise<PortalThemeView> => {
  const trimmed = normalizePortal(portal);
  const blob = await readBlob();
  if (blob.portals[trimmed]) {
    const { [trimmed]: _removed, ...rest } = blob.portals;
    await writeBlob(actor, { ...blob, portals: rest });
  }
  return readPortalThemeView(trimmed);
};

/** Sets the Studio accent of users who never picked one; must be a palette swatch. */
export const saveStudioDefaultAccent = async (
  actor: ActorContext,
  input: unknown,
): Promise<string> => {
  const parsed = saveStudioDefaultAccentInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new PortalThemeError(parsed.error.issues[0]?.message ?? 'Invalid accent.', 400);
  }
  const hex = parsed.data.accentHex.toUpperCase();
  if (!isPaletteAccentHex(hex)) {
    throw new PortalThemeError('The Studio default accent must be one of the palette swatches.', 400);
  }
  const blob = await readBlob();
  await writeBlob(actor, { ...blob, studioDefaultAccentHex: hex });
  return hex;
};
