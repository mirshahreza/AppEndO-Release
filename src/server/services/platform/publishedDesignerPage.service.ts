import { parsePinnedDesignerLoaderRef } from '../../../domain/component-designer/publishLoaderRef';
import type { DesignerDraftLoadPayload } from '../../domain/component-designer/draftTypes';
import { getDesignerDraftVersion } from '../../domain/component-designer/draftIo';
import { HttpError } from '../../errors/HttpError';
import { resolvePublishedDesignerDraftLookup } from '../component-designer/publishCoordinator.service';

/**
 * Runtime load for portal/studio published designer pages (consumer RBAC only — not builder studio).
 */
export const loadPublishedDesignerPageLayout = (
  componentPath: string,
  pinnedVersion?: number | null,
): DesignerDraftLoadPayload => {
  const trimmed = componentPath.trim();
  if (!trimmed) {
    throw new HttpError(400, 'Component path is required.');
  }

  const parsed = parsePinnedDesignerLoaderRef(trimmed);
  const lookupPath = parsed.componentPath;
  const publishedLookup = resolvePublishedDesignerDraftLookup(lookupPath);
  if (!publishedLookup) {
    throw new HttpError(404, 'Published page layout not found.');
  }

  const version = typeof pinnedVersion === 'number' && pinnedVersion > 0
    ? pinnedVersion
    : parsed.publishedVersion ?? publishedLookup.version;
  if (typeof version !== 'number' || version < 1) {
    throw new HttpError(404, 'Published page layout not found.');
  }

  const draft = getDesignerDraftVersion(publishedLookup.draftId, version);
  if (!draft) {
    throw new HttpError(404, 'Version not found.');
  }

  return draft;
};