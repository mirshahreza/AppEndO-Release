import { z } from 'zod';

/**
 * Portal theme (#116 step 5c-2, owner decisions 6–8): the "free skin" of one portal (its URL
 * segment, as on the Portals page), edited by admins only. Studio has no portal theme: its skin is the locked platform default and
 * users pick their own Studio accent from the palette; the admin sets the Studio default accent.
 */
export const PORTAL_THEME_SCHEMA_VERSION = 1 as const;

export const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'A color is #rrggbb.');

/** A portal can be pinned to one painted mode; `auto` is a personal choice, not a pin. */
export const portalColorModeSchema = z.enum(['light', 'dim', 'dark']);

export const portalThemeSchema = z.object({
  version: z.literal(PORTAL_THEME_SCHEMA_VERSION),
  /** The portal's brand accent; inside the portal it wins over every user's personal accent. */
  accentHex: hexColorSchema,
  /** Overrides of the theme token catalog (themeTokenCatalog.ts) on top of the tokens the accent derives. */
  tokens: z.record(z.string(), z.string()),
  /** Pinned color mode (#116 step 7b); absent means every user keeps their own mode. */
  colorMode: portalColorModeSchema.optional(),
  updatedAt: z.string().optional(),
});

export type PortalTheme = z.infer<typeof portalThemeSchema>;

export const portalThemesBlobSchema = z.object({
  version: z.literal(PORTAL_THEME_SCHEMA_VERSION),
  /** Accent for users who never picked one in Studio; a palette swatch. */
  studioDefaultAccentHex: hexColorSchema.optional(),
  /** Keyed by portal segment (`home`, `site`, a package portal); never `studio`. */
  portals: z.record(z.string(), portalThemeSchema),
});

export type PortalThemesBlob = z.infer<typeof portalThemesBlobSchema>;

/** Body of PUT /api/appearance/portal-theme/:portal. */
export const savePortalThemeInputSchema = z.object({
  accentHex: hexColorSchema,
  tokens: z.record(z.string(), z.string()).default({}),
  /** A mode pins the portal, `personal` removes the pin, left out keeps what is saved. */
  colorMode: portalColorModeSchema.or(z.literal('personal')).optional(),
});

export type SavePortalThemeInput = z.infer<typeof savePortalThemeInputSchema>;

/** Body of PUT /api/appearance/studio-default-accent. */
export const saveStudioDefaultAccentInputSchema = z.object({
  accentHex: hexColorSchema,
});
