import { z } from 'zod';
import type { CatalogPackageVersion, LocalizedText } from '../../../packages/packageCatalog';

/** Where the signed package catalog is published until the owner's own domain is ready (#290). */
export const DEFAULT_PACKAGE_CATALOG_URL = 'https://raw.githubusercontent.com/mirshahreza/AppEndO-Packages/main/';

/** The folder that holds catalog.json. A plain http mirror inside a network is fine: the content is signed. */
const catalogUrl = z.url({ protocol: /^https?$/ }).max(500).refine((value) => {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return !url.username && !url.password && !url.search && !url.hash;
}, 'The address must be a plain folder address.').transform((value) => (value.endsWith('/') ? value : `${value}/`));

export const packageCatalogSettingsSchema = z.strictObject({ url: catalogUrl, checkDaily: z.boolean() });
export type PackageCatalogSettings = z.infer<typeof packageCatalogSettingsSchema>;

export const DEFAULT_PACKAGE_CATALOG_SETTINGS: PackageCatalogSettings = { url: DEFAULT_PACKAGE_CATALOG_URL, checkDaily: true };

export function parsePackageCatalogSettings(raw: unknown): PackageCatalogSettings {
  const parsed = packageCatalogSettingsSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_PACKAGE_CATALOG_SETTINGS;
}

export type PlatformUpdate = {
  currentVersion: string;
  version: string;
  releasedAt: string;
  security: boolean;
  notes: LocalizedText | null;
  releaseUrl: string;
  /** Null when this server does not run from the @appendo/platform package: it is updated the way it was installed. */
  commands: string[] | null;
};

export type PackageUpdate = {
  packageId: string;
  name: LocalizedText;
  currentVersion: string;
  /** The newest version this platform can run; null when only a newer platform can take one. */
  version: string | null;
  security: boolean;
  /** Newest first, from the version after the installed one. */
  changes: Array<Pick<CatalogPackageVersion, 'version' | 'releasedAt' | 'security' | 'notes'>>;
  downloadUrl: string | null;
  /** Set when a newer version exists that needs a newer platform. */
  needsPlatform: { version: string; requiredAppVersion: string } | null;
  /** Set when the installed version was withdrawn by its publisher. */
  withdrawnReason: LocalizedText | null;
};

/**
 * `unsupported`: this platform release has no catalog key yet, so nothing is asked from the internet.
 * `stale`: the catalog is valid but old, so a mirror may be holding back newer updates.
 */
export type PackageCatalogStatus = 'unsupported' | 'never-checked' | 'ok' | 'stale' | 'unreachable' | 'refused';

export type PackageUpdatesReport = {
  status: PackageCatalogStatus;
  /** Last time a check ran, and the date of the catalog in use. */
  checkedAt: string | null;
  catalogPublishedAt: string | null;
  platformVersion: string;
  platform: PlatformUpdate | null;
  packages: PackageUpdate[];
  settings: PackageCatalogSettings;
};
