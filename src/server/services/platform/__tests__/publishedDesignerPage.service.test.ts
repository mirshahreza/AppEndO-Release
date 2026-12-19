import { describe, expect, it } from 'vitest';
import { loadPublishedDesignerPageLayout } from '../publishedDesignerPage.service';
import { keepFileUnchanged } from '../../../../test-support/keepFileUnchanged';
import { designerStoragePaths } from '../../../domain/component-designer/storage';

// These suites reach the real designer storage, which rebuilds the tracked index.
keepFileUnchanged(designerStoragePaths.index);

describe('loadPublishedDesignerPageLayout', () => {
  it('loads a published package member list by pinned loader path', () => {
    const draft = loadPublishedDesignerPageLayout('general/studio-insights-work', 1);
    expect(draft.document?.name).toBe('studio-insights-work');
    expect(draft.document?.nodes && Object.keys(draft.document.nodes).length > 0).toBe(true);
  });
});