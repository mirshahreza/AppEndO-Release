import { brandIconPackUrlsFromRoot } from '../../config/brandIconPack';
import { PACKAGE_WORKSPACE_ASSETS_URL_PREFIX } from './packageWorkspaceAssets';

export { STANDARD_BRAND_ICON_FILES as PORTAL_WORKSPACE_BRAND_ICON_FILES } from '../../config/brandIconPack';

function portalWorkspaceBrandAssetUrl(segment: string, fileName: string): string {
  const slug = segment.trim();
  return `${PACKAGE_WORKSPACE_ASSETS_URL_PREFIX}/portals/${slug}/brand/${fileName}`;
}

export function portalWorkspaceBrandIconPackUrls(segment: string) {
  const slug = segment.trim();
  return brandIconPackUrlsFromRoot(`${PACKAGE_WORKSPACE_ASSETS_URL_PREFIX}/portals/${slug}/brand`);
}

const PORTAL_WORKSPACE_LOGO_RE = /^\/assets\/workspace\/portals\/([a-z0-9._-]+)\/logo\.[a-z0-9]+$/i;

export function parsePortalWorkspaceLogoSegment(logoUrl: string): string | null {
  const pathOnly = logoUrl.trim().split('?')[0] ?? '';
  const match = pathOnly.match(PORTAL_WORKSPACE_LOGO_RE);
  return match?.[1]?.trim() ?? null;
}