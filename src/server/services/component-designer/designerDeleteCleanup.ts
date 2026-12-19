import {
  deletePageModuleFile,
  deleteRouteBindingFile,
  listPageModuleFiles,
  listRouteBindingFiles,
} from '../../../core/platform-registry/PlatformRegistryFileStore';
import { removeDraftSnapshotDirectories } from '../../domain/component-designer/draftFolderPaths';
import {
  listDesignerPublishEntriesForDraft,
  removeDesignerPublishEntriesForDraft,
  removeDesignerStagingTokensForDraft,
} from '../../domain/component-designer/publishIo';
import {
  canonicalizeDesignerItemSlug,
  parseDesignerComponentPath,
} from '../../../shared/lib/designerComponentPath';
import { DESIGNER_ROUTE_SOURCE } from '../platform/designerRoutePropagation.service';
import { invalidatePlatformRuntimeConfig } from '../platform/platformRuntimeConfig.service';

const addCanonicalPageKey = (keys: Set<string>, value?: string): void => {
  const slug = canonicalizeDesignerItemSlug(value ?? '');
  if (slug) {
    keys.add(slug);
  }
};

export const collectDesignerResiduePageKeys = (input: {
  draftId: string;
  name?: string;
}): string[] => {
  const keys = new Set<string>();
  addCanonicalPageKey(keys, input.draftId);
  addCanonicalPageKey(keys, input.name);
  for (const { componentPath, entry } of listDesignerPublishEntriesForDraft(input.draftId)) {
    addCanonicalPageKey(keys, componentPath);
    addCanonicalPageKey(keys, entry.componentPath);
    const parsed = parseDesignerComponentPath(componentPath);
    if (parsed) {
      addCanonicalPageKey(keys, parsed.componentName);
    }
  }
  return [...keys];
};

const removeDesignerRoutesForPageKeys = (pageKeys: readonly string[]): void => {
  let changed = false;
  const wanted = new Set(pageKeys);
  for (const binding of listRouteBindingFiles()) {
    if (!wanted.has(binding.pageKey) || binding.source !== DESIGNER_ROUTE_SOURCE) {
      continue;
    }
    deleteRouteBindingFile(binding.id);
    changed = true;
  }
  for (const pageModule of listPageModuleFiles()) {
    if (!wanted.has(pageModule.pageKey) || pageModule.source !== DESIGNER_ROUTE_SOURCE) {
      continue;
    }
    deletePageModuleFile(pageModule.pageKey);
    changed = true;
  }
  if (changed) {
    invalidatePlatformRuntimeConfig();
  }
};

export const purgeDesignerDraftResidues = (input: {
  draftId: string;
  name?: string;
  folder?: string;
}): void => {
  const pageKeys = collectDesignerResiduePageKeys(input);
  removeDraftSnapshotDirectories(input.draftId, input.folder ?? 'general');
  removeDesignerPublishEntriesForDraft(input.draftId);
  removeDesignerStagingTokensForDraft(input.draftId);
  removeDesignerRoutesForPageKeys(pageKeys);
};
