/**
 * capabilities.designer_pages (#111): a package ships published Designer pages. Each entry is a
 * Designer draft JSON in the package ZIP (`document`, `bindingDefinitions`, optional `id`); install
 * saves it as that draft and publishes it, so a portal page can load it as `designer:<folder>/<name>`.
 * The page stays editable in the Designer; reinstalling the package replaces the draft and publishes
 * again only when the document changed.
 *
 * Publishing writes the version snapshot and the publish entry only. The Designer's own publish also
 * creates a page record in the background, which raced the portal compile that creates the same
 * record ("Page module already exists"). The package's portal owns its pages and routes.
 */
import { parseDesignerComponentPath } from '../../../shared/lib/designerComponentPath';
import { getDesignerDraft } from '../../domain/component-designer/draftIo';
import { deleteDesignerDraft, saveDesignerDraft } from '../component-designer/draftCoordinator.service';
import {
  buildDesignerPublishEntry,
  resolveNextDesignerPublishVersion,
  upsertDesignerPublishEntry,
  writeDesignerVersionSnapshot,
} from '../../domain/component-designer/publishIo';
import { getDesignerPublishDiff } from '../component-designer/publishCoordinator.service';

export type PackageDesignerPageCapability = { path: string; entry: string };
export type InstalledPackageDesignerPage = { path: string; draftId: string };

type ReadArtifactJson = (entry: string) => unknown | null;

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
);

export function installPackageDesignerPages(
  packageId: string,
  pages: PackageDesignerPageCapability[],
  readArtifactJson: ReadArtifactJson,
): { ok: true; installed: InstalledPackageDesignerPage[] } | { ok: false; error: string; details: string[] } {
  const actor = `package:${packageId}`;
  const installed: InstalledPackageDesignerPage[] = [];
  const details: string[] = [];

  for (const page of pages) {
    const parsedPath = parseDesignerComponentPath(page.path);
    if (!parsedPath) {
      details.push(`Designer page path "${page.path}" must be <folder>/<name>.`);
      continue;
    }
    const raw = readArtifactJson(page.entry);
    if (!isRecord(raw) || !isRecord(raw.document)) {
      details.push(`Designer page entry "${page.entry}" is missing or has no document.`);
      continue;
    }

    try {
      const existing = getDesignerDraft(page.path);
      const draftId = existing?.id ?? (typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : undefined);
      const record = saveDesignerDraft({
        id: draftId,
        name: parsedPath.componentName,
        folder: parsedPath.folder,
        catalogKind: 'custom',
        tags: Array.isArray(raw.tags) ? raw.tags.filter((tag): tag is string => typeof tag === 'string') : [],
        document: raw.document as never,
        bindingDefinitions: (isRecord(raw.bindingDefinitions) ? raw.bindingDefinitions : {}) as never,
        actor,
      });
      const diff = getDesignerPublishDiff(record.id);
      const unchanged = diff.publishedVersion !== null
        && diff.nodesAdded === 0
        && diff.nodesRemoved === 0
        && diff.nodesChanged === 0
        && diff.propsChanged === 0;
      if (!unchanged) {
        const version = resolveNextDesignerPublishVersion(record.id, record.folder);
        writeDesignerVersionSnapshot(record, version);
        upsertDesignerPublishEntry(buildDesignerPublishEntry(record, version, actor));
      }
      installed.push({ path: page.path, draftId: record.id });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      details.push(`Designer page "${page.path}" failed: ${message}`);
    }
  }

  if (details.length > 0) {
    return { ok: false, error: 'One or more Designer pages failed to install.', details };
  }
  return { ok: true, installed };
}

/** Uninstall: the drafts this package installed go, with their published versions. */
export function removePackageDesignerPages(installed: InstalledPackageDesignerPage[]): void {
  for (const page of installed) {
    try {
      deleteDesignerDraft(page.draftId);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[packages] Could not remove Designer page "${page.path}": ${message}`);
    }
  }
}
