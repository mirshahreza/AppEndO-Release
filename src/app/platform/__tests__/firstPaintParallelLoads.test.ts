import { beforeEach, describe, expect, it, vi } from 'vitest';

const loadBuiltinTranslationBundle = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
const loadMasterTranslationBundle = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
const preloadShellLayoutEntry = vi.hoisted(() => vi.fn());

vi.mock('../../../core/culture/builtinTranslationLoader', () => ({
  loadBuiltinTranslationBundle,
  loadMasterTranslationBundle,
}));

vi.mock('../resolvers', () => ({
  preloadShellLayoutEntry,
}));

vi.mock('../../../shared/api/queries/component-designer', () => ({
  componentDesignerQueryKeys: { publishedPage: (slug: string) => ['published', slug] },
  loadPublishedDesignerPageDraft: vi.fn(async () => ({})),
}));

// Package portal paths warm these bundles in the background; keep the real modules out of this unit test.
vi.mock('../ExperienceHost', () => ({}));
vi.mock('../DesignerPublishedPage', () => ({}));
vi.mock('../DesignerPublishedShell', () => ({}));

vi.mock('../../routes/studioPageChunkPreload', () => ({
  preloadStudioPageChunk: vi.fn(),
}));

import { resetFirstPaintParallelLoadsForTests, startFirstPaintParallelLoads } from '../firstPaintParallelLoads';

describe('startFirstPaintParallelLoads', () => {
  beforeEach(() => {
    resetFirstPaintParallelLoadsForTests();
    loadBuiltinTranslationBundle.mockClear();
    loadMasterTranslationBundle.mockClear();
    preloadShellLayoutEntry.mockClear();
  });

  it('starts translation and layout loads together', async () => {
    startFirstPaintParallelLoads('/iq/studio/members-all');
    await vi.waitFor(() => {
      expect(loadBuiltinTranslationBundle).toHaveBeenCalled();
      expect(preloadShellLayoutEntry).toHaveBeenCalledWith('core:AdminLayout');
      expect(preloadShellLayoutEntry).toHaveBeenCalledWith('core:DesignerShell');
    });
    const translationOrder = loadBuiltinTranslationBundle.mock.invocationCallOrder[0] ?? 0;
    const layoutOrder = preloadShellLayoutEntry.mock.invocationCallOrder[0] ?? 0;
    expect(Math.abs(translationOrder - layoutOrder)).toBeLessThan(5);
  });
});
