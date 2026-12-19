import type { PackageManifest } from '../../../core/packages/PackageManifestValidator';
import {
  PACKAGE_HOME_PORTAL_ENTRY,
  buildPublicSiteHomePortalPayload,
} from '../../../core/packages/packageHomePortal';

export { PACKAGE_HOME_PORTAL_ENTRY };

export function shouldPackHomePortalCapability(manifest: PackageManifest): boolean {
  return (manifest.capabilities.home_portal?.length ?? 0) > 0;
}

export function homePortalCapabilityEntries(): Array<{ entry: string }> {
  return [{ entry: PACKAGE_HOME_PORTAL_ENTRY }];
}

export function homePortalArtifactFile(): { entry: string; content: string } {
  return {
    entry: PACKAGE_HOME_PORTAL_ENTRY,
    content: `${JSON.stringify(buildPublicSiteHomePortalPayload(), null, 2)}\n`,
  };
}

/** @deprecated Use manifest `capabilities.home_portal` — platform does not name package ids. */
export function shouldPackPublicSiteHomePortal(_packageId: string): boolean {
  return false;
}

/** @deprecated */
export const publicSiteHomePortalCapability = homePortalCapabilityEntries;

/** @deprecated */
export const publicSiteHomePortalArtifactFile = homePortalArtifactFile;