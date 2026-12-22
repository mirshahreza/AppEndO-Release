import { queryClient } from '../../shared/api/queryClient';
import type { PlatformRuntimeConfig } from '../../shared/api/contracts/platform/types';
import { parsePinnedDesignerLoaderRef } from '../../domain/component-designer/publishLoaderRef';
import {
  componentDesignerQueryKeys,
  loadPublishedDesignerPageDraft,
} from '../../shared/api/queries/component-designer';
import { isVerticalPortalPath } from './clientVerticalExtension';
import { getPageModuleByKey } from './platformConfigHelpers';

const warmedPageKeys = new Set<string>();
let verticalProductDesignerChunkWarmStarted = false;

const scheduleIdleNavWarmup = (run: () => void): void => {
  if (typeof window === 'undefined') {
    run();
    return;
  }
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 600 });
    return;
  }
  globalThis.setTimeout(run, 0);
};

/** private-vertical member-list routes use DesignerPublishedPage — warm chunks off the pointerenter path. */
export function warmVerticalProductDesignerPublishedPageChunk(): void {
  if (typeof window === 'undefined' || verticalProductDesignerChunkWarmStarted) {
    return;
  }
  if (!isVerticalPortalPath(window.location.pathname)) {
    return;
  }
  verticalProductDesignerChunkWarmStarted = true;
  scheduleIdleNavWarmup(() => {
    void import('./DesignerPublishedPage');
    void import('../../domain/component-designer/designerRuntimePreview');
  });
}

function runPrefetchDesignerPageDraftByPageKey(
  config: PlatformRuntimeConfig,
  pageKey: string,
): void {
  const pageModule = getPageModuleByKey(config, pageKey);
  if (!pageModule?.enabled || pageModule.loaderKind !== 'designer' || !pageModule.loaderRef.trim()) {
    return;
  }
  const parsed = parsePinnedDesignerLoaderRef(pageModule.loaderRef);
  const slug = `${parsed.componentPath}@v${parsed.publishedVersion ?? 'current'}`;
  void queryClient.prefetchQuery({
    queryKey: componentDesignerQueryKeys.publishedPage(slug),
    queryFn: () => loadPublishedDesignerPageDraft(pageModule.loaderRef),
    staleTime: 60_000,
  });
}

/** Lightweight nav warmup — designer draft JSON only, no Vite chunk walks. */
export function prefetchDesignerPageDraftByPageKey(
  config: PlatformRuntimeConfig,
  pageKey: string | undefined,
): void {
  const trimmedKey = pageKey?.trim();
  if (!trimmedKey) {
    return;
  }
  const dedupeKey = `${config.version}:${trimmedKey}`;
  if (warmedPageKeys.has(dedupeKey)) {
    return;
  }
  warmedPageKeys.add(dedupeKey);
  scheduleIdleNavWarmup(() => {
    runPrefetchDesignerPageDraftByPageKey(config, trimmedKey);
  });
}

function resetDesignerPageDraftPrefetchForTests(): void {
  warmedPageKeys.clear();
}