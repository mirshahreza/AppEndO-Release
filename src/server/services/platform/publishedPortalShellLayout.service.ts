import { getBuiltInComponentRecordByName } from '../../../domain/component-designer/layout-presets/builtInComponents';
import { getComponentAloneShellLayoutRecord } from '../../../domain/component-designer/systemManagedShellLayout';
import { buildDesignerComponentPath } from '../../../shared/lib/designerComponentPath';
import {
  SHELL_DRAFT_FALLBACK_KEYS,
  SHELL_DRAFT_FOLDER,
  isSystemManagedShellLayoutKey,
  resolveShellDesignerDraftSummary,
} from '../../../shared/lib/designerShellEntry';
import {
  getDesignerDraft,
  getDesignerDraftVersion,
  listDesignerDrafts,
  type DesignerDraftLoadPayload,
} from '../../domain/component-designer/draftIo';
import { HttpError } from '../../errors/HttpError';
import { resolvePublishedDesignerDraftLookup } from '../component-designer/publishCoordinator.service';
import {
  readPublishedShellLayoutCache,
  writePublishedShellLayoutCache,
} from './publishedPortalShellLayoutCache';

const loadPublishedVersionForPath = (
  componentPath: string,
  pinnedVersion?: number | null,
): DesignerDraftLoadPayload | null => {
  const publishedLookup = resolvePublishedDesignerDraftLookup(componentPath);
  const version = typeof pinnedVersion === 'number' && pinnedVersion > 0
    ? pinnedVersion
    : publishedLookup?.version;
  if (publishedLookup && typeof version === 'number') {
    const versioned = getDesignerDraftVersion(publishedLookup.draftId, version);
    if (versioned) {
      return versioned;
    }
  }
  return null;
};

const resolvePublishedPortalShellLayoutDraft = (
  shellKey: string,
  publishedVersion?: number | null,
): DesignerDraftLoadPayload => {
  const normalizedShellKey = shellKey.trim();
  if (!normalizedShellKey) {
    throw new HttpError(400, 'Shell key is required.');
  }

  if (isSystemManagedShellLayoutKey(normalizedShellKey)) {
    return getComponentAloneShellLayoutRecord() as DesignerDraftLoadPayload;
  }

  const primaryPath = buildDesignerComponentPath(SHELL_DRAFT_FOLDER, normalizedShellKey);
  const primaryPublished = loadPublishedVersionForPath(primaryPath, publishedVersion);
  if (primaryPublished) {
    return primaryPublished;
  }

  const drafts = listDesignerDrafts();
  const direct = drafts
    .filter((draft) => draft.name.trim() === normalizedShellKey)
    .sort((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime())[0];
  if (direct) {
    const directPath = buildDesignerComponentPath(direct.folder, direct.name);
    const versioned = loadPublishedVersionForPath(directPath, publishedVersion);
    if (versioned) {
      return versioned;
    }
    const stored = getDesignerDraft(direct.id);
    if (stored) {
      return stored;
    }
  }

  // Same order as loadDesignerShellDraft: built-in shells before any catalog summary.
  // A missing studio-shell must not mount the newest general page draft.
  const builtIn = getBuiltInComponentRecordByName(normalizedShellKey);
  if (builtIn) {
    return builtIn as DesignerDraftLoadPayload;
  }

  for (const fallbackKey of SHELL_DRAFT_FALLBACK_KEYS) {
    if (fallbackKey === normalizedShellKey) {
      continue;
    }
    const fallbackBuiltIn = getBuiltInComponentRecordByName(fallbackKey);
    if (fallbackBuiltIn) {
      return fallbackBuiltIn as DesignerDraftLoadPayload;
    }
  }

  const portalLayoutDrafts = drafts.filter(
    (draft) => (draft.folder ?? '').trim() === SHELL_DRAFT_FOLDER,
  );
  const summaryMatch = resolveShellDesignerDraftSummary(portalLayoutDrafts, normalizedShellKey);
  if (summaryMatch) {
    const matchPath = buildDesignerComponentPath(summaryMatch.folder, summaryMatch.name);
    const versioned = loadPublishedVersionForPath(matchPath, publishedVersion);
    if (versioned) {
      return versioned;
    }
    const stored = getDesignerDraft(summaryMatch.id);
    if (stored) {
      return stored;
    }
  }

  throw new HttpError(404, 'Published shell layout not found.');
};

export const loadPublishedPortalShellLayout = (
  shellKey: string,
  publishedVersion?: number | null,
): DesignerDraftLoadPayload => {
  const cached = readPublishedShellLayoutCache(shellKey, publishedVersion);
  if (cached) {
    return cached;
  }
  const draft = resolvePublishedPortalShellLayoutDraft(shellKey, publishedVersion);
  writePublishedShellLayoutCache(shellKey, publishedVersion, draft);
  return draft;
};