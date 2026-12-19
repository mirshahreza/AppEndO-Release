import fs from 'fs';
import path from 'path';
import { runtimeDirs } from '../../../core/runtime/runtimePaths';
import { PACKAGE_WORKSPACE_ASSETS_URL_PREFIX } from '../../../shared/lib/packageWorkspaceAssets';
import {
  isAllowedPortalAssistantIconUrl,
  isAllowedPortalBrandLogoUrl,
} from '../../../shared/api/contracts/platform/portalBrand';
import { PORTAL_SEGMENT_SLUG_RE } from '../../../shared/api/contracts/platform/experienceManifest';

const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif']);

/** File base name of a portal brand image under `portals/<segment>/`. */
type PortalBrandImageKind = 'logo' | 'assistant';

function portalBrandImagePublicUrl(segment: string, kind: PortalBrandImageKind, extension: string): string {
  return `${PACKAGE_WORKSPACE_ASSETS_URL_PREFIX}/portals/${segment.trim()}/${kind}${extension}`;
}

function workspaceAssetsRoot(): string {
  return path.join(process.cwd(), runtimeDirs.workspaceAssets);
}

function extensionFromFileName(fileName: string): string | null {
  const extension = path.extname(fileName).toLowerCase();
  return ALLOWED_EXTENSIONS.has(extension) ? extension : null;
}

function portalLogoDirectory(segment: string): string {
  return path.join(workspaceAssetsRoot(), 'portals', segment.trim());
}

function listPortalBrandImageFiles(directoryPath: string, kind: PortalBrandImageKind): string[] {
  if (!fs.existsSync(directoryPath)) {
    return [];
  }

  const prefix = `${kind}.`;
  return fs.readdirSync(directoryPath, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().startsWith(prefix))
    .map((entry) => entry.name);
}

type WriteResult = { ok: true; url: string } | { ok: false; error: string };

function writePortalBrandImage(
  segment: string,
  kind: PortalBrandImageKind,
  fileName: string,
  content: Buffer,
): WriteResult {
  const trimmed = segment.trim();
  if (!PORTAL_SEGMENT_SLUG_RE.test(trimmed)) {
    return { ok: false, error: 'Invalid portal segment.' };
  }

  const label = kind === 'logo' ? 'Logo' : 'Assistant icon';
  const extension = extensionFromFileName(fileName);
  if (!extension) {
    return { ok: false, error: `${label} must be a PNG, JPEG, WebP, SVG, or GIF image.` };
  }

  const directoryPath = portalLogoDirectory(trimmed);
  fs.mkdirSync(directoryPath, { recursive: true });

  for (const existing of listPortalBrandImageFiles(directoryPath, kind)) {
    fs.unlinkSync(path.join(directoryPath, existing));
  }

  fs.writeFileSync(path.join(directoryPath, `${kind}${extension}`), content);

  const url = portalBrandImagePublicUrl(trimmed, kind, extension);
  const allowed = kind === 'logo' ? isAllowedPortalBrandLogoUrl(url) : isAllowedPortalAssistantIconUrl(url);
  if (!allowed) {
    return { ok: false, error: `Failed to store portal ${label.toLowerCase()}.` };
  }

  return { ok: true, url };
}

export function writePortalBrandLogo(segment: string, fileName: string, content: Buffer): WriteResult {
  const written = writePortalBrandImage(segment, 'logo', fileName, content);
  if (written.ok) {
    fs.mkdirSync(path.join(portalLogoDirectory(segment), 'brand'), { recursive: true });
  }
  return written;
}

/** #32 — stores `portals/<segment>/assistant.<ext>`, replacing any earlier assistant icon. */
export function writePortalAssistantIcon(segment: string, fileName: string, content: Buffer): WriteResult {
  return writePortalBrandImage(segment, 'assistant', fileName, content);
}

export function copyPortalBrandLogo(sourceUrl: string, targetSegment: string): string | null {
  return copyPortalBrandImage(sourceUrl, targetSegment, 'logo');
}

/** #32 — copies the assistant icon when a portal is duplicated. */
export function copyPortalAssistantIcon(sourceUrl: string, targetSegment: string): string | null {
  return copyPortalBrandImage(sourceUrl, targetSegment, 'assistant');
}

function copyPortalBrandImage(
  sourceUrl: string,
  targetSegment: string,
  kind: PortalBrandImageKind,
): string | null {
  const trimmedSource = sourceUrl.trim().split('?')[0] ?? '';
  const allowed = kind === 'logo'
    ? isAllowedPortalBrandLogoUrl(trimmedSource)
    : isAllowedPortalAssistantIconUrl(trimmedSource);
  if (!allowed || !trimmedSource.startsWith(`${PACKAGE_WORKSPACE_ASSETS_URL_PREFIX}/`)) {
    return null;
  }

  const relative = trimmedSource.slice(`${PACKAGE_WORKSPACE_ASSETS_URL_PREFIX}/`.length);
  const sourceAbs = path.resolve(workspaceAssetsRoot(), relative);
  const root = path.resolve(workspaceAssetsRoot());
  if (!sourceAbs.startsWith(root) || !fs.existsSync(sourceAbs) || !fs.statSync(sourceAbs).isFile()) {
    return null;
  }

  const extension = path.extname(sourceAbs).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(extension)) {
    return null;
  }

  const content = fs.readFileSync(sourceAbs);
  const written = kind === 'logo'
    ? writePortalBrandLogo(targetSegment, `logo${extension}`, content)
    : writePortalAssistantIcon(targetSegment, `assistant${extension}`, content);
  return written.ok ? written.url : null;
}
