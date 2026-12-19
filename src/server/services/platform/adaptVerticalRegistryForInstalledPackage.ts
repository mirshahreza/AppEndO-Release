import { IS_APPENDO_PLATFORM_REPO } from '../../../config/appEndoPlatformRepo';
import {
  CANONICAL_VERTICAL_PACKAGE_ID,
  CANONICAL_VERTICAL_PORTAL_SEGMENT,
} from '../../../config/verticalPackageRuntime';
import { culturePortalSegmentFromPathPrefix } from '../../../core/packages/packageCulturePortalSegments';
import { listDeploymentAppliedRecords } from '../../../core/packages/PackageFileStore';
import { isVerticalAppDeploymentApplied } from '../../../shared/api/contracts/package-manifest/deploymentApplied';

function installedVerticalPortalSegment(): string | null {
  for (const applied of listDeploymentAppliedRecords()) {
    if (!isVerticalAppDeploymentApplied(applied)) {
      continue;
    }
    const segment = culturePortalSegmentFromPathPrefix(applied.deployment.mount.pathPrefix);
    if (segment) {
      return segment;
    }
  }
  return null;
}

type RowWithPattern = { routePattern?: string | null; ownerPackageId?: string | null };

/** Map git-scrubbed `private-vertical/…` bindings to the live mount segment from the installed ZIP. */
export function adaptVerticalRouteBindingsForInstalledPackage<T extends RowWithPattern>(bindings: T[]): T[] {
  if (!IS_APPENDO_PLATFORM_REPO) {
    return bindings;
  }
  const liveSegment = installedVerticalPortalSegment();
  if (!liveSegment || liveSegment === CANONICAL_VERTICAL_PORTAL_SEGMENT) {
    return bindings;
  }
  const fromPrefix = `${CANONICAL_VERTICAL_PORTAL_SEGMENT}/`;
  const fromExact = CANONICAL_VERTICAL_PORTAL_SEGMENT;
  return bindings.map((binding) => {
    const pattern = binding.routePattern?.trim() ?? '';
    if (!pattern.startsWith(fromExact)) {
      return binding;
    }
    const rewritten = pattern === fromExact
      ? liveSegment
      : pattern.startsWith(fromPrefix)
        ? `${liveSegment}/${pattern.slice(fromPrefix.length)}`
        : pattern;
    const owner = binding.ownerPackageId?.trim();
    return {
      ...binding,
      routePattern: rewritten,
    };
  });
}