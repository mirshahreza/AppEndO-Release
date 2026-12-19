import fs from 'node:fs';
import path from 'node:path';
import { runtimeDirs } from '../../../core/runtime/runtimePaths';
import { PORTAL_SEGMENT_SLUG_RE } from '../../../shared/api/contracts/platform/experienceManifest';
import { rasterizeBrandIconPack } from './brandIconPackRaster';

function workspaceAssetsRoot(): string {
  return path.join(process.cwd(), runtimeDirs.workspaceAssets);
}

function portalBrandDirectory(segment: string): string {
  return path.join(workspaceAssetsRoot(), 'portals', segment.trim(), 'brand');
}

function resolvePortalLogoAbsolutePath(segment: string): string | null {
  const directory = path.join(workspaceAssetsRoot(), 'portals', segment.trim());
  if (!fs.existsSync(directory)) {
    return null;
  }
  const logo = fs.readdirSync(directory, { withFileTypes: true })
    .find((entry) => entry.isFile() && /^logo\./i.test(entry.name));
  if (!logo) {
    return null;
  }
  return path.join(directory, logo.name);
}

/** Rasterize portal chrome / PWA icon sizes into `portals/{segment}/brand/` from the uploaded `logo.*`. */
export async function generatePortalBrandIconPack(segment: string): Promise<void> {
  const trimmed = segment.trim();
  if (!PORTAL_SEGMENT_SLUG_RE.test(trimmed)) {
    return;
  }

  const sourceAbs = resolvePortalLogoAbsolutePath(trimmed);
  if (!sourceAbs) {
    return;
  }

  await rasterizeBrandIconPack(sourceAbs, portalBrandDirectory(trimmed));
}