import {
  readDeploymentApplied,
  readPlatformCapabilitiesApplied,
} from './PackageFileStore';
import { isVerticalAppDeploymentApplied } from '../../shared/api/contracts/package-manifest/deploymentApplied';

/** Built-in platform portal segments — not culture-portal package claims. */
const RESERVED_CULTURE_PORTAL_SEGMENTS = new Set(['studio', 'admin']);

function normalizePortalSegment(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (RESERVED_CULTURE_PORTAL_SEGMENTS.has(lower)) return null;
  return trimmed;
}

/** Maps vertical-app `deployment.mount.pathPrefix` (e.g. `/private-vertical`) to the culture URL portal segment. */
export function culturePortalSegmentFromPathPrefix(pathPrefix: string): string | null {
  const trimmed = pathPrefix.trim();
  if (!trimmed) return null;
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const segment = normalized.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean)[0];
  if (!segment) return null;
  return normalizePortalSegment(segment);
}

function addPathPrefix(target: Set<string>, pathPrefix: unknown): void {
  if (typeof pathPrefix !== 'string') return;
  const segment = culturePortalSegmentFromPathPrefix(pathPrefix);
  if (segment) target.add(segment);
}

function collectDeploymentPathPrefixes(target: Set<string>, deployment: unknown): void {
  if (!deployment || typeof deployment !== 'object' || Array.isArray(deployment)) return;
  const record = deployment as Record<string, unknown>;
  const mount = record.mount;
  if (mount && typeof mount === 'object' && !Array.isArray(mount)) {
    addPathPrefix(target, (mount as Record<string, unknown>).pathPrefix);
  }
  const shellRule = record.shellRule;
  if (shellRule && typeof shellRule === 'object' && !Array.isArray(shellRule)) {
    addPathPrefix(target, (shellRule as Record<string, unknown>).pathPrefix);
  }
}

function addSegment(target: Set<string>, value: unknown): void {
  if (typeof value !== 'string') return;
  const segment = normalizePortalSegment(value);
  if (segment) target.add(segment);
}

function collectFromPortalsArray(target: Set<string>, portals: unknown): void {
  if (!Array.isArray(portals)) return;
  for (const portal of portals) {
    if (!portal || typeof portal !== 'object' || Array.isArray(portal)) continue;
    addSegment(target, (portal as Record<string, unknown>).segment);
  }
}

/**
 * Portal segments declared in package.json that become `/{culture}/{segment}/…` routes after install.
 * Excludes `home_portal`, Studio-only nav patches, and reserved segments (`studio`, `admin`).
 */
export function listCulturePortalSegmentsFromManifest(manifest: unknown): string[] {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return [];
  }

  const record = manifest as Record<string, unknown>;
  const segments = new Set<string>();

  collectDeploymentPathPrefixes(segments, record.deployment);

  const experience = record.experience;
  if (experience && typeof experience === 'object' && !Array.isArray(experience)) {
    collectFromPortalsArray(segments, (experience as Record<string, unknown>).portals);
  }

  const capabilities = record.capabilities;
  if (capabilities && typeof capabilities === 'object' && !Array.isArray(capabilities)) {
    collectFromPortalsArray(segments, (capabilities as Record<string, unknown>).portals);
  }

  return [...segments].sort((left, right) => left.localeCompare(right));
}

export function packageManifestDeclaresCulturePortal(manifest: unknown): boolean {
  return listCulturePortalSegmentsFromManifest(manifest).length > 0;
}

type CulturePortalCatalogContext = {
  packageId: string;
  catalogVersion: string;
  activeInstalledVersion: string | null;
  isCatalogRowInstalled: boolean;
};

/** Manifest first; when listing the active installed row, fall back to applied deployment/platform records. */
export function resolveCulturePortalSegmentsForCatalog(
  manifest: unknown,
  context: CulturePortalCatalogContext,
): string[] {
  const fromManifest = listCulturePortalSegmentsFromManifest(manifest);
  if (fromManifest.length > 0) return fromManifest;

  if (!context.isCatalogRowInstalled) return [];
  if (context.activeInstalledVersion && context.activeInstalledVersion !== context.catalogVersion) {
    return [];
  }

  const platform = readPlatformCapabilitiesApplied(context.packageId);
  if (platform?.portals?.length) {
    const segments = new Set<string>();
    for (const segment of platform.portals) {
      const normalized = normalizePortalSegment(segment);
      if (normalized) segments.add(normalized);
    }
    if (segments.size > 0) {
      return [...segments].sort((left, right) => left.localeCompare(right));
    }
  }

  const deploymentApplied = readDeploymentApplied(context.packageId);
  if (deploymentApplied && isVerticalAppDeploymentApplied(deploymentApplied)) {
    const fromDeployment = listCulturePortalSegmentsFromManifest({
      deployment: deploymentApplied.deployment,
    });
    if (fromDeployment.length > 0) return fromDeployment;
  }

  return [];
}