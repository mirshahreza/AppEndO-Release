import type { CatalogPackage, CatalogPackageVersion, LocalizedText } from '../../../packages/packageCatalog';
import type { PackageCatalogStatus } from '../package-updates/types';

/** One package the install brings in, in order; dependencies come before the package that needs them. */
export type MarketInstallStep = {
  packageId: string;
  name: LocalizedText;
  version: string;
  /** Set when the step replaces a version that is installed now. */
  installedVersion: string | null;
};

export type MarketProblem =
  | { kind: 'platform'; version: string; requiredAppVersion: string }
  /** The catalog has no version of this package that fits. */
  | { kind: 'dependency'; packageId: string; versionRange: string };

/**
 * `available` can be installed, `update` has a newer version, `installed` is up to date, and
 * `blocked` is not installed and cannot be: see `problem`.
 */
export type MarketPackageState = 'available' | 'update' | 'installed' | 'blocked';

export type MarketPackage =
  Pick<CatalogPackage, 'id' | 'name' | 'summary' | 'description' | 'features' | 'category' | 'publisher' | 'license' | 'support'> & {
    /** Order among the featured packages; null when it is not one. */
    featured: number | null;
    /** Images are read from this server by their sha256, never from the catalog's own address. */
    icon: string;
    screenshots: Array<{ sha256: string; alt: LocalizedText }>;
    state: MarketPackageState;
    installedVersion: string | null;
    /** The version the page describes: the one on offer, or the installed one when nothing newer fits. */
    offer: Pick<CatalogPackageVersion, 'version' | 'releasedAt' | 'requiredAppVersion' | 'dependencies' | 'sizeBytes' | 'contents'>;
    /** The offer, or a version on the way to it, fixes a security problem. */
    security: boolean;
    steps: MarketInstallStep[];
    problem: MarketProblem | null;
    /** Newest first. For an update: what is new since the installed version. */
    changes: Array<Pick<CatalogPackageVersion, 'version' | 'releasedAt' | 'security' | 'notes'>>;
    /** Set when the installed version was withdrawn by its publisher. */
    withdrawnReason: LocalizedText | null;
  };

export type MarketRun = {
  /** The package the admin asked for. */
  packageId: string;
  step: Pick<MarketInstallStep, 'packageId' | 'version'>;
  position: number;
  total: number;
  phase: 'download' | 'install';
};

export type PackageMarketReport = {
  status: PackageCatalogStatus;
  checkedAt: string | null;
  platformVersion: string;
  packages: MarketPackage[];
  run: MarketRun | null;
};

/** After the files were downloaded and checked: what the review window shows. */
export type MarketPreparedStep = MarketInstallStep & {
  /** What was changed on this server in the installed version; the new one replaces it. */
  localChanges: string[];
  serverModules: string[];
};

export type MarketInstallRequest = {
  /** What the admin reviewed. A catalog that changed since then is refused. */
  steps: Array<Pick<MarketInstallStep, 'packageId' | 'version'>>;
  targetDataSource?: string;
  installOptionalRecords?: boolean;
  overridePolicy?: Record<string, unknown>;
};

/** For the chat: which public package fits a need. */
export type MarketSuggestion = {
  id: string;
  name: LocalizedText;
  summary: LocalizedText;
  category: string;
  version: string;
  state: MarketPackageState;
  /** Where the admin reads about it and installs it, inside the application. */
  href: string;
};
