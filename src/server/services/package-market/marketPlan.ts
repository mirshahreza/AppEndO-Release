import { satisfiesVersionRange } from '../../../core/packages/DependencyResolver';
import { checkRequiredAppVersion } from '../../../core/packages/requiredAppVersion';
import { compareSemver } from '../../../shared/lib/semver';
import type { CatalogPackage, CatalogPackageVersion, PackageCatalog } from '../../../shared/packages/packageCatalog';
import type { MarketInstallStep, MarketPackage, MarketProblem } from '../../../shared/api/contracts/package-market/types';

export type InstalledVersions = ReadonlyMap<string, string>;

const byId = (catalog: PackageCatalog, packageId: string): CatalogPackage | undefined => (
  catalog.packages.find((item) => item.id === packageId)
);

export function findCatalogVersion(catalog: PackageCatalog, packageId: string, version: string): CatalogPackageVersion | undefined {
  return byId(catalog, packageId)?.versions.find((item) => item.version === version);
}

/** Newest first: the versions that may still be installed. */
const offered = (item: CatalogPackage): CatalogPackageVersion[] => item.versions.filter((entry) => !entry.withdrawn);

type Plan = { ok: true; steps: MarketInstallStep[] } | { ok: false; problem: MarketProblem };

/** Everything the version needs that is not installed in a fitting version, dependencies first. */
function planSteps(
  catalog: PackageCatalog,
  installed: InstalledVersions,
  platformVersion: string,
  root: CatalogPackage,
  rootVersion: CatalogPackageVersion,
): Plan {
  const chosen = new Map<string, string>();
  const steps: MarketInstallStep[] = [];

  const visit = (item: CatalogPackage, version: CatalogPackageVersion): MarketProblem | null => {
    chosen.set(item.id, version.version);
    for (const { packageId, versionRange } of version.dependencies) {
      const present = chosen.get(packageId) ?? installed.get(packageId);
      if (present && satisfiesVersionRange(present, versionRange)) continue;
      const current = installed.get(packageId);
      const listed = byId(catalog, packageId);
      const fitting = chosen.has(packageId) ? undefined : listed && offered(listed).find((entry) => (
        satisfiesVersionRange(entry.version, versionRange)
        && checkRequiredAppVersion(entry.requiredAppVersion, platformVersion).ok
        // Never take an installed package back to an older version.
        && (!current || compareSemver(entry.version, current) > 0)
      ));
      if (!listed || !fitting) return { kind: 'dependency', packageId, versionRange };
      const problem = visit(listed, fitting);
      if (problem) return problem;
    }
    steps.push({
      packageId: item.id, name: item.name, version: version.version, installedVersion: installed.get(item.id) ?? null,
    });
    return null;
  };

  const problem = visit(root, rootVersion);
  return problem ? { ok: false, problem } : { ok: true, steps };
}

function describe(
  catalog: PackageCatalog,
  installed: InstalledVersions,
  platformVersion: string,
  item: CatalogPackage,
): MarketPackage | null {
  const installedVersion = installed.get(item.id) ?? null;
  const candidates = offered(item).filter((entry) => !installedVersion || compareSemver(entry.version, installedVersion) > 0);
  const newest = candidates[0];
  const target = candidates.find((entry) => checkRequiredAppVersion(entry.requiredAppVersion, platformVersion).ok);
  const current = item.versions.find((entry) => entry.version === installedVersion);
  // An installed version the catalog does not list still gets a page, with the newest public text.
  const shown = target ?? (installedVersion ? current ?? item.versions[0] : newest);
  if (!shown) return null;

  const plan = target ? planSteps(catalog, installed, platformVersion, item, target) : null;
  const canInstall = plan?.ok === true;
  const problem: MarketProblem | null = plan?.ok === false ? plan.problem
    : !target && newest ? { kind: 'platform', version: newest.version, requiredAppVersion: newest.requiredAppVersion } : null;
  const listedChanges = installedVersion && target ? candidates.slice(candidates.indexOf(target)) : offered(item);

  return {
    id: item.id,
    name: item.name,
    summary: item.summary,
    description: item.description,
    features: item.features,
    category: item.category,
    publisher: item.publisher,
    license: item.license,
    support: item.support,
    featured: item.featured ?? null,
    icon: item.icon.sha256,
    screenshots: item.screenshots.map(({ sha256, alt }) => ({ sha256, alt })),
    state: installedVersion ? (canInstall ? 'update' : 'installed') : (canInstall ? 'available' : 'blocked'),
    installedVersion,
    offer: {
      version: shown.version,
      releasedAt: shown.releasedAt,
      requiredAppVersion: shown.requiredAppVersion,
      dependencies: shown.dependencies,
      sizeBytes: shown.sizeBytes,
      contents: shown.contents,
    },
    security: Boolean(installedVersion && target) && listedChanges.some((entry) => entry.security),
    steps: plan?.ok ? plan.steps : [],
    problem,
    changes: listedChanges.map(({ version, releasedAt, security, notes }) => ({ version, releasedAt, security, notes })),
    withdrawnReason: current?.withdrawn?.reason ?? null,
  };
}

export function describeMarket(catalog: PackageCatalog, installed: InstalledVersions, platformVersion: string): MarketPackage[] {
  return catalog.packages.flatMap((item) => describe(catalog, installed, platformVersion, item) ?? []);
}

/** Packages ordered by how many words of the need they mention, in any of the three languages. */
export function rankByNeed(packages: readonly MarketPackage[], need: string): MarketPackage[] {
  const words = [...new Set(need.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2))];
  const score = (item: MarketPackage): number => {
    const text = [item.name, item.summary, item.description, ...item.features]
      .flatMap((value) => Object.values(value)).concat(item.id, item.category).join(' ').toLowerCase();
    return words.filter((word) => text.includes(word)).length;
  };
  return packages.map((item) => ({ item, points: score(item) }))
    .sort((a, b) => b.points - a.points || a.item.id.localeCompare(b.item.id))
    .map(({ item }) => item);
}
